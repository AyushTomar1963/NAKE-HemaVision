"""Train the conjunctiva finder (small U-Net) and export it to ONNX.

  python train_segmenter.py --data DIR --out DIR --split fold0|...|fold4|india|italy|all

foldK holds out fold K (patient level); india/italy hold out that whole site.
Writes OUT/<split>.onnx and OUT/<split>_masks.npz (held-out predictions).
"""

import argparse
import time
from pathlib import Path

import cv2
import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F

from data import eval_input, has_context, load, photo_like, records
from hemavision.imaging import SEG_H, SEG_W, largest_component, letterbox


def block(i, o):
    return nn.Sequential(
        nn.Conv2d(i, o, 3, padding=1, bias=False), nn.BatchNorm2d(o), nn.ReLU(True),
        nn.Conv2d(o, o, 3, padding=1, bias=False), nn.BatchNorm2d(o), nn.ReLU(True))


class UNet(nn.Module):
    def __init__(self, widths=(16, 32, 64, 96)):
        super().__init__()
        self.stem = nn.Conv2d(3, widths[0], 4, stride=2, padding=1)
        self.down = nn.ModuleList(block(i, o) for i, o in zip(widths[:1] + widths[:-1], widths))
        self.up = nn.ModuleList(block(a + b, b) for a, b in zip(widths[:0:-1], widths[-2::-1]))
        self.head = nn.Conv2d(widths[0], 1, 1)

    def forward(self, x):
        x, skips = self.stem(x), []
        for i, d in enumerate(self.down):
            x = d(F.max_pool2d(x, 2) if i else x)
            skips.append(x)
        for u, s in zip(self.up, skips[-2::-1]):
            x = u(torch.cat([F.interpolate(x, scale_factor=2.0, mode="nearest"), s], 1))
        return F.interpolate(self.head(x), scale_factor=2.0, mode="bilinear", align_corners=False)


