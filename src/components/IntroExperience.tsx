"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, BookOpen } from "lucide-react";
import { CloudWiseMark } from "@/components/CloudWiseMark";
import { ObservatoryAtmosphere } from "@/components/ObservatoryAtmosphere";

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
  signalPath: string;
}

const ENGINE_POS = { x: 210, y: 146 };

const OUTER_NODES: TopologyNodeMeta[] = [
  {
    id: "workload",
    label: "WORKLOAD",
    tag: "INPUTS",
    accent: "#A99AFF", // Iris Violet
    x: 78,
    y: 70,
    title: "Workload & 24-Hr Curve",
    description:
      "Models user count, hourly req/s demand, storage, egress, OS control & residency.",
    signalPath: "M 78 70 Q 148 82 210 146",
  },
  {
    id: "rate-card",
    label: "RATE CARD",
    tag: "PRICING",
    accent: "#D9EF79", // Solar Citron
    x: 342,
    y: 70,
    title: "ABES Cloud Rate Matrix",
    description:
      "Fictional ABES Cloud rate card powering deterministic INR-based infrastructure estimates.",
    signalPath: "M 342 70 Q 272 82 210 146",
  },
  {
    id: "elasticity",
    label: "ELASTICITY",
    tag: "SCALING",
    accent: "#FF806D", // Coral Flame
    x: 78,
    y: 222,
    title: "1-Hour Scale-Up Simulator",
    description:
      "Evaluates 70% target utilisation sizing, simulated capacity-related SLA breach hours & peak waste.",
    signalPath: "M 210 146 Q 148 210 78 222",
  },
  {
    id: "tco",
    label: "48-MONTH TCO",
    tag: "OUTCOME",
    accent: "#ADB2C5", // Mist Blue
    x: 342,
    y: 222,
    title: "48-Month Break-Even",
    description:
      "Projects 48-month Cloud OpEx against ₹2,40,000 On-Premise CapEx (36-mo amortisation) & ₹3,000/mo upkeep.",
    signalPath: "M 210 146 Q 272 210 342 222",
  },
];

const SIGNAL_FIELD_FEEDERS = [
  {
    id: "sf-in",
    path: "M 18 32 C 42 40, 56 56, 78 70",
    color: "#A99AFF",
    labelX: 20,
    labelY: 22,
    tag: "DEMAND",
    dur: "3.4s",
  },
  {
    id: "sf-opt",
    path: "M 342 70 C 368 58, 384 44, 404 34",
    color: "#D9EF79",
    labelX: 368,
    labelY: 22,
    tag: "OPTIMISE",
    dur: "3.8s",
  },
  {
    id: "sf-el",
    path: "M 78 222 C 54 236, 38 250, 18 262",
    color: "#FF806D",
    labelX: 18,
    labelY: 279,
    tag: "SCALE",
    dur: "3.2s",
  },
  {
    id: "sf-fin",
    path: "M 342 222 C 366 236, 384 250, 404 262",
    color: "#ADB2C5",
    labelX: 366,
    labelY: 279,
    tag: "VERDICT",
    dur: "4.1s",
  },
] as const;

const ENGINE_META: TopologyNodeMeta = {
  id: "engine",
  label: "ENGINE",
  tag: "CORE",
  accent: "#D9EF79",
  x: ENGINE_POS.x,
  y: ENGINE_POS.y,
  title: "Deterministic Decision Core",
  description:
    "Evaluates OS control, traffic peak, user scale & campus residency constraints with transparent deterministic logic.",
  signalPath: "",
};

