import { Camera as CameraIcon, LoaderCircle, Upload } from "lucide-react";
import { type ChangeEvent, useRef, useState } from "react";
import { primaryButton, secondaryButton } from "../components/button";
import { EyeDiagram } from "../components/eye-diagram";
import { Camera } from "./camera";
import { preparePhoto } from "./capture";

const MAX_PHOTOS = 8;

export function PhotoStep({
  busy,
  error,
  onPhotos,
}: {
  busy: boolean;
  error: string | null;
  onPhotos: (getPhotos: () => Promise<Blob[]>) => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [cameraOn, setCameraOn] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  function onUpload(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []).slice(0, MAX_PHOTOS);
    event.target.value = "";
    if (files.length > 0) onPhotos(() => Promise.all(files.map(preparePhoto)));
  }

  const problem = error ?? cameraError;

  return (
    <div className="space-y-6">
      {problem && (
        <p
          role="alert"
          className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-amber-950"
        >
          {problem}
        </p>
      )}

      {cameraOn ? (
        <Camera
          busy={busy}
          onPhotos={onPhotos}
          onUnavailable={(message) => {
            setCameraOn(false);
            setCameraError(message);
          }}
        />
      ) : (
        <div className="grid items-center gap-6 sm:grid-cols-2">
          <EyeDiagram />
          <ol className="list-decimal space-y-2 pl-5">
            <li>Face a window or a white light. Keep the flash off.</li>
            <li>Look up and gently pull the lower lid down.</li>
            <li>Show the pink inner lid and some of the white of the eye.</li>
          </ol>
        </div>
      )}

      <div className={cameraOn ? "" : "grid gap-3 sm:grid-cols-2"}>
        {!cameraOn && (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setCameraError(null);
              setCameraOn(true);
            }}
            className={primaryButton}
          >
            <CameraIcon size={20} aria-hidden /> Use the camera
          </button>
        )}
        <button
          type="button"
          disabled={busy}
          onClick={() => fileInputRef.current?.click()}
          className={`${secondaryButton} w-full`}
        >
          {busy && !cameraOn ? (
            <LoaderCircle className="animate-spin" size={20} aria-hidden />
          ) : (
            <Upload size={20} aria-hidden />
          )}
          {busy && !cameraOn ? "Checking the photo…" : "Choose a photo"}
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          aria-label="Choose photos of one eye"
          onChange={onUpload}
        />
      </div>
      {!cameraOn && (
        <p className="text-sm text-muted">
          You can choose up to {MAX_PHOTOS} photos of the same eye. More photos
          give a steadier result.
        </p>
      )}
    </div>
  );
}
