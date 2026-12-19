"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, BookOpen } from "lucide-react";
import { CloudWiseMark } from "@/components/CloudWiseMark";

const INTRO_STORAGE_KEY = "cloudwise_intro_dismissed";

type TopologyNodeId =
  | "workload"
  | "rate-card"
  | "elasticity"
  | "tco"
  | "engine";

interface TopologyNodeMeta {
  id: TopologyNodeId;
  label: string;
  tag: string;
  accent: string;
  x: number;
  y: number;
  title: string;
  description: string;
}

const OUTER_NODES: TopologyNodeMeta[] = [
  {
    id: "workload",
    label: "WORKLOAD",
    tag: "INPUTS",
    accent: "#A39BC8",
    x: 72,
    y: 66,
    title: "Workload & 24-Hr Curve",
    description:
      "Models user count, hourly req/s demand, storage, egress, OS control & residency.",
  },
  {
    id: "rate-card",
    label: "RATE CARD",
    tag: "PRICING",
    accent: "#91A697",
    x: 308,
    y: 66,
    title: "ABES Cloud Rate Matrix",
    description:
      "Deterministic INR rates across IaaS, Reserved, PaaS, SaaS, On-Premise & egress.",
  },
  {
    id: "elasticity",
    label: "ELASTICITY",
    tag: "SCALING",
    accent: "#B97A58",
    x: 72,
    y: 204,
    title: "1-Hour Scale-Up Simulator",
    description:
      "Evaluates 70% target utilisation sizing, simulated capacity-related SLA breach hours & peak waste.",
  },
  {
    id: "tco",
    label: "48-MONTH TCO",
    tag: "HORIZON",
    accent: "#A39BC8",
    x: 308,
    y: 204,
    title: "48-Month Break-Even",
    description:
      "Projects 48-month Cloud OpEx against ₹2,40,000 On-Premise CapEx (36-mo amortisation) & ₹3,000/mo upkeep.",
  },
];

const ENGINE_META: TopologyNodeMeta = {
  id: "engine",
  label: "ENGINE",
  tag: "CORE",
  accent: "#B97A58",
  x: 190,
  y: 135,
  title: "Deterministic Decision Core",
  description:
    "Applies rules S1–S3 and D1–D4 from config with zero black-box weights.",
};

