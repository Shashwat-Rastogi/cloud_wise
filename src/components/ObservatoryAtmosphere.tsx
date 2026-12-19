"use client";

import React, { useEffect, useState } from "react";

interface ParallaxOffset {
  x: number;
  y: number;
}

const INTERSECTION_BEACONS = [
  { x: 192, y: 192, color: "#A99AFF", delay: "0s" },
  { x: 512, y: 320, color: "#D9EF79", delay: "1.4s" },
  { x: 896, y: 192, color: "#FF806D", delay: "2.3s" },
  { x: 1088, y: 512, color: "#D9EF79", delay: "0.8s" },
  { x: 320, y: 640, color: "#ADB2C5", delay: "3.1s" },
  { x: 1216, y: 320, color: "#A99AFF", delay: "4.0s" },
] as const;

export function ObservatoryAtmosphere() {
  const [parallax, setParallax] = useState<ParallaxOffset>({ x: 0, y: 0 });

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (!window.matchMedia("(pointer: fine)").matches) return;

    let rafId = 0;
    const onMouseMove = (e: MouseEvent) => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const nx = (e.clientX / window.innerWidth - 0.5) * 2;
        const ny = (e.clientY / window.innerHeight - 0.5) * 2;
        setParallax({ x: nx, y: ny });
      });
    };

    window.addEventListener("mousemove", onMouseMove, { passive: true });
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener("mousemove", onMouseMove);
    };
  }, []);

  return (
    <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
      {/* Layer 1: Fine engineering coordinate grid (#293148) */}
      <div
        className="absolute inset-0 opacity-65"
        style={{
          backgroundImage:
            "linear-gradient(to right, rgba(41, 49, 72, 0.55) 1px, transparent 1px), linear-gradient(to bottom, rgba(41, 49, 72, 0.55) 1px, transparent 1px)",
          backgroundSize: "64px 64px",
        }}
      />

      {/* Layer 2: Restrained Iris Violet & Solar Citron atmospheric depth */}
      <div
        className="absolute inset-0 transition-transform duration-500 ease-out motion-reduce:transform-none"
        style={{
          transform: `translate3d(${parallax.x * -6}px, ${parallax.y * -6}px, 0)`,
          backgroundImage:
            "radial-gradient(640px 420px at 22% 46%, rgba(169, 154, 255, 0.13), transparent 70%), radial-gradient(560px 420px at 78% 54%, rgba(217, 239, 121, 0.06), transparent 68%), radial-gradient(420px 320px at 66% 24%, rgba(255, 128, 109, 0.055), transparent 72%)",
        }}
      />

      {/* Layer 3: Architectural orbital telemetry contours & coordinate intersections */}
      <svg
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 h-full w-full transition-transform duration-700 ease-out motion-reduce:transform-none"
        style={{
          transform: `translate3d(${parallax.x * 8}px, ${parallax.y * 8}px, 0)`,
        }}
      >
        {/* Topographic contour arcs across observatory horizon */}
        <g className="cw-contour-drift" fill="none" stroke="#293148">
          <path
            d="M -80 690 Q 320 570 720 650 T 1520 540"
            strokeWidth="1.15"
            strokeOpacity="0.85"
          />
          <path
            d="M -80 735 Q 350 615 740 690 T 1520 590"
            strokeWidth="0.9"
            strokeOpacity="0.6"
          />
          <path
            d="M -80 210 Q 420 130 820 235 T 1520 170"
            strokeWidth="0.95"
            strokeOpacity="0.65"
            strokeDasharray="4 7"
          />
          {/* Cross-regional telemetry trajectory */}
          <path
            d="M 192 192 C 380 280, 720 260, 1088 512"
            stroke="#A99AFF"
            strokeOpacity="0.16"
            strokeWidth="1"
            strokeDasharray="3 8"
          />
          <path
            d="M 320 640 C 560 540, 860 390, 1216 320"
            stroke="#D9EF79"
            strokeOpacity="0.13"
            strokeWidth="1"
            strokeDasharray="2 9"
          />
        </g>

        {/* Independent slow orbital rings */}
        <circle
          cx="720"
          cy="450"
          r="330"
          fill="none"
          stroke="#293148"
          strokeWidth="1"
          strokeDasharray="3 9"
          className="cw-orbit-field-cw"
        />
        <circle
          cx="720"
          cy="450"
          r="465"
          fill="none"
          stroke="#A99AFF"
          strokeOpacity="0.12"
          strokeWidth="1"
          strokeDasharray="2 14"
          className="cw-orbit-field-ccw"
        />

        {/* Selected illuminated engineering intersections */}
        {INTERSECTION_BEACONS.map((b, idx) => (
          <g key={idx} transform={`translate(${b.x}, ${b.y})`}>
            <path
              d="M -6 0 L 6 0 M 0 -6 L 0 6"
              stroke="#293148"
              strokeWidth="1"
            />
            <circle
              r="2.4"
              fill={b.color}
              className="cw-beacon-pulse"
              style={{ animationDelay: b.delay }}
            />
          </g>
        ))}
      </svg>
    </div>
  );
}
