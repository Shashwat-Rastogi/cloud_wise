import type { Metadata } from "next";
import { IBM_Plex_Mono, Instrument_Serif, Manrope } from "next/font/google";
import { STUDENT_META } from "@/config/cloudwise";
import { SiteHeader } from "@/components/SiteHeader";
import { ReplayIntroButton } from "@/components/ReplayIntroButton";
import "./globals.css";

const instrumentSerif = Instrument_Serif({
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  variable: "--font-instrument-serif",
  display: "swap",
});

const manrope = Manrope({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-manrope",
  display: "swap",
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-ibm-plex-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "CloudWise · ABES Cloud Workload & Cost Advisor",
  description:
    "Cloud service model, deployment model, monthly cost, elasticity, mixed-plan, and break-even simulator for ABES Cloud.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${instrumentSerif.variable} ${manrope.variable} ${ibmPlexMono.variable}`}
    >
      <body className="relative flex min-h-screen flex-col bg-[#F6F3ED] font-sans text-[#202332] antialiased">
        {/* Subtle paper-grain texture */}
        <div
          className="cw-grain pointer-events-none fixed inset-0 z-0"
          aria-hidden="true"
        />

        <div className="relative z-10 flex min-h-screen flex-col">
          <SiteHeader />

          <main className="flex-1">{children}</main>

          <footer className="border-t border-[#E7E4DE] bg-[#FBF9F5]">
            <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-3 px-4 py-6 text-xs text-[#747783] sm:flex-row sm:items-center sm:px-6 lg:px-8">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-medium text-[#202332]">
                <span>{STUDENT_META.name}</span>
                <span className="text-[#E7E4DE]" aria-hidden="true">
                  |
                </span>
                <span className="font-mono text-[11px] text-[#747783] tabular-nums">
                  Roll No: {STUDENT_META.rollNo}
                </span>
                <span className="text-[#E7E4DE]" aria-hidden="true">
                  |
                </span>
                <span>
                  GitHub:{" "}
                  <a
                    href={`https://github.com/${STUDENT_META.githubUsername}`}
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold text-[#B97A58] underline-offset-4 transition-colors hover:text-[#202332] hover:underline"
                  >
                    {STUDENT_META.githubUsername}
                  </a>
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-[#747783]">
                <span>Simulated ABES Cloud rate card · Zero-cost architecture (₹0 spent)</span>
                <span className="text-[#E7E4DE]" aria-hidden="true">
                  |
                </span>
                <ReplayIntroButton />
              </div>
            </div>
          </footer>
        </div>
      </body>
    </html>
  );
}