export function IntroExperience() {
  const [visible, setVisible] = useState(true);
  const [exiting, setExiting] = useState(false);
  const [sequenceIndex, setSequenceIndex] = useState(0);
  const [hoveredNodeId, setHoveredNodeId] = useState<TopologyNodeId | null>(
    null
  );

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

  const markIntroSeen = useCallback(() => {
    if (typeof window !== "undefined") {
      try {
        window.sessionStorage.setItem(INTRO_STORAGE_KEY, "1");
      } catch {
        // ignore storage errors
      }
    }
  }, []);

  const dismissIntro = useCallback(() => {
    markIntroSeen();
    setExiting(true);
    window.setTimeout(() => {
      setVisible(false);
      setExiting(false);
    }, 320);
  }, [markIntroSeen]);

  useEffect(() => {
    if (!visible) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        dismissIntro();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [visible, dismissIntro]);

  // Sequential illumination across the 4 surrounding nodes when idle
  useEffect(() => {
    if (!visible || hoveredNodeId !== null || typeof window === "undefined") {
      return;
    }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }

    const timer = window.setInterval(() => {
      setSequenceIndex((prev) => (prev + 1) % OUTER_NODES.length);
    }, 1850);

    return () => window.clearInterval(timer);
  }, [visible, hoveredNodeId]);

  if (!visible) return null;

  const activeNodeMeta: TopologyNodeMeta =
    hoveredNodeId === "engine"
      ? ENGINE_META
      : hoveredNodeId
        ? OUTER_NODES.find((n) => n.id === hoveredNodeId) ??
          OUTER_NODES[sequenceIndex]
        : OUTER_NODES[sequenceIndex];

  const activeOuterId =
    hoveredNodeId === "engine" ? null : activeNodeMeta.id;

  return (
    <section
      aria-label="Welcome to CloudWise"
      className={`fixed inset-0 z-50 flex flex-col justify-between overflow-y-auto bg-[#202332] px-6 py-6 text-[#F6F3ED] transition-all duration-300 motion-reduce:transition-none sm:px-10 sm:py-8 ${
        exiting ? "pointer-events-none -translate-y-2.5 opacity-0" : "opacity-100"
      }`}
    >
      {/* Reduced-intensity architectural coordinate grid backdrop */}
      <div
        className="pointer-events-none fixed inset-0 opacity-[0.036]"
        style={{
          backgroundImage:
            "linear-gradient(to right, #F6F3ED 1px, transparent 1px), linear-gradient(to bottom, #F6F3ED 1px, transparent 1px)",
          backgroundSize: "64px 64px",
        }}
        aria-hidden="true"
      />

      {/* Restrained editorial atmospheric illumination around hero & topology */}
      <div
        className="pointer-events-none fixed inset-0"
        style={{
          backgroundImage:
            "radial-gradient(620px 380px at 24% 48%, rgba(163, 155, 200, 0.065), transparent 72%), radial-gradient(540px 380px at 78% 52%, rgba(185, 122, 88, 0.055), transparent 72%)",
        }}
        aria-hidden="true"
      />

      {/* Top Bar: Refined Branding & Skip Control */}
      <header
        className="cw-animate-fade-in relative z-10 mx-auto flex w-full max-w-6xl items-center justify-between gap-4"
        style={{ animationDelay: "30ms" }}
      >
        <div className="flex items-center gap-3.5">
          <CloudWiseMark tone="light" className="h-10 w-10 shrink-0" />
          <div className="flex flex-col">
            <span className="font-serif text-[23px] leading-none tracking-[-0.015em] text-[#F6F3ED]">
              CloudWise
            </span>
            <span className="mt-1.5 font-mono text-[10px] font-medium uppercase tracking-[0.2em] text-[#A39BC8]/90">
              ABES CLOUD · ENGINEERING PLATFORM
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={dismissIntro}
          className="group relative rounded-full border border-[#F6F3ED]/16 px-4 py-1.5 font-mono text-[11px] uppercase tracking-[0.15em] text-[#F6F3ED]/75 transition-all duration-200 hover:border-[#B97A58]/70 hover:text-[#F6F3ED] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#A39BC8]"
        >
          <span className="relative">
            Skip Intro
            <span
              aria-hidden="true"
              className="absolute -bottom-0.5 left-0 h-px w-0 bg-[#B97A58] transition-all duration-200 group-hover:w-full"
            />
          </span>
        </button>
      </header>

      {/* Two-Column Hero Centerpiece + Signature Infrastructure Topology */}
      <div className="relative z-10 mx-auto my-auto grid w-full max-w-6xl items-center gap-10 py-8 lg:grid-cols-12 lg:gap-12 lg:py-10">
        {/* Left: Editorial Copy */}
        <div className="space-y-6 lg:col-span-7">
          <div
            className="cw-animate-fade-up inline-flex items-center gap-2.5 rounded-full border border-[#A39BC8]/30 bg-[#F6F3ED]/[0.035] px-3.5 py-1.5"
            style={{ animationDelay: "80ms" }}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-[#91A697]" />
            <span className="font-mono text-[10.5px] font-medium uppercase tracking-[0.18em] text-[#A39BC8]">
              INTELLIGENT INFRASTRUCTURE DECISIONS
            </span>
          </div>

          <h1 className="font-serif text-[44px] leading-[1.04] tracking-tight text-[#F6F3ED] sm:text-6xl lg:text-[66px]">
            <span
              className="cw-animate-fade-up block"
              style={{ animationDelay: "140ms" }}
            >
              Make Every Cloud
            </span>
            <span
              className="cw-animate-fade-up block"
              style={{ animationDelay: "220ms" }}
            >
              <span className="italic text-[#A39BC8]">Decision</span> Count.
            </span>
          </h1>

          <p
            className="cw-animate-fade-up max-w-xl text-[15px] leading-relaxed text-[#F6F3ED]/76 sm:text-lg"
            style={{ animationDelay: "290ms" }}
          >
            A transparent decision engine for cloud infrastructure, resource
            optimisation, and intelligent scaling.
          </p>

          {/* Staggered CTAs */}
          <div
            className="cw-animate-fade-up flex flex-wrap items-center gap-3.5 pt-2 sm:gap-4"
            style={{ animationDelay: "360ms" }}
          >
            <button
              type="button"
              onClick={dismissIntro}
              className="group inline-flex items-center gap-2.5 rounded-full bg-[#B97A58] px-6 py-3 text-sm font-semibold text-[#FBF9F5] shadow-[0_8px_22px_-10px_rgba(185,122,88,0.6)] transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#c58563] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F6F3ED]"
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
              className="group inline-flex items-center gap-2 rounded-full border border-[#F6F3ED]/22 bg-transparent px-5 py-3 text-sm font-medium text-[#F6F3ED] transition-all duration-200 hover:border-[#A39BC8] hover:bg-[#F6F3ED]/[0.06] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#A39BC8]"
            >
              <BookOpen
                className="h-4 w-4 text-[#A39BC8] transition-colors duration-200 group-hover:text-[#F6F3ED]"
                aria-hidden="true"
              />
              <span>Explore How It Works</span>
            </Link>
          </div>
        </div>

        {/* Right: Signature Infrastructure Topology Visualization */}
        <div
          className="cw-animate-fade-up lg:col-span-5"
          style={{ animationDelay: "240ms" }}
        >
          <div className="relative rounded-2xl border border-[#F6F3ED]/14 bg-[#191C29] p-5 shadow-[0_24px_48px_-28px_rgba(0,0,0,0.65)]">
            <div className="mb-3 flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.16em] text-[#747783]">
              <span>TOPOLOGY · DETERMINISTIC CORE</span>
              <span className="inline-flex items-center gap-1.5 text-[#91A697]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#91A697]" />
                70% TARGET UTILISATION
              </span>
            </div>

            <div className="relative">
              <svg
                viewBox="0 0 380 270"
                className="h-auto w-full select-none"
                role="img"
                aria-label="Interactive cloud infrastructure decision topology linking Workload, Rate Card, Elasticity, and 48-MONTH TCO to the central Engine"
              >
                {/* Slow orbital outer coordinate ring */}
                <circle
                  cx="190"
                  cy="135"
                  r="104"
                  fill="none"
                  stroke="#F6F3ED"
                  strokeOpacity="0.09"
                  strokeWidth="1"
                  strokeDasharray="2 6"
                  className="cw-orbit-slow"
                />
                <circle
                  cx="190"
                  cy="135"
                  r="64"
                  fill="none"
                  stroke="#A39BC8"
                  strokeOpacity="0.2"
                  strokeWidth="1"
                />
                <line
                  x1="190"
                  y1="34"
                  x2="190"
                  y2="236"
                  stroke="#91A697"
                  strokeOpacity="0.2"
                  strokeWidth="1"
                />

                {/* Animated connection paths from each node to central ENGINE */}
                {OUTER_NODES.map((node) => {
                  const isActive =
                    hoveredNodeId === "engine" || activeOuterId === node.id;
                  return (
                    <line
                      key={`link-${node.id}`}
                      x1={node.x}
                      y1={node.y}
                      x2={ENGINE_META.x}
                      y2={ENGINE_META.y}
                      stroke={node.accent}
                      strokeOpacity={isActive ? 0.92 : 0.28}
                      strokeWidth={isActive ? 1.75 : 1.15}
                      strokeDasharray="5 5"
                      className="cw-signal-dash transition-[stroke-opacity,stroke-width] duration-300"
                    />
                  );
                })}

                {/* Interactive Surrounding Nodes */}
                {OUTER_NODES.map((node) => {
                  const isActive = activeOuterId === node.id;
                  return (
                    <g
                      key={node.id}
                      transform={`translate(${node.x}, ${node.y})`}
                      role="button"
                      tabIndex={0}
                      aria-label={`${node.label}: ${node.description}`}
                      onMouseEnter={() => setHoveredNodeId(node.id)}
                      onMouseLeave={() => setHoveredNodeId(null)}
                      onFocus={() => setHoveredNodeId(node.id)}
                      onBlur={() => setHoveredNodeId(null)}
                      className="cursor-pointer focus:outline-none"
                    >
                      {/* Expanded invisible hit target for effortless hover */}
                      <circle r="28" fill="transparent" />

                      {/* Subtle outer illumination halo */}
                      <circle
                        r="23"
                        fill="none"
                        stroke={node.accent}
                        strokeOpacity={isActive ? 0.45 : 0}
                        strokeWidth="1"
                        className="transition-opacity duration-300"
                      />

                      <circle
                        r="18"
                        fill={isActive ? "#262A3C" : "#202332"}
                        stroke={node.accent}
                        strokeOpacity={isActive ? 1 : 0.55}
                        strokeWidth={isActive ? 1.75 : 1.2}
                        className="transition-all duration-300"
                      />
                      <circle
                        r={isActive ? 4.5 : 3.5}
                        fill={node.accent}
                        opacity={isActive ? 1 : 0.72}
                        className={isActive ? "cw-node-pulse" : "transition-all duration-300"}
                      />

                      <text
                        y="33"
                        textAnchor="middle"
                        fontSize="9.5"
                        fontWeight={isActive ? "600" : "500"}
                        letterSpacing="0.08em"
                        fill="#F6F3ED"
                        fillOpacity={isActive ? 1 : 0.74}
                        fontFamily="monospace"
                        className="transition-opacity duration-300"
                      >
                        {node.label}
                      </text>
                    </g>
                  );
                })}

                {/* Central ENGINE Node */}
                <g
                  transform={`translate(${ENGINE_META.x}, ${ENGINE_META.y})`}
                  role="button"
                  tabIndex={0}
                  aria-label={`${ENGINE_META.label}: ${ENGINE_META.description}`}
                  onMouseEnter={() => setHoveredNodeId("engine")}
                  onMouseLeave={() => setHoveredNodeId(null)}
                  onFocus={() => setHoveredNodeId("engine")}
                  onBlur={() => setHoveredNodeId(null)}
                  className="cursor-pointer focus:outline-none"
                >
                  {/* Animated subtle engine perimeter pulse */}
                  <rect
                    x="-48"
                    y="-31"
                    width="96"
                    height="62"
                    rx="13"
                    fill="none"
                    stroke="#B97A58"
                    strokeWidth="1"
                    className="cw-engine-pulse"
                  />
                  {/* Main ENGINE body */}
                  <rect
                    x="-43"
                    y="-26"
                    width="86"
                    height="52"
                    rx="10"
                    fill={hoveredNodeId === "engine" ? "#262A3C" : "#202332"}
                    stroke="#B97A58"
                    strokeWidth={hoveredNodeId === "engine" ? 1.9 : 1.5}
                    className="transition-all duration-300"
                  />
                  {/* Top fine Copper highlight rule */}
                  <line
                    x1="-22"
                    y1="-26"
                    x2="22"
                    y2="-26"
                    stroke="#F6F3ED"
                    strokeOpacity="0.55"
                    strokeWidth="1.2"
                  />
                  <text
                    y="-3"
                    textAnchor="middle"
                    fontSize="11.5"
                    fontWeight="600"
                    letterSpacing="0.14em"
                    fill="#F6F3ED"
                    fontFamily="monospace"
                  >
                    ENGINE
                  </text>
                  <text
                    y="13"
                    textAnchor="middle"
                    fontSize="8.5"
                    letterSpacing="0.06em"
                    fill="#91A697"
                    fontFamily="monospace"
                  >
                    S1–S3 · D1–D4
                  </text>
                </g>
              </svg>
            </div>

            {/* Contextual Tooltip / Active Node Explanation Strip */}
            <div
              aria-live="polite"
              className="mt-2 min-h-[58px] rounded-xl border border-[#F6F3ED]/10 bg-[#202332]/85 px-3.5 py-2.5 transition-colors duration-300"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className="h-2 w-2 rounded-full transition-colors duration-300"
                    style={{ backgroundColor: activeNodeMeta.accent }}
                  />
                  <span className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[#F6F3ED]">
                    {activeNodeMeta.label} · {activeNodeMeta.title}
                  </span>
                </div>
                <span className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-[#747783]">
                  {hoveredNodeId ? "INSPECTING" : "HOVER NODE"}
                </span>
              </div>
              <p className="mt-1 text-[11.5px] leading-snug text-[#F6F3ED]/72">
                {activeNodeMeta.description}
              </p>
            </div>

            {/* Compact System Spec Strip */}
            <div className="mt-3 grid grid-cols-3 gap-2 border-t border-[#F6F3ED]/10 pt-3 font-mono text-[10px] text-[#F6F3ED]/70">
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
      <footer
        className="cw-animate-fade-in relative z-10 mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 border-t border-[#F6F3ED]/12 pt-4 font-mono text-[11px] uppercase tracking-[0.12em] text-[#F6F3ED]/60"
        style={{ animationDelay: "440ms" }}
      >
        <span>70% TARGET UTILISATION / MIN NODES 01 / SCALE DELAY 01 HR</span>
        <span className="ml-auto text-[#F6F3ED]/50">
          PRESS ESC TO ENTER
        </span>
      </footer>
    </section>
  );
}
