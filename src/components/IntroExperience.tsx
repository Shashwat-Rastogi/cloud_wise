"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, BookOpen } from "lucide-react";
import { CloudWiseMark } from "@/components/CloudWiseMark";

const INTRO_STORAGE_KEY = "cloudwise_intro_dismissed";

export function IntroExperience() {
  const [visible, setVisible] = useState(true);
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const params = new URLSearchParams(window.location.search);
    const forceIntro = params.get("intro") === "1";

    if (!forceIntro) {
      try {
        if (window.sessionStorage.getItem(INTRO_STORAGE_KEY) === "1") {
          setVisible(false);
          return;
        }
      } catch {
        // ignore storage restrictions
      }
    }

    const onReplay = () => {
      setExiting(false);
      setVisible(true);
    };

    window.addEventListener("cloudwise:replay-intro", onReplay);
    return () => window.removeEventListener("cloudwise:replay-intro", onReplay);
  }, []);

  const markIntroSeen = () => {
    if (typeof window !== "undefined") {
      try {
        window.sessionStorage.setItem(INTRO_STORAGE_KEY, "1");
      } catch {
        // ignore storage errors
      }
    }
  };

  const dismissIntro = () => {
    markIntroSeen();
    setExiting(true);
    setTimeout(() => {
      setVisible(false);
      setExiting(false);
    }, 340);
  };

  useEffect(() => {
    if (!visible) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        dismissIntro();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  if (!visible) return null;

  return (
    <section
      aria-label="Welcome to CloudWise"
      className={`fixed inset-0 z-50 flex flex-col justify-between overflow-y-auto bg-[#202332] px-6 py-6 text-[#F6F3ED] transition-all duration-350 sm:px-10 sm:py-8 ${
        exiting ? "pointer-events-none -translate-y-3 opacity-0" : "opacity-100"
      }`}
    >
      {/* Subtle architectural coordinate grid backdrop */}
      <div
        className="pointer-events-none fixed inset-0 opacity-[0.06]"
        style={{
          backgroundImage:
            "linear-gradient(to right, #F6F3ED 1px, transparent 1px), linear-gradient(to bottom, #F6F3ED 1px, transparent 1px)",
          backgroundSize: "64px 64px",
        }}
        aria-hidden="true"
      />

      {/* Top Bar */}
      <div
        className="cw-animate-fade-in relative z-10 mx-auto flex w-full max-w-6xl items-center justify-between"
        style={{ animationDelay: "40ms" }}
      >
        <div className="flex items-center gap-3">
          <CloudWiseMark tone="light" className="h-9 w-9" />
          <div className="flex flex-col">
            <span className="font-serif text-xl leading-none tracking-tight text-[#F6F3ED]">
              CloudWise
            </span>
            <span className="mt-1 font-mono text-[10px] uppercase tracking-[0.18em] text-[#A39BC8]">
              ABES CLOUD · PROBLEM 02
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => dismissIntro()}
          className="rounded-full border border-[#F6F3ED]/18 px-4 py-1.5 font-mono text-[11px] uppercase tracking-[0.14em] text-[#F6F3ED]/75 transition-all duration-200 hover:border-[#B97A58] hover:text-[#F6F3ED] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#A39BC8]"
        >
          Skip Intro
        </button>
      </div>

      {/* Main Editorial Centerpiece + Abstract Infrastructure Illustration */}
      <div className="relative z-10 mx-auto my-auto grid w-full max-w-6xl items-center gap-12 py-10 lg:grid-cols-12">
        {/* Left: Editorial Copy */}
        <div className="space-y-6 lg:col-span-7">
          <div
            className="cw-animate-fade-up inline-flex items-center gap-2.5 rounded-full border border-[#A39BC8]/30 bg-[#F6F3ED]/[0.04] px-3.5 py-1.5"
            style={{ animationDelay: "90ms" }}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-[#91A697]" />
            <span className="font-mono text-[11px] font-medium uppercase tracking-[0.16em] text-[#A39BC8]">
              ABES CLOUD · PROBLEM 02
            </span>
          </div>

          <h1
            className="cw-animate-fade-up font-serif text-5xl leading-[1.03] tracking-tight text-[#F6F3ED] sm:text-6xl lg:text-[68px]"
            style={{ animationDelay: "170ms" }}
          >
            Make Every Cloud{" "}
            <span className="italic text-[#A39BC8]">Decision</span> Count.
          </h1>

          <p
            className="cw-animate-fade-up max-w-xl text-base leading-relaxed text-[#F6F3ED]/75 sm:text-lg"
            style={{ animationDelay: "250ms" }}
          >
            A transparent decision engine for cloud infrastructure, resource
            optimisation, and intelligent scaling.
          </p>

          {/* Staggered CTAs */}
          <div
            className="cw-animate-fade-up flex flex-wrap items-center gap-4 pt-2"
            style={{ animationDelay: "340ms" }}
          >
            <button
              type="button"
              onClick={() => dismissIntro()}
              className="group inline-flex items-center gap-2.5 rounded-full bg-[#B97A58] px-6 py-3 text-sm font-semibold text-[#FBF9F5] shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#a96b4a] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F6F3ED]"
            >
              <span>Enter CloudWise</span>
              <ArrowRight
                className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1"
                aria-hidden="true"
              />
            </button>

            <Link
              href="/how-we-decide"
              onClick={markIntroSeen}
              className="group inline-flex items-center gap-2 rounded-full border border-[#F6F3ED]/22 bg-transparent px-5 py-3 text-sm font-medium text-[#F6F3ED] transition-all duration-200 hover:border-[#A39BC8] hover:bg-[#F6F3ED]/[0.05] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#A39BC8]"
            >
              <BookOpen
                className="h-4 w-4 text-[#A39BC8] transition-transform duration-200 group-hover:scale-105"
                aria-hidden="true"
              />
              <span>Explore How It Works</span>
            </Link>
          </div>
        </div>

        {/* Right: Abstract Infrastructure Topology Illustration */}
        <div
          className="cw-animate-fade-up lg:col-span-5"
          style={{ animationDelay: "280ms" }}
        >
          <div className="relative rounded-2xl border border-[#F6F3ED]/12 bg-[#1A1D2A] p-5">
            <div className="mb-3 flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.16em] text-[#747783]">
              <span>TOPOLOGY · DETERMINISTIC ENGINE</span>
              <span className="text-[#91A697]">70% SLA TARGET</span>
            </div>

            <svg
              viewBox="0 0 380 270"
              className="h-auto w-full"
              role="img"
              aria-label="Abstract cloud infrastructure decision topology illustration"
            >
              {/* Concentric orbital precision rings */}
              <circle
                cx="190"
                cy="135"
                r="102"
                fill="none"
                stroke="#F6F3ED"
                strokeOpacity="0.07"
                strokeDasharray="3 5"
              />
              <circle
                cx="190"
                cy="135"
                r="62"
                fill="none"
                stroke="#A39BC8"
                strokeOpacity="0.18"
              />

              {/* Animated connection paths */}
              <path
                d="M72 68 L190 135 L308 68"
                fill="none"
                stroke="#A39BC8"
                strokeOpacity="0.45"
                strokeWidth="1.25"
                strokeDasharray="5 5"
                className="cw-signal-dash"
              />
              <path
                d="M72 202 L190 135 L308 202"
                fill="none"
                stroke="#B97A58"
                strokeOpacity="0.48"
                strokeWidth="1.25"
                strokeDasharray="5 5"
                className="cw-signal-dash"
              />
              <line
                x1="190"
                y1="38"
                x2="190"
                y2="232"
                stroke="#91A697"
                strokeOpacity="0.3"
                strokeWidth="1"
              />

              {/* Outer Nodes */}
              {/* Top-left: Workload */}
              <g transform="translate(72, 68)">
                <circle r="18" fill="#202332" stroke="#A39BC8" strokeWidth="1.3" />
                <circle r="4" fill="#A39BC8" className="cw-node-pulse" />
                <text
                  y="32"
                  textAnchor="middle"
                  fontSize="9"
                  fill="#F6F3ED"
                  fillOpacity="0.7"
                  fontFamily="monospace"
                >
                  WORKLOAD
                </text>
              </g>

              {/* Top-right: Cost Matrix */}
              <g transform="translate(308, 68)">
                <circle r="18" fill="#202332" stroke="#91A697" strokeWidth="1.3" />
                <circle r="4" fill="#91A697" className="cw-node-pulse" />
                <text
                  y="32"
                  textAnchor="middle"
                  fontSize="9"
                  fill="#F6F3ED"
                  fillOpacity="0.7"
                  fontFamily="monospace"
                >
                  RATE CARD
                </text>
              </g>

              {/* Bottom-left: Elasticity */}
              <g transform="translate(72, 202)">
                <circle r="18" fill="#202332" stroke="#B97A58" strokeWidth="1.3" />
                <circle r="4" fill="#B97A58" className="cw-node-pulse" />
                <text
                  y="32"
                  textAnchor="middle"
                  fontSize="9"
                  fill="#F6F3ED"
                  fillOpacity="0.7"
                  fontFamily="monospace"
                >
                  ELASTICITY
                </text>
              </g>

              {/* Bottom-right: Break-Even */}
              <g transform="translate(308, 202)">
                <circle r="18" fill="#202332" stroke="#A39BC8" strokeWidth="1.3" />
                <circle r="4" fill="#A39BC8" className="cw-node-pulse" />
                <text
                  y="32"
                  textAnchor="middle"
                  fontSize="9"
                  fill="#F6F3ED"
                  fillOpacity="0.7"
                  fontFamily="monospace"
                >
                  48M TCO
                </text>
              </g>

              {/* Center Core Engine Node */}
              <g transform="translate(190, 135)">
                <rect
                  x="-38"
                  y="-24"
                  width="76"
                  height="48"
                  rx="10"
                  fill="#202332"
                  stroke="#B97A58"
                  strokeWidth="1.5"
                />
                <text
                  y="-3"
                  textAnchor="middle"
                  fontSize="10"
                  fontWeight="600"
                  fill="#F6F3ED"
                  fontFamily="monospace"
                >
                  ENGINE
                </text>
                <text
                  y="12"
                  textAnchor="middle"
                  fontSize="8.5"
                  fill="#91A697"
                  fontFamily="monospace"
                >
                  S1-S3 · D1-D4
                </text>
              </g>
            </svg>

            {/* Precision bottom spec strip */}
            <div className="mt-3 grid grid-cols-3 gap-2 border-t border-[#F6F3ED]/10 pt-3 font-mono text-[10px] text-[#F6F3ED]/65">
              <div>
                <span className="block text-[#747783]">MODELS</span>
                <span className="text-[#F6F3ED]">IaaS / PaaS / SaaS</span>
              </div>
              <div>
                <span className="block text-[#747783]">DELAY</span>
                <span className="text-[#B97A58]">1-HR BOOT LAG</span>
              </div>
              <div>
                <span className="block text-[#747783]">BILLING</span>
                <span className="text-[#91A697]">720 HRS / MO</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Metric Strip */}
      <div
        className="cw-animate-fade-in relative z-10 mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 border-t border-[#F6F3ED]/12 pt-4 font-mono text-[11px] text-[#F6F3ED]/60"
        style={{ animationDelay: "420ms" }}
      >
        <span>TARGET UTILISATION: 70% · MIN INSTANCES: 1 · SCALE DELAY: 1 HR</span>
        <span>PRESS ESC OR SKIP TO PROCEED</span>
      </div>
    </section>
  );
}