def fill_blank(img, ctx, rng):
    """Replace non-photo pixels by smooth, skin-like or random texture."""
    hole = ctx == 0
    if not hole.any():
        return img
    lower = img[-max(3, len(img) // 5):][ctx[-max(3, len(img) // 5):] > 0]
    base = np.median(lower, 0) if len(lower) > 20 and rng.random() < 0.6 else rng.uniform(20, 230, 3)
    noise = cv2.resize(rng.normal(0, 18, (6, 8, 3)).astype(np.float32), img.shape[1::-1], interpolation=cv2.INTER_CUBIC)
    fill = np.clip(base + noise + rng.normal(0, 4, img.shape), 0, 255)
    out = img.astype(np.float32).copy()
    out[hole] = fill[hole]
    return out.astype(np.uint8)


def sample(item, rng):
    image, mask, ctx = photo_like(*item, margin=rng.choice([0.05, 0.3, 0.9]), rng=rng)
    image = fill_blank(image, ctx, rng)
    if rng.random() < 0.12:  # a lid that is not pulled down: tissue painted over with skin
        skin = image[-max(3, len(image) // 6):].reshape(-1, 3)
        colour = np.median(skin, 0) + rng.normal(0, 8, 3)
        soft = cv2.GaussianBlur(cv2.dilate(mask, np.ones((9, 9), np.uint8)).astype(np.float32), (0, 0), 3)[..., None]
        noise = cv2.GaussianBlur(rng.normal(0, 30, image.shape).astype(np.float32), (0, 0), 1.5)
        image = np.clip(image * (1 - soft) + (colour + noise) * soft, 0, 255).astype(np.uint8)
        mask = np.zeros_like(mask)
    x, _ = letterbox(image)
    y, _ = letterbox(mask, cv2.INTER_NEAREST)
    if rng.random() < 0.5:
        x, y = x[:, ::-1], y[:, ::-1]
    M = cv2.getRotationMatrix2D((SEG_W / 2, SEG_H / 2), rng.normal(0, 10), rng.uniform(0.8, 1.15))
    M[:, 2] += rng.normal(0, 6, 2)
    x = cv2.warpAffine(x.copy(), M, (SEG_W, SEG_H))
    y = cv2.warpAffine(y.copy(), M, (SEG_W, SEG_H), flags=cv2.INTER_NEAREST)
    # Other phones, other lamps: per-channel gain, gamma, blur, noise.
    x = (x / 255.0) ** np.exp(rng.normal(0, 0.2)) * np.exp(rng.normal(0, 0.12, 3) + rng.normal(0, 0.15))
    if rng.random() < 0.3:
        x = cv2.GaussianBlur(x, (0, 0), rng.uniform(0.4, 1.5))
    x = np.clip(x + rng.normal(0, 0.015, x.shape), 0, 1)
    return x.astype(np.float32).transpose(2, 0, 1), y.astype(np.float32)[None]


def shrink(item, scale=0.33):
    image, mask, ctx = item
    near = dict(fx=scale, fy=scale, interpolation=cv2.INTER_NEAREST)
    return (cv2.resize(image, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA),
            cv2.resize(mask, None, **near), cv2.resize(ctx, None, **near))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--split", default="all")
    ap.add_argument("--steps", type=int, default=600)
    ap.add_argument("--threads", type=int, default=4)
    a = ap.parse_args()
    torch.set_num_threads(a.threads)
    torch.manual_seed(0)
    rng = np.random.default_rng(0)
    cv2.setNumThreads(1)

    recs = records(a.data)
    items = {r["id"]: load(a.data, r) for r in recs}
    fold = {r["id"]: i % 5 for i, r in enumerate(np.random.default_rng(1).permutation(recs))}
    held = [r for r in recs if a.split == f"fold{fold[r['id']]}" or a.split == r["site"]]
    held_ids = {r["id"] for r in held}
    # The network sees 192x144, so augment on small copies (about 20x faster).
    train = [shrink(items[r["id"]]) for r in recs if r["id"] not in held_ids and has_context(*items[r["id"]][1:])]

    net = UNet()
    opt = torch.optim.AdamW(net.parameters(), 3e-3, weight_decay=1e-3)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, 6e-3, total_steps=a.steps)
    t0 = time.time()
    for step in range(a.steps):
        batch = [sample(train[rng.integers(len(train))], rng) for _ in range(12)]
        x, y = (torch.from_numpy(np.stack(v)) for v in zip(*batch))
        logit = net(x)
        p = logit.sigmoid()
        dice = 1 - (2 * (p * y).sum((1, 2, 3)) + 20) / (p.sum((1, 2, 3)) + y.sum((1, 2, 3)) + 20)
        loss = F.binary_cross_entropy_with_logits(logit, y) + dice.mean()
        opt.zero_grad(); loss.backward(); opt.step(); sched.step()
        if step % 100 == 0:
            print(a.split, step, round(loss.item(), 3), f"{time.time()-t0:.0f}s", flush=True)

    out = Path(a.out); out.mkdir(parents=True, exist_ok=True)
    net.eval()
    onnx_path = out / f"{a.split}.onnx"
    torch.onnx.export(torch.nn.Sequential(net, nn.Sigmoid()), torch.zeros(1, 3, SEG_H, SEG_W), str(onnx_path),
                      input_names=["image"], output_names=["mask"], dynamo=False, opset_version=17)
    if held:
        from hemavision.model import Segmenter
        seg = Segmenter(onnx_path)
        masks, scores = {}, []
        for r in held:
            image, truth = eval_input(items[r["id"]])
            pred = seg(image)
            masks[r["id"]] = np.packbits(pred.astype(bool)); masks[r["id"] + "_shape"] = pred.shape
            if has_context(*items[r["id"]][1:]):
                scores.append(2 * (pred & truth).sum() / max(1, pred.sum() + truth.sum()))
        np.savez_compressed(out / f"{a.split}_masks.npz", **masks)
        s = np.array(scores)
        print(f"RESULT {a.split} n={len(s)} dice mean={s.mean():.3f} median={np.median(s):.3f} p10={np.percentile(s,10):.3f} missed={(s<.3).sum()}")


if __name__ == "__main__":
    main()
