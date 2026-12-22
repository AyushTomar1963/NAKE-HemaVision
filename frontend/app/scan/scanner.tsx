"use client";

import { useEffect, useRef, useState } from "react";
import { screen, type ScreenResult } from "./api";
import { PhotoStep } from "./photo-step";
import { Result } from "./result";
import { WhoStep } from "./who-step";

const STEPS = [
  { id: "who", title: "Who is being scanned?" },
  { id: "photo", title: "Take a photo of the inner eyelid" },
  { id: "result", title: "Your result" },
] as const;

type Scan = { result: ScreenResult; photo: string };

export function Scanner() {
  const [step, setStep] = useState<(typeof STEPS)[number]["id"]>("who");
  const [population, setPopulation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scan, setScan] = useState<Scan | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);
  const attempt = useRef(0);

  // Release the previous photo when it is replaced or the page closes.
  useEffect(() => {
    if (!scan) return;
    return () => URL.revokeObjectURL(scan.photo);
  }, [scan]);

  // Each step replaces the last, so start at its top, for screen readers too.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    window.scrollTo(0, 0);
    headingRef.current?.focus({ preventScroll: true });
  }, [step]);

  function goTo(next: typeof step) {
    attempt.current++; // drop the reply to any scan still running
    setBusy(false);
    setError(null);
    setStep(next);
  }

  async function analyse(getPhotos: () => Promise<Blob[]>) {
    const id = ++attempt.current;
    setBusy(true);
    setError(null);
    try {
      const photos = await getPhotos();
      const result = await screen(photos, population);
      if (id !== attempt.current) return;
      setScan({
        result,
        photo: URL.createObjectURL(photos[result.frame_index]),
      });
      goTo("result");
    } catch (err) {
      if (id !== attempt.current) return;
      setError(err instanceof Error ? err.message : "Something went wrong. Try again.");
      setBusy(false);
      window.scrollTo(0, 0);
    }
  }

  const index = STEPS.findIndex((s) => s.id === step);

  return (
    <div className="mx-auto max-w-2xl">
      <div className="no-print mb-6 flex min-h-11 items-center justify-between text-muted">
        <p>
          Step {index + 1} of {STEPS.length}
        </p>
        {step !== "who" && (
          <button
            type="button"
            onClick={() => goTo("who")}
            className="min-h-11 text-action underline"
          >
            Change who is being scanned
          </button>
        )}
      </div>
      <h1
        ref={headingRef}
        tabIndex={-1}
        className="mb-5 text-3xl font-semibold tracking-tight outline-none"
      >
        {STEPS[index].title}
      </h1>

      {step === "who" && (
        <WhoStep
          initial={population}
          onDone={(chosen) => {
            setPopulation(chosen);
            goTo("photo");
          }}
        />
      )}
      {step === "photo" && (
        <PhotoStep busy={busy} error={error} onPhotos={analyse} />
      )}
      {step === "result" && scan && (
        <Result {...scan} onScanAgain={() => goTo("photo")} />
      )}
    </div>
  );
}
