"use client";

import { Camera, LoaderCircle, SwitchCamera, Upload } from "lucide-react";
import { type ChangeEvent, useEffect, useRef, useState } from "react";
import Webcam from "react-webcam";
import { captureBurst, GUIDE } from "./capture";
import { type AnalyzeResult, Result } from "./result";

const POPULATIONS = [
  ["woman", "Woman, not pregnant"],
  ["man", "Man"],
  ["pregnant_t1", "Pregnant, 1st trimester"],
  ["pregnant_t2", "Pregnant, 2nd trimester"],
  ["pregnant_t3", "Pregnant, 3rd trimester"],
  ["child_6_23m", "Child, 6–23 months"],
  ["child_24_59m", "Child, 2–4 years"],
  ["child_5_11y", "Child, 5–11 years"],
  ["child_12_14y", "Child, 12–14 years"],
] as const;

export default function Scanner() {
  const webcamRef = useRef<Webcam>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [population, setPopulation] = useState("");
  const [facing, setFacing] = useState<"environment" | "user">("environment");
  const [zoom, setZoom] = useState(2);
  const [camera, setCamera] = useState<"starting" | "ready" | "blocked">(
    "starting",
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scan, setScan] = useState<{
    result: AnalyzeResult;
    photo: string;
  } | null>(null);

  // Release the previous photo when it is replaced or the page closes.
  useEffect(() => {
    if (!scan) return;
    return () => URL.revokeObjectURL(scan.photo);
  }, [scan]);

  async function analyse(getPhotos: () => Promise<Blob[]>) {
    setBusy(true);
    setError(null);
    setScan(null);
    try {
      const photos = await getPhotos();
      const body = new FormData();
      photos.forEach((photo, i) => body.append("file", photo, `frame-${i}.jpg`));
      body.append("population", population);

      const response = await fetch("/api/analyze", { method: "POST", body });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data?.detail?.message ?? "The scan failed. Try again.");
      }
      const result = data as AnalyzeResult;
      setScan({
        result,
        photo: URL.createObjectURL(photos[result.frame_index]),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "The scan failed. Try again.");
    } finally {
      setBusy(false);
    }
  }

  function scanCamera() {
    const video = webcamRef.current?.video;
    if (video?.videoWidth) void analyse(() => captureBurst(video, zoom));
  }

  function onUpload(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []).slice(0, 8);
    event.target.value = "";
    if (files.length > 0) void analyse(async () => files);
  }

  return (
    <main className="mx-auto w-full max-w-2xl space-y-6 px-4 py-8">
      <header>
        <h1 className="text-3xl font-semibold tracking-tight">HemaVision</h1>
        <p className="mt-1 text-neutral-400">
          Checks for signs of anaemia in a photo of the inner lower eyelid. It is
          a research prototype, not a medical device, and it can’t replace a
          blood test.
        </p>
      </header>

      <label className="block">
        <span className="text-sm text-neutral-300">Who is being scanned?</span>
        <select
          value={population}
          onChange={(e) => {
            setPopulation(e.target.value);
            setScan(null);
          }}
          className="mt-1 block w-full rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-3"
        >
          <option value="" disabled>
            Choose one
          </option>
          {POPULATIONS.map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      </label>

      <div className="relative aspect-[4/3] overflow-hidden rounded-xl bg-black">
        {camera !== "blocked" && (
          <Webcam
            key={facing}
            ref={webcamRef}
            audio={false}
            className="h-full w-full object-cover"
            style={{ transform: `scale(${zoom})` }}
            videoConstraints={{
              facingMode: facing,
              width: { ideal: 1920 },
              height: { ideal: 1440 },
            }}
            onUserMedia={() => setCamera("ready")}
            onUserMediaError={() => setCamera("blocked")}
          />
        )}
        {camera === "ready" ? (
          <div
            className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-[50%] border-2 border-dashed border-white shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]"
            style={{
              width: `${GUIDE.width * 100}%`,
              height: `${GUIDE.height * 100}%`,
            }}
          />
        ) : (
          <p className="absolute inset-0 flex items-center justify-center p-8 text-center text-neutral-400">
            {camera === "starting"
              ? "Starting the camera…"
              : "The camera is unavailable. Allow access in your browser, or upload a photo."}
          </p>
        )}
      </div>

      {camera === "ready" && (
        <div className="flex items-center gap-4">
          <label className="flex flex-1 items-center gap-3 text-sm text-neutral-300">
            Zoom
            <input
              type="range"
              min="1"
              max="4"
              step="0.1"
              value={zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
              className="flex-1 accent-red-500"
            />
          </label>
          <button
            type="button"
            onClick={() => {
              setCamera("starting");
              setFacing(facing === "user" ? "environment" : "user");
            }}
            className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-neutral-300 hover:bg-neutral-800"
          >
            <SwitchCamera size={18} aria-hidden /> Switch camera
          </button>
        </div>
      )}

      <ol className="list-decimal space-y-1 pl-5 text-sm text-neutral-300">
        <li>Face a window or a white light. Keep the flash off.</li>
        <li>Look up and gently pull the lower eyelid down.</li>
        <li>
          Fill the guide with the pink inner lid, and keep some of the white of
          the eye in view. It is used to check the lighting.
        </li>
      </ol>

      <div className="grid gap-3 sm:grid-cols-2">
        <button
          type="button"
          onClick={scanCamera}
          disabled={busy || !population || camera !== "ready"}
          className="flex items-center justify-center gap-2 rounded-lg bg-red-600 py-3 font-medium hover:bg-red-500 disabled:opacity-40"
        >
          {busy ? (
            <LoaderCircle className="animate-spin" size={20} aria-hidden />
          ) : (
            <Camera size={20} aria-hidden />
          )}
          {busy ? "Checking…" : "Scan eyelid"}
        </button>
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={busy || !population}
          className="flex items-center justify-center gap-2 rounded-lg border border-neutral-700 py-3 font-medium hover:bg-neutral-800 disabled:opacity-40"
        >
          <Upload size={20} aria-hidden /> Upload photos
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          className="hidden"
          onChange={onUpload}
        />
      </div>
      {!population && (
        <p className="text-sm text-neutral-400">
          Choose who is being scanned first. The anaemia cutoff depends on it.
        </p>
      )}

      {error && (
        <p
          role="alert"
          className="rounded-lg border border-amber-400/60 bg-amber-400/10 px-4 py-3 text-amber-100"
        >
          {error}
        </p>
      )}

      {scan && <Result {...scan} />}

      <footer className="border-t border-neutral-800 pt-4 text-sm text-neutral-400">
        Severe anaemia is an emergency that this scan can miss. Get medical help
        now for chest pain, fainting, shortness of breath at rest, or heavy
        bleeding, whatever the result says. Photos are analysed in memory and not
        saved.
      </footer>
    </main>
  );
}
