import Link from "next/link";
import { primaryButton } from "./components/button";
import { EyeDiagram } from "./components/eye-diagram";

const TIPS = [
  ["Use daylight or a white light", "Face a window if you can. Keep the flash off."],
  ["Pull the lower lid down gently", "Wash your hands first, and look up."],
  ["Show pink and white", "Fit the pink inner lid in the guide, with some of the white of the eye above it."],
  ["Ask someone to help", "The back camera gives a sharper photo, and it is hard to aim at your own eye."],
];

export default function Home() {
  return (
    <div className="space-y-12">
      <section className="grid items-center gap-8 sm:grid-cols-2">
        <div>
          <h1 className="text-4xl font-semibold tracking-tight text-balance">
            Check for signs of anaemia with a photo of your eyelid
          </h1>
          <p className="mt-4 text-lg text-muted">
            Anaemia means low haemoglobin in the blood. It can make the inside of
            the lower eyelid look pale, and HemaVision measures that colour.
          </p>
          <Link href="/scan" className={`${primaryButton} mt-6 w-full sm:w-auto`}>
            Start a scan
          </Link>
        </div>
        <EyeDiagram />
      </section>

      <section>
        <h2 className="text-2xl font-semibold">How to get a good photo</h2>
        <ul className="mt-4 grid gap-x-8 gap-y-5 sm:grid-cols-2">
          {TIPS.map(([title, text]) => (
            <li key={title}>
              <h3 className="font-medium">{title}</h3>
              <p className="mt-1 text-muted">{text}</p>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2 className="text-2xl font-semibold">What it can and can’t tell you</h2>
        <p className="mt-3 text-muted">
          The answer is “anaemia is likely”, “the photo can’t tell” or “no sign of
          anaemia”. It is often “can’t tell”, and it is sometimes wrong. Only a
          blood test can diagnose anaemia or rule it out.{" "}
          <Link href="/accuracy" className="text-action underline">
            See how accurate it is
          </Link>
        </p>
        <p className="mt-3 text-muted">
          Photos are sent to the HemaVision server, analysed in memory and not
          saved.
        </p>
      </section>
    </div>
  );
}
