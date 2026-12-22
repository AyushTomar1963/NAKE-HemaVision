import type { Metadata } from "next";
import { Geist } from "next/font/google";
import Link from "next/link";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: { default: "HemaVision", template: "%s | HemaVision" },
  description: "Check for signs of anaemia with a photo of the inner lower eyelid",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">
        <header className="no-print border-b border-line bg-card">
          <nav
            aria-label="Main"
            className="mx-auto flex max-w-3xl items-center gap-1 px-4 py-2"
          >
            <Link href="/" className="mr-auto py-2 text-lg font-semibold">
              HemaVision
            </Link>
            <Link href="/accuracy" className="rounded-lg px-3 py-3 hover:bg-page">
              Accuracy
            </Link>
            <Link href="/scan" className="rounded-lg px-3 py-3 hover:bg-page">
              Scan
            </Link>
          </nav>
        </header>
        <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8">
          {children}
        </main>
        <footer className="border-t border-line bg-card">
          <p className="mx-auto max-w-3xl px-4 py-5 text-sm text-muted">
            <strong className="text-ink">
              Get medical help now for chest pain, fainting, shortness of breath
              at rest, or heavy bleeding
            </strong>
            , whatever a scan says. HemaVision is a research prototype, not a
            medical device.
          </p>
        </footer>
      </body>
    </html>
  );
}
