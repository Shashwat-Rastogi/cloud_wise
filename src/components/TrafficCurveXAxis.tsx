"use client";

import React, { useEffect, useState } from "react";

export interface HourlyAxisTick {
  hour: number;
  label: string;
  x: number;
  y: number;
}

export interface HourlyAxisLayout {
  width: number;
  height: number;
  staggered: boolean;
  columnWidth: number;
  ticks: HourlyAxisTick[];
}

/**
 * Computes responsive SVG coordinates for all 24 hour labels (00..23) inside
 * the measured bar-track width. Reserves right/left label clearance so the
 * final "23" tick never extends past containerWidth on narrow viewports.
 */
export function computeHourlyAxisLayout(
  containerWidth: number
): HourlyAxisLayout {
  const width = Math.max(180, Math.round(containerWidth));
  const barTrackPadX = width < 400 ? 6 : 10;
  const innerWidth = Math.max(120, width - barTrackPadX * 2);
  const columnWidth = innerWidth / 24;
  const staggered = columnWidth < 14;
  const height = staggered ? 26 : 16;

  // Reserve half a 2-digit monospace glyph width (~6.5px at 9.5–10px font) + safety margin
  const leftClamp = 8;
  const rightClamp = width - 8;

  const ticks: HourlyAxisTick[] = Array.from({ length: 24 }, (_, hour) => {
    const rawX = barTrackPadX + (hour + 0.5) * columnWidth;
    const clampedX =
      Math.round(Math.min(rightClamp, Math.max(leftClamp, rawX)) * 10) / 10;
    const y = staggered ? (hour % 2 === 0 ? 10 : 22) : 12;

    return {
      hour,
      label: String(hour).padStart(2, "0"),
      x: clampedX,
      y,
    };
  });

  return {
    width,
    height,
    staggered,
    columnWidth,
    ticks,
  };
}

interface TrafficCurveXAxisProps {
  containerRef: React.RefObject<HTMLDivElement | null>;
  breachHours?: number[];
}

export function TrafficCurveXAxis({
  containerRef,
  breachHours = [],
}: TrafficCurveXAxisProps) {
  const [measuredWidth, setMeasuredWidth] = useState<number>(300);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof window === "undefined") return;

    const update = () => {
      const next = el.getBoundingClientRect().width;
      if (next > 0) {
        setMeasuredWidth(next);
      }
    };

    update();

    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", update, { passive: true });
      return () => window.removeEventListener("resize", update);
    }

    const ro = new ResizeObserver((entries) => {
      const entryWidth = entries[0]?.contentRect.width;
      if (entryWidth && entryWidth > 0) {
        setMeasuredWidth(entryWidth);
      } else {
        update();
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [containerRef]);

  const layout = computeHourlyAxisLayout(measuredWidth);

  return (
    <svg
      viewBox={`0 0 ${layout.width} ${layout.height}`}
      className="mt-1.5 block h-auto w-full select-none"
      role="img"
      aria-label="24-hour traffic curve horizontal hour labels 00 to 23"
    >
      {layout.ticks.map((tick) => {
        const isBreach = breachHours.includes(tick.hour);
        return (
          <text
            key={tick.hour}
            x={tick.x}
            y={tick.y}
            textAnchor="middle"
            fontSize={layout.staggered ? "9" : "10"}
            fontFamily="IBM Plex Mono, monospace"
            fontWeight={isBreach ? "700" : "400"}
            fill={isBreach ? "#B97A58" : "#747783"}
          >
            {tick.label}
          </text>
        );
      })}
    </svg>
  );
}
