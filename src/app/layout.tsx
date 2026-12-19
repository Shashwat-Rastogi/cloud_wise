import type { Metadata } from "next";
import Link from "next/link";
import { Cloud, Compass, Scale, BookOpen } from "lucide-react";
import { STUDENT_META } from "@/config/cloudwise";
import "./globals.css";

export const metadata: Metadata = {
  title: "CloudWise · ABES Cloud Workload & Cost Advisor",
  description:
    "Cloud service model, deployment model, monthly cost, elasticity, mixed-plan, and break-even simulator for ABES Cloud (Problem 2).",
};

const NAV_LINKS = [
  { href: "/", label: "Advisor", icon: Compass },
  { href: "/compare", label: "Compare Scenarios", icon: Scale },
  { href: "/how-we-decide", label: "How We Decide", icon: BookOpen },
] as const;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen flex flex-col bg-slate-50 text-slate-900 antialiased selection:bg-indigo-100 selection:text-indigo-900">
        <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
            <Link
              href="/"
              className="group flex items-center gap-3 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm transition-colors group-hover:bg-indigo-700">
                <Cloud className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="flex flex-col">
                <span className="text-base font-bold tracking-tight text-slate-900">
                  {STUDENT_META.appName}
                </span>
                <span className="text-xs font-medium text-slate-500">
                  ABES Cloud · Problem {STUDENT_META.problem}
                </span>
              </span>
            </Link>

            <nav
              aria-label="Primary Navigation"
              className="flex flex-wrap items-center gap-1 sm:gap-2"
            >
              {NAV_LINKS.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-indigo-50 hover:text-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                  >
                    <Icon className="h-4 w-4 text-slate-500" aria-hidden="true" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>

            <div className="inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-indigo-50/70 px-3 py-1 text-xs font-semibold text-indigo-800">
              <span
                className="h-2 w-2 rounded-full bg-emerald-500"
                aria-hidden="true"
              />
              <span className="tabular-nums">
                {STUDENT_META.name} · {STUDENT_META.rollNo}
              </span>
            </div>
          </div>
        </header>

        <main className="flex-1">{children}</main>

        <footer className="border-t border-slate-200 bg-white">
          <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-3 px-4 py-6 text-xs text-slate-600 sm:flex-row sm:items-center sm:px-6 lg:px-8">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-medium text-slate-700">
              <span>{STUDENT_META.name}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">Roll No: {STUDENT_META.rollNo}</span>
              <span aria-hidden="true">·</span>
              <span>
                GitHub:{" "}
                <a
                  href={`https://github.com/${STUDENT_META.githubUsername}`}
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold text-indigo-600 underline-offset-2 hover:underline"
                >
                  {STUDENT_META.githubUsername}
                </a>
              </span>
            </div>
            <p className="text-slate-500">
              Simulated ABES Cloud rate card for educational decision support · Zero-cost architecture (₹0 spent).
            </p>
          </div>
        </footer>
      </body>
    </html>
  );
}