export function IntroExperience() {
  const [visible, setVisible] = useState(true);
  const [exiting, setExiting] = useState(false);
  const [sequenceIndex, setSequenceIndex] = useState(0);
  const [hoveredNodeId, setHoveredNodeId] = useState<TopologyNodeId | null>(
    null
  );
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    const onMqChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener("change", onMqChange);

    const params = new URLSearchParams(window.location.search);
    const hasScenarioParam = params.has("scenario");
    const forceIntro = params.get("intro") === "1";

    if (hasScenarioParam) {
      setVisible(false);
    } else if (!forceIntro) {
      try {
        if (window.sessionStorage.getItem(INTRO_STORAGE_KEY) === "1") {
          setVisible(false);
        }
      } catch {
      }
    }

    const onReplay = () => {
      setExiting(false);
      setVisible(true);
    };

    window.addEventListener("cloudwise:replay-intro", onReplay);
    return () => {
      mq.removeEventListener("change", onMqChange);
      window.removeEventListener("cloudwise:replay-intro", onReplay);
    };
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
    if (reducedMotion) {
      setVisible(false);
      setExiting(false);
      return;
    }
    setExiting(true);
    window.setTimeout(() => {
      setVisible(false);
      setExiting(false);
    }, 300);
  }, [markIntroSeen, reducedMotion]);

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

  // Sequential illumination across the 4 orbital nodes when idle
  useEffect(() => {
    if (!visible || hoveredNodeId !== null || reducedMotion) {
      return;
    }

    const timer = window.setInterval(() => {
      setSequenceIndex((prev) => (prev + 1) % OUTER_NODES.length);
    }, 2000);

    return () => window.clearInterval(timer);
  }, [visible, hoveredNodeId, reducedMotion]);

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
      className={`fixed inset-0 z-50 flex flex-col justify-between overflow-y-auto bg-[#111522] px-5 py-5 text-[#F4F0E7] transition-all duration-300 motion-reduce:transition-none sm:px-10 sm:py-7 ${
        exiting ? "pointer-events-none -translate-y-2.5 opacity-0" : "opacity-100"
      }`}
    >
      {/* Multi-layered Electric Observatory Atmospheric Environment */}
      <ObservatoryAtmosphere />

      {/* Top Bar: Refined Observatory Branding & Instant Skip */}
      <header
        className="cw-animate-fade-in relative z-10 mx-auto flex w-full max-w-6xl items-center justify-between gap-3"
        style={{ animationDelay: "30ms" }}
      >
        <div className="flex items-center gap-3">
          <CloudWiseMark tone="observatory" className="h-10 w-10 shrink-0" />
          <div className="flex flex-col">
            <span className="font-serif text-[23px] leading-none tracking-[-0.015em] text-[#F4F0E7]">
              CloudWise
            </span>
            <span className="mt-1.5 font-mono text-[9.5px] font-medium uppercase tracking-[0.2em] text-[#ADB2C5] sm:text-[10px]">
              ABES CLOUD · ENGINEERING PLATFORM
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={dismissIntro}
          className="group relative shrink-0 rounded-full border border-[#293148] bg-[#1B2235]/80 px-4 py-1.5 font-mono text-[10.5px] uppercase tracking-[0.15em] text-[#ADB2C5] transition-all duration-200 hover:border-[#D9EF79]/75 hover:text-[#F4F0E7] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#A99AFF]"
        >
          <span className="relative">
            Skip Intro
            <span
              aria-hidden="true"
              className="absolute -bottom-0.5 left-0 h-px w-0 bg-[#D9EF79] transition-all duration-200 group-hover:w-full"
            />
          </span>
        </button>
      </header>

      {/* Hero Centerpiece: Editorial Typography + CloudWise Signal Field Topology */}
      <div className="relative z-10 mx-auto my-auto grid w-full max-w-6xl items-center gap-8 py-6 sm:py-8 lg:grid-cols-12 lg:gap-12">
        {/* Left Column: Main Editorial Hero */}
        <div className="space-y-5 sm:space-y-6 lg:col-span-6 xl:col-span-7">
          <div
            className="cw-animate-fade-up inline-flex items-center gap-2.5 rounded-full border border-[#293148] bg-[#1B2235]/90 px-3.5 py-1.5"
            style={{ animationDelay: "80ms" }}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-[#D9EF79]" />
            <span className="font-mono text-[10px] font-medium uppercase tracking-[0.18em] text-[#ADB2C5] sm:text-[10.5px]">
              INTELLIGENT INFRASTRUCTURE DECISIONS
            </span>
          </div>

          <h1
            className="font-serif leading-[1.03] tracking-tight text-[#F4F0E7]"
            style={{ fontSize: "clamp(2.65rem, 4.9vw, 4.75rem)" }}
          >
            <span
              className="cw-animate-fade-up block"
              style={{ animationDelay: "140ms" }}
            >
              Make Every Cloud
            </span>
            <span
              className="cw-animate-fade-up block"
              style={{ animationDelay: "215ms" }}
            >
              <span className="italic text-[#A99AFF]">Decision</span> Count
              <span className="text-[#D9EF79]">.</span>
            </span>
          </h1>

          <p
            className="cw-animate-fade-up max-w-xl text-[15px] leading-relaxed text-[#ADB2C5] sm:text-[17px]"
            style={{ animationDelay: "280ms" }}
          >
            A transparent decision engine for cloud infrastructure, resource
            optimisation, and intelligent scaling.
          </p>

          {/* Primary & Secondary CTAs */}
          <div
            className="cw-animate-fade-up flex flex-wrap items-center gap-3.5 pt-1 sm:gap-4"
            style={{ animationDelay: "340ms" }}
          >
            <button
              type="button"
              onClick={dismissIntro}
              className="group inline-flex items-center gap-2.5 rounded-full bg-[#D9EF79] px-6 py-3 text-sm font-bold text-[#111522] shadow-[0_10px_28px_-10px_rgba(217,239,121,0.55)] transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#e5f696] hover:shadow-[0_14px_34px_-10px_rgba(217,239,121,0.72)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F4F0E7]"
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
              className="group inline-flex items-center gap-2 rounded-full border border-[#ADB2C5]/35 bg-[#1B2235]/65 px-5 py-3 text-sm font-medium text-[#F4F0E7] transition-all duration-200 hover:border-[#D9EF79]/75 hover:bg-[#1B2235] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#A99AFF]"
            >
              <BookOpen
                className="h-4 w-4 text-[#A99AFF] transition-colors duration-200 group-hover:text-[#D9EF79]"
                aria-hidden="true"
              />
              <span>Explore How It Works</span>
            </Link>
          </div>
        </div>

        {/* Right Column: The CloudWise Signal Field + Signature Topology */}
        <div
          className="cw-animate-fade-up lg:col-span-6 xl:col-span-5"
          style={{ animationDelay: "220ms" }}
        >
          <div className="relative rounded-2xl border border-[#293148] bg-[#1B2235]/95 p-4 shadow-[0_26px_60px_-28px_rgba(0,0,0,0.78)] sm:p-5">
            {/* Observatory Panel Header */}
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-[#293148] pb-2.5 font-mono text-[9.5px] uppercase tracking-[0.15em] text-[#ADB2C5] sm:text-[10px]">
              <span>THE CLOUDWISE SIGNAL FIELD</span>
              <span className="inline-flex items-center gap-1.5 text-[#D9EF79]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#D9EF79]" />
                70% TARGET UTILISATION
              </span>
            </div>

            {/* Interactive SVG Topology & Generative Signal Network */}
            <div className="relative">
              <svg
                viewBox="0 0 420 292"
                className="h-auto w-full select-none"
                role="img"
                aria-label="Interactive CloudWise Signal Field linking Workload, Rate Card, Elasticity, and 48-MONTH TCO to the central Engine"
              >
                {/* Concentric orbital reference rings */}
                <circle
                  cx={ENGINE_POS.x}
                  cy={ENGINE_POS.y}
                  r="128"
                  fill="none"
                  stroke="#293148"
                  strokeWidth="1"
                  strokeDasharray="2 7"
                  className="cw-orbit-slow"
                />
                <circle
                  cx={ENGINE_POS.x}
                  cy={ENGINE_POS.y}
                  r="86"
                  fill="none"
                  stroke="#A99AFF"
                  strokeOpacity="0.18"
                  strokeWidth="1"
                />
                <line
                  x1="34"
                  y1={ENGINE_POS.y}
                  x2="386"
                  y2={ENGINE_POS.y}
                  stroke="#293148"
                  strokeWidth="0.9"
                  strokeDasharray="2 6"
                />
                <line
                  x1={ENGINE_POS.x}
                  y1="26"
                  x2={ENGINE_POS.x}
                  y2="268"
                  stroke="#293148"
                  strokeWidth="0.9"
                  strokeDasharray="2 6"
                />

                {/* Peripheral Generative Signal Field Feeders */}
                {SIGNAL_FIELD_FEEDERS.map((feeder) => (
                  <g key={feeder.id}>
                    <path
                      d={feeder.path}
                      fill="none"
                      stroke={feeder.color}
                      strokeOpacity="0.32"
                      strokeWidth="1"
                      strokeDasharray="3 5"
                    />
                    <text
                      x={feeder.labelX}
                      y={feeder.labelY}
                      fontSize="7.5"
                      fontFamily="monospace"
                      letterSpacing="0.14em"
                      fill="#ADB2C5"
                      fillOpacity="0.72"
                    >
                      {feeder.tag}
                    </text>
                    {!reducedMotion && (
                      <circle r="2.2" fill={feeder.color} fillOpacity="0.9">
                        <animateMotion
                          dur={feeder.dur}
                          repeatCount="indefinite"
                          path={feeder.path}
                        />
                      </circle>
                    )}
                  </g>
                ))}

                {/* Connecting Signal Paths between Outer Nodes and Central ENGINE */}
                {OUTER_NODES.map((node, idx) => {
                  const isActive =
                    hoveredNodeId === "engine" || activeOuterId === node.id;
                  return (
                    <g key={`link-${node.id}`}>
                      <path
                        d={node.signalPath}
                        fill="none"
                        stroke={node.accent}
                        strokeOpacity={isActive ? 0.95 : 0.28}
                        strokeWidth={isActive ? 1.8 : 1.1}
                        strokeDasharray="5 5"
                        className="cw-signal-dash transition-[stroke-opacity,stroke-width] duration-300"
                      />
                      {!reducedMotion && (
                        <circle
                          r={isActive ? 2.6 : 1.8}
                          fill={node.accent}
                          opacity={isActive ? 1 : 0.55}
                        >
                          <animateMotion
                            dur={`${2.6 + idx * 0.35}s`}
                            repeatCount="indefinite"
                            path={node.signalPath}
                          />
                        </circle>
                      )}
                    </g>
                  );
                })}

                {/* Four Semantic Orbital Nodes */}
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
                      <circle r="30" fill="transparent" />

                      {/* Active illumination halo */}
                      <circle
                        r="24"
                        fill={node.accent}
                        fillOpacity={isActive ? 0.08 : 0}
                        stroke={node.accent}
                        strokeOpacity={isActive ? 0.55 : 0}
                        strokeWidth="1"
                        className="transition-all duration-300"
                      />

                      <circle
                        r={isActive ? 19.5 : 17.5}
                        fill={isActive ? "#111522" : "#151B2B"}
                        stroke={node.accent}
                        strokeOpacity={isActive ? 1 : 0.62}
                        strokeWidth={isActive ? 1.8 : 1.2}
                        className="transition-all duration-300"
                      />

                      <circle
                        r={isActive ? 4.4 : 3.4}
                        fill={node.accent}
                        opacity={isActive ? 1 : 0.78}
                        className={isActive ? "cw-node-pulse" : "transition-all duration-300"}
                      />

                      <text
                        y="33"
                        textAnchor="middle"
                        fontSize="9.2"
                        fontWeight={isActive ? "700" : "500"}
                        letterSpacing="0.09em"
                        fill={isActive ? "#F4F0E7" : "#ADB2C5"}
                        fontFamily="monospace"
                        className="transition-colors duration-300"
                      >
                        {node.label}
                      </text>
                    </g>
                  );
                })}

                {/* Central ENGINE Node (Porcelain with Iris Violet + Solar Citron reticles) */}
                <g
                  transform={`translate(${ENGINE_POS.x}, ${ENGINE_POS.y})`}
                  role="button"
                  tabIndex={0}
                  aria-label={`${ENGINE_META.label}: ${ENGINE_META.description}`}
                  onMouseEnter={() => setHoveredNodeId("engine")}
                  onMouseLeave={() => setHoveredNodeId(null)}
                  onFocus={() => setHoveredNodeId("engine")}
                  onBlur={() => setHoveredNodeId(null)}
                  className="cursor-pointer focus:outline-none"
                >
                  <rect
                    x="-53"
                    y="-34"
                    width="106"
                    height="68"
                    rx="14"
                    fill="none"
                    stroke="#A99AFF"
                    strokeWidth="1"
                    className="cw-engine-pulse"
                  />

                  <rect
                    x="-47"
                    y="-28"
                    width="94"
                    height="56"
                    rx="11"
                    fill="#111522"
                    stroke="#A99AFF"
                    strokeOpacity={hoveredNodeId === "engine" ? 1 : 0.75}
                    strokeWidth={hoveredNodeId === "engine" ? 1.8 : 1.35}
                    className="transition-all duration-300"
                  />

                  {/* Solar Citron precision corner reticles */}
                  <path
                    d="M -39 -28 L -47 -28 L -47 -20 M 39 -28 L 47 -28 L 47 -20 M -39 28 L -47 28 L -47 20 M 39 28 L 47 28 L 47 20"
                    fill="none"
                    stroke="#D9EF79"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                  />

                  <text
                    y="-2"
                    textAnchor="middle"
                    fontSize="12"
                    fontWeight="700"
                    letterSpacing="0.16em"
                    fill="#F4F0E7"
                    fontFamily="monospace"
                  >
                    ENGINE
                  </text>
                  <text
                    y="14"
                    textAnchor="middle"
                    fontSize="8.5"
                    letterSpacing="0.08em"
                    fill="#D9EF79"
                    fontFamily="monospace"
                  >
                    DECISION CORE
                  </text>
                </g>
              </svg>
            </div>

            {/* NODE INSIGHT Live Explanation Panel */}
            <div
              aria-live="polite"
              className="mt-2 min-h-[64px] rounded-xl border border-[#293148] bg-[#111522]/90 px-3.5 py-2.5 transition-colors duration-300"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className="h-2 w-2 rounded-full transition-colors duration-300"
                    style={{ backgroundColor: activeNodeMeta.accent }}
                  />
                  <span className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[#F4F0E7]">
                    {activeNodeMeta.label} · {activeNodeMeta.title}
                  </span>
                </div>
                <span className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-[#D9EF79]">
                  {hoveredNodeId ? "NODE INSIGHT · LOCKED" : "NODE INSIGHT"}
                </span>
              </div>
              <p className="mt-1 text-[11.5px] leading-snug text-[#ADB2C5]">
                {activeNodeMeta.description}
              </p>
            </div>

            {/* Technical Instrumentation Readout */}
            <div className="mt-3 grid grid-cols-3 gap-2 border-t border-[#293148] pt-3 font-mono text-[9.5px] sm:text-[10px]">
              <div>
                <span className="block text-[#ADB2C5]/75">CAPACITY FLOOR</span>
                <span className="text-[#F4F0E7]">MIN INSTANCES 01</span>
              </div>
              <div>
                <span className="block text-[#ADB2C5]/75">SCALE LATENCY</span>
                <span className="text-[#FF806D]">1-HR SCALE-UP DELAY</span>
              </div>
              <div>
                <span className="block text-[#ADB2C5]/75">ANALYSIS WINDOW</span>
                <span className="text-[#D9EF79]">48-MONTH TCO</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Instrumentation Strip */}
      <footer
        className="cw-animate-fade-in relative z-10 mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 border-t border-[#293148] pt-4 font-mono text-[10px] uppercase tracking-[0.12em] text-[#ADB2C5] sm:text-[11px]"
        style={{ animationDelay: "400ms" }}
      >
        <span>
          70% TARGET UTILISATION / MIN INSTANCES 01 / SCALE-UP DELAY 01 HR
        </span>
        <span className="ml-auto text-[#D9EF79]/90">
          Interactive Cloud Cost Advisor
        </span>
      </footer>
    </section>
  );
}
