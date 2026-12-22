import { Printer, RotateCcw } from "lucide-react";
import Link from "next/link";
import { primaryButton, secondaryButton } from "../components/button";
import type { ScreenResult } from "./api";

const COPY = {
  likely: {
    title: "Anaemia is likely",
    body: "The inner eyelid looks pale in a way that often goes with low haemoglobin.",
    tone: "border-red-300 bg-red-50 text-red-950",
    next: [
      "Get a blood test (a complete blood count, or CBC) in the next few days.",
      "Don’t start iron tablets before you know the cause, unless a health worker tells you to.",
    ],
  },
  uncertain: {
    title: "The photo can’t tell",
    body: "This is not an all-clear.",
    tone: "border-amber-300 bg-amber-50 text-amber-950",
    next: [
      "Get a blood test if you feel unusually tired, dizzy or short of breath, or have another reason to suspect anaemia.",
      "You can scan again in better light, but the answer may stay the same.",
    ],
  },
  unlikely: {
    title: "No sign of anaemia",
    body: "This does not rule anaemia out.",
    tone: "border-emerald-300 bg-emerald-50 text-emerald-950",
    next: [
      "If you feel unusually tired, dizzy or short of breath, get a blood test anyway.",
    ],
  },
} as const;

const SCALE = { min: 5, max: 19 };
const position = (hb: number) =>
  `${(100 * (Math.min(Math.max(hb, SCALE.min), SCALE.max) - SCALE.min)) / (SCALE.max - SCALE.min)}%`;

export function Result({
  result,
  photo,
  onScanAgain,
}: {
  result: ScreenResult;
  photo: string;
  onScanAgain: () => void;
}) {
  const copy = COPY[result.assessment];
  const [low, high] = result.interval_g_dL;

  return (
    <div className="space-y-8">
      <div className={`rounded-xl border p-5 ${copy.tone}`}>
        <h2 className="text-2xl font-semibold">{copy.title}</h2>
        <p className="mt-1">{copy.body}</p>
      </div>

      {result.warnings.length > 0 && (
        <section>
          <h2 className="text-lg font-semibold">About this photo</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {result.warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h2 className="text-lg font-semibold">What to do next</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          {copy.next.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
        <div className="no-print mt-4 grid gap-3 sm:grid-cols-2">
          <button type="button" onClick={onScanAgain} className={primaryButton}>
            <RotateCcw size={20} aria-hidden /> Scan again
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className={secondaryButton}
          >
            <Printer size={20} aria-hidden /> Print or save as PDF
          </button>
        </div>
      </section>

      <section className="grid gap-6 sm:grid-cols-2">
        <div>
          <h2 className="text-lg font-semibold">
            Haemoglobin, rough estimate
          </h2>
          <p className="mt-1 text-3xl font-semibold tabular-nums">
            {low.toFixed(1)}–{high.toFixed(1)}{" "}
            <span className="text-base font-normal text-muted">g/dL</span>
          </p>
          <div className="relative mt-6 h-2 rounded-full bg-line">
            <div
              className="absolute h-2 rounded-full bg-action/45"
              style={{
                left: position(low),
                right: `calc(100% - ${position(high)})`,
              }}
            />
            <div
              className="absolute -top-1 h-4 w-1 -translate-x-1/2 rounded bg-ink"
              style={{ left: position(result.hemoglobin_g_dL) }}
            />
            <div
              className="absolute -top-2 h-6 border-l-2 border-dashed border-red-600"
              style={{ left: position(result.cutoff_g_dL) }}
            />
          </div>
          <p className="mt-4 text-sm text-muted">
            The black mark is the best guess, {result.hemoglobin_g_dL.toFixed(1)}.
            The dashed line is {result.cutoff_g_dL.toFixed(1)}: below it counts as
            anaemia ({result.population_label}). At hospitals new to the model,
            about {Math.round(result.interval_coverage * 10)} in 10 blood tests
            fell inside a range this wide.{" "}
            <Link href="/accuracy" className="no-print text-action underline">
              How accurate is this?
            </Link>
          </p>
        </div>

        <figure>
          <div className="relative overflow-hidden rounded-lg">
            {/* eslint-disable-next-line @next/next/no-img-element -- local blob URL */}
            <img src={photo} alt="Your photo" className="block w-full" />
            <svg
              viewBox="0 0 1 1"
              preserveAspectRatio="none"
              className="absolute inset-0 h-full w-full"
              aria-hidden
            >
              <polygon
                points={result.outline.map((p) => p.join(",")).join(" ")}
                fill="none"
                stroke="white"
                strokeWidth={2}
                vectorEffect="non-scaling-stroke"
              />
            </svg>
          </div>
          <figcaption className="mt-2 text-sm text-muted">
            The outline should follow the pink inner eyelid. If it doesn’t,
            ignore the result and scan again.
            {result.frames_received > 1 &&
              ` Used ${result.frames_used} of ${result.frames_received} photos.`}
          </figcaption>
        </figure>
      </section>
    </div>
  );
}
