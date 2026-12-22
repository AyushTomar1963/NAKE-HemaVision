import type { Metadata } from "next";
import Link from "next/link";
import { primaryButton } from "../components/button";
import { BACKEND_URL } from "../lib/backend";

export const metadata: Metadata = { title: "Accuracy" };
export const dynamic = "force-dynamic"; // the numbers come from the running model

type Bands = [likely: number, uncertain: number, unlikely: number];
type Report = {
  patients_measured: number;
  model: { interval_half_width: number };
  bands_likely_uncertain_unlikely: Record<string, Bands>;
};

async function getReport(): Promise<Report | null> {
  try {
    const res = await fetch(`${BACKEND_URL}/model`, {
      signal: AbortSignal.timeout(5000),
    });
    return res.ok ? (await res.json()).validation : null;
  } catch {
    return null;
  }
}

const add = (a: Bands, b: Bands) => a.map((n, i) => n + b[i]) as Bands;

const ANSWERS = [
  ["Likely", "bg-red-700 text-white"],
  ["Can’t tell", "bg-amber-200 text-amber-950"],
  ["No sign", "bg-emerald-700 text-white"],
] as const;

function Answers({ title, bands }: { title: string; bands: Bands }) {
  const total = bands[0] + bands[1] + bands[2];
  return (
    <div>
      <h3 className="font-medium">
        {title} ({total} people)
      </h3>
      <div aria-hidden className="mt-2 flex h-9 gap-0.5 overflow-hidden rounded-lg">
        {bands.map((n, i) => (
          <div key={i} className={ANSWERS[i][1]} style={{ flexGrow: n, flexBasis: 0 }} />
        ))}
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1">
        {bands.map((n, i) => (
          <li key={i} className="flex items-center gap-2">
            <span aria-hidden className={`size-3 rounded-sm ${ANSWERS[i][1]}`} />
            {ANSWERS[i][0]}: <strong>{n}</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Results({ report }: { report: Report }) {
  const b = report.bands_likely_uncertain_unlikely;
  const anaemic = add(b.unseen_india_anaemic, b.unseen_italy_anaemic);
  const healthy = add(b.unseen_india_not_anaemic, b.unseen_italy_not_anaemic);
  return (
    <>
      <section className="space-y-6">
        <div>
          <h2 className="text-2xl font-semibold">At a hospital it had never seen</h2>
          <p className="mt-2 text-muted">
            This is the closest test to using it on your own phone. The model
            learned from one hospital, in India or Italy, and was tested on the
            other.
          </p>
        </div>
        <Answers title="People with anaemia" bands={anaemic} />
        <Answers title="People without anaemia" bands={healthy} />
        <p>
          It wrongly told {anaemic[2]} of {anaemic[0] + anaemic[1] + anaemic[2]}{" "}
          people with anaemia that there was no sign of it, and wrongly flagged{" "}
          {healthy[0]} of {healthy[0] + healthy[1] + healthy[2]} people without it.
        </p>
      </section>

      <section className="space-y-6">
        <div>
          <h2 className="text-2xl font-semibold">At hospitals it had learned from</h2>
          <p className="mt-2 text-muted">
            New patients, but from the same hospitals as the training photos.
            Expect everyday use to be worse than this.
          </p>
        </div>
        <Answers title="People with anaemia" bands={b.anaemic} />
        <Answers title="People without anaemia" bands={b.not_anaemic} />
      </section>

      <section>
        <h2 className="text-2xl font-semibold">Where it is weakest</h2>
        <ul className="mt-3 list-disc space-y-2 pl-5">
          <li>
            <strong>Severe anaemia.</strong> Only{" "}
            {b.hb_below_8[0] + b.hb_below_8[1] + b.hb_below_8[2]} of the{" "}
            {report.patients_measured} patients had haemoglobin below 8 g/dL, so
            this is almost untested.
          </li>
          <li>
            <strong>Children and pregnancy.</strong> Neither was in the data.
          </li>
          <li>
            <strong>Everyday phone photos.</strong> The test photos were close-ups
            taken in hospitals.
          </li>
          <li>
            <strong>The haemoglobin number.</strong> It can be off by{" "}
            {report.model.interval_half_width.toFixed(1)} g/dL or more, so go by the
            answer, not the number.
          </li>
        </ul>
      </section>
    </>
  );
}

export default async function AccuracyPage() {
  const report = await getReport();
  return (
    <div className="mx-auto max-w-2xl space-y-10">
      <header>
        <h1 className="text-3xl font-semibold tracking-tight">How accurate is it?</h1>
        <p className="mt-3 text-lg text-muted">
          Not accurate enough to replace a blood test. We compared its answers with
          lab results from a public set of eyelid photos.
        </p>
      </header>
      {report ? (
        <Results report={report} />
      ) : (
        <p className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-amber-950">
          The test results can’t be loaded because the scan service isn’t
          responding. Reload the page in a moment.
        </p>
      )}
      <p className="text-sm text-muted">
        Photos and lab results:{" "}
        <a
          href="https://doi.org/10.21227/t5s2-4j73"
          className="text-action underline"
        >
          Eyes-defy-anemia
        </a>{" "}
        (CC BY 4.0). Anaemia cutoffs:{" "}
        <a
          href="https://www.ncbi.nlm.nih.gov/books/NBK602183/"
          className="text-action underline"
        >
          WHO, 2024
        </a>
        .
      </p>
      <Link href="/scan" className={`${primaryButton} w-full sm:w-auto`}>
        Start a scan
      </Link>
    </div>
  );
}
