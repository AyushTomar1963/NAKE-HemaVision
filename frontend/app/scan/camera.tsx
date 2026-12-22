import { Camera as CameraIcon, SwitchCamera } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import Webcam from "react-webcam";
import { primaryButton } from "../components/button";
import { check } from "./api";
import { captureBurst, grab, GUIDE } from "./capture";

const CHECK_GAP_MS = 400;
/** Good views in a row before the photo takes itself. */
const STEADY_CHECKS = 3;

function cameraProblem(error: string | DOMException) {
  const name = typeof error === "string" ? "" : error.name;
  if (name === "NotAllowedError")
    return "Camera access is blocked. Allow it in your browser’s site settings, or choose a photo instead.";
  if (name === "NotFoundError") return "No camera was found. Choose a photo instead.";
  if (name === "NotReadableError")
    return "Another app is using the camera. Close it and try again, or choose a photo instead.";
  return "The camera can’t be used here. Choose a photo instead.";
}

export function Camera({
  busy,
  onPhotos,
  onUnavailable,
}: {
  busy: boolean;
  onPhotos: (getPhotos: () => Promise<Blob[]>) => void;
  onUnavailable: (message: string) => void;
}) {
  const webcamRef = useRef<Webcam>(null);
  const [facing, setFacing] = useState<"environment" | "user">("environment");
  const [zoom, setZoom] = useState(2);
  const [live, setLive] = useState(false);
  const [view, setView] = useState({ ready: false, hint: "" });

  function takePhoto() {
    const video = webcamRef.current?.video;
    if (!video?.videoWidth) return;
    navigator.vibrate?.(150); // the screen may be out of sight
    onPhotos(() => captureBurst(video, zoom));
  }

  const checkView = useEffectEvent(async () => {
    const video = webcamRef.current?.video;
    if (!video?.videoWidth) return null;
    return check(await grab(video, zoom, 800));
  });
  const onSteady = useEffectEvent(takePhoto);

  // Check the view one frame at a time while the camera is on.
  useEffect(() => {
    if (!live || busy) return;
    let stopped = false;
    let steady = 0;
    let timer: ReturnType<typeof setTimeout>;
    async function next() {
      try {
        const result = await checkView();
        if (stopped) return;
        if (result) {
          setView(result);
          steady = result.ready ? steady + 1 : 0;
          if (steady >= STEADY_CHECKS) return onSteady();
        }
      } catch {
        // Guidance is optional: the button still works without it.
        if (stopped) return;
        steady = 0;
        setView({ ready: false, hint: "" });
      }
      timer = setTimeout(next, CHECK_GAP_MS);
    }
    timer = setTimeout(next, CHECK_GAP_MS);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [live, busy]);

  const status = !live
    ? "Starting the camera…"
    : busy
      ? "Checking the photo…"
      : view.hint || "Fit the pink inner lid in the guide";

  return (
    <div className="space-y-4">
      <div className="relative aspect-[4/3] overflow-hidden rounded-xl bg-black">
        <Webcam
          key={facing}
          ref={webcamRef}
          audio={false}
          mirrored={facing === "user"}
          className="h-full w-full object-cover"
          style={{ transform: `scale(${zoom})` }}
          videoConstraints={{
            facingMode: facing,
            width: { ideal: 1920 },
            height: { ideal: 1440 },
          }}
          onUserMedia={() => setLive(true)}
          onUserMediaError={(error) => onUnavailable(cameraProblem(error))}
        />
        {live && (
          <div
            className={`pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-[50%] border-4 shadow-[0_0_0_9999px_rgba(0,0,0,0.4)] ${
              view.ready ? "border-emerald-400" : "border-dashed border-white"
            }`}
            style={{
              width: `${GUIDE.width * 100}%`,
              height: `${GUIDE.height * 100}%`,
            }}
          />
        )}
        <p
          role="status"
          className="absolute inset-x-3 top-3 mx-auto w-fit rounded-lg bg-black/75 px-3 py-2 text-center font-medium text-white"
        >
          {status}
        </p>
      </div>

      <div className="flex items-center gap-4">
        <label className="flex flex-1 items-center gap-3">
          Zoom
          <input
            type="range"
            min="1"
            max="4"
            step="0.1"
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
            className="h-11 min-w-0 flex-1 accent-action"
          />
        </label>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setLive(false);
            setView({ ready: false, hint: "" });
            setFacing(facing === "user" ? "environment" : "user");
          }}
          className="flex min-h-11 items-center gap-2 rounded-lg px-3 hover:bg-card disabled:opacity-50"
        >
          <SwitchCamera size={20} aria-hidden /> Switch camera
        </button>
      </div>

      <button
        type="button"
        onClick={takePhoto}
        disabled={busy || !live}
        className={`${primaryButton} w-full`}
      >
        <CameraIcon size={20} aria-hidden />
        {busy ? "Checking the photo…" : "Take the photo now"}
      </button>
      <p className="text-center text-muted">
        The photo is taken by itself when the view is good.
      </p>
    </div>
  );
}
