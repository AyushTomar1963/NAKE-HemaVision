"""Trained artefacts: the conjunctiva segmenter (ONNX) and the Hb tree ensembles (npz)."""

from __future__ import annotations

from pathlib import Path

import cv2
import numpy as np
import onnxruntime as ort

from .imaging import largest_component, letterbox


class Segmenter:
    def __init__(self, path: str | Path):
        options = ort.SessionOptions()
        options.intra_op_num_threads = 2
        self._session = ort.InferenceSession(str(path), options, providers=["CPUExecutionProvider"])

    def __call__(self, image: np.ndarray, threshold: float = 0.5) -> np.ndarray:
        """Mask (0/1 uint8, same size as image) of the largest conjunctiva region."""
        canvas, (x, y, w, h) = letterbox(image)
        tensor = (canvas.astype(np.float32) / 255.0).transpose(2, 0, 1)[None]
        prob = self._session.run(None, {"image": tensor})[0][0, 0, y : y + h, x : x + w]
        prob = cv2.resize(prob, image.shape[1::-1], interpolation=cv2.INTER_LINEAR)
        return largest_component(prob > threshold)


class TreeEnsemble:
    """Mean of regression trees stored as flat arrays, so serving needs no scikit-learn."""

    FIELDS = ("feature", "threshold", "left", "right", "value", "roots")

    def __init__(self, feature, threshold, left, right, value, roots):
        self.feature, self.threshold = feature, threshold
        self.left, self.right, self.value, self.roots = left, right, value, roots

    @classmethod
    def from_sklearn(cls, forest) -> "TreeEnsemble":
        parts, roots, offset = [], [], 0
        for estimator in forest.estimators_:
            t = estimator.tree_
            shift = lambda child: np.where(child < 0, -1, child + offset)  # noqa: E731
            parts.append((t.feature, t.threshold, shift(t.children_left), shift(t.children_right), t.value[:, 0, 0]))
            roots.append(offset)
            offset += t.node_count
        f, th, l, r, v = (np.concatenate(p) for p in zip(*parts))
        return cls(f.astype(np.int16), th, l.astype(np.int32), r.astype(np.int32), v, np.array(roots, np.int32))

    def arrays(self) -> dict[str, np.ndarray]:
        return {k: getattr(self, k) for k in self.FIELDS}

    def predict_one(self, x: np.ndarray) -> float:
        # scikit-learn compares float32 inputs to float64 thresholds.
        x = np.asarray(x, dtype=np.float32)
        node = self.roots.copy()
        while True:
            active = self.left[node] >= 0
            if not active.any():
                return float(self.value[node].mean())
            n = node[active]
            node[active] = np.where(x[self.feature[n]] <= self.threshold[n], self.left[n], self.right[n])
