export type AnalyzeResult = {
  hemoglobin_g_dL: number;
  interval_g_dL: [number, number];
  interval_coverage: number;
  assessment: "likely" | "uncertain" | "unlikely";
  population_label: string;
  cutoff_g_dL: number;
  frames_used: number;
  frames_received: number;
  frame_index: number;
  outline: [number, number][];
  warnings: string[];
};

const COPY = {
  likely: {
    title: "Anaemia is likely",
    body: "Get a blood test (CBC) soon to confirm this and find the cause.",
    tone: "border-red-500/60 bg-red-500/10 text-red-200",
  },
  uncertain: {
    title: "The photo can’t tell",
    body: "The result is too close to call. Get a blood test if you have symptoms or a reason to suspect anaemia.",
    tone: "border-amber-400/60 bg-amber-400/10 text-amber-100",
  },
  unlikely: {
    title: "No sign of anaemia",
    body: "This does not rule anaemia out. If you have symptoms, get a blood test anyway.",
    tone: "border-emerald-500/60 bg-emerald-500/10 text-emerald-100",
  },
} as const;

const SCALE = { min: 5, max: 19 };
const position = (hb: number) =>
  `${(100 * (Math.min(Math.max(hb, SCALE.min), SCALE.max) - SCALE.min)) / (SCALE.max - SCALE.min)}%`;

export function Result({
  result,
  photo,
}: {
  result: AnalyzeResult;
  photo: string;
}) {
  const copy = COPY[result.assessment];
  const [low, high] = result.interval_g_dL;

  return (
    <section aria-live="polite" className="space-y-5">
      <div className={`rounded-xl border p-5 ${copy.tone}`}>
        <h2 className="text-2xl font-semibold">{copy.title}</h2>
        <p className="mt-1 text-sm">{copy.body}</p>
      </div>

      {result.warnings.length > 0 && (
        <ul className="list-disc space-y-1 pl-5 text-sm text-amber-200">
          {result.warnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      )}

      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <h3 className="text-sm text-neutral-400">
            Haemoglobin, rough estimate
          </h3>
          <p className="mt-1 text-3xl font-semibold tabular-nums">
            {low.toFixed(1)}–{high.toFixed(1)}{" "}
            <span className="text-base font-normal text-neutral-400">g/dL</span>
          </p>
          <div className="relative mt-6 h-2 rounded-full bg-neutral-800">
            <div
              className="absolute h-2 rounded-full bg-neutral-400"
              style={{
                left: position(low),
                right: `calc(100% - ${position(high)})`,
              }}
            />
            <div
              className="absolute -top-1 h-4 w-1 -translate-x-1/2 rounded bg-white"
              style={{ left: position(result.hemoglobin_g_dL) }}
            />
            <div
              className="absolute -top-2 h-6 border-l-2 border-dashed border-red-400"
              style={{ left: position(result.cutoff_g_dL) }}
            />
          </div>
          <p className="mt-4 text-sm text-neutral-400">
            Best guess {result.hemoglobin_g_dL.toFixed(1)}. The dashed line is
            the WHO anaemia cutoff, {result.cutoff_g_dL.toFixed(1)} (
            {result.population_label.toLowerCase()}). In testing on patients from
            a hospital the model had never seen, about{" "}
            {Math.round(result.interval_coverage * 10)} in 10 lab values fell
            inside a range this wide.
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
          <figcaption className="mt-2 text-sm text-neutral-400">
            The outline should follow the pink inner eyelid. If it doesn’t,
            ignore the result and retake the photo.
            {result.frames_received > 1 &&
              ` Used ${result.frames_used} of ${result.frames_received} frames.`}
          </figcaption>
        </figure>
      </div>
    </section>
  );
}
