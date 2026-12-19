"use client";

import React, { useEffect, useState } from "react";
import { Pause, Play, ShieldCheck } from "lucide-react";

const TIMELINE_STEPS = [
  {
    hour: "08:00",
    rps: 110,
    needed: 1,
    activeNoBuffer: 1,
    status: "Steady Baseline",
    detail: "110 req/s ≤ 140 req/s effective capacity. 1 instance serves cleanly.",
  },
  {
    hour: "09:00",
    rps: 320,
    needed: 3,
    activeNoBuffer: 1,
    status: "1-Hr Boot Lag → Simulated Capacity-Related SLA Breach",
    detail:
      "Traffic jumps to 320 req/s (needs 3). Two new VMs start booting now, so only 1 serves during 09:00 (simulated capacity shortfall; does not prove actual downtime).",
  },
  {
    hour: "10:00",
    rps: 320,
    needed: 3,
    activeNoBuffer: 3,
    status: "Scale-Up Active",
    detail: "Both additional VMs join the pool at 10:00. Effective capacity reaches 420 req/s.",
  },
  {
    hour: "11:00",
    rps: 130,
    needed: 1,
    activeNoBuffer: 1,
    status: "Immediate Scale-Down",
    detail:
      "Demand drops to 130 req/s; only scale-up has a 1-hour delay, so active capacity reduces immediately to 1 instance.",
  },
] as const;

export function ScaleDelayDiagram() {
  const [stepIdx, setStepIdx] = useState(1);
  const [playing, setPlaying] = useState(true);
  const [bufferEnabled, setBufferEnabled] = useState(false);

  useEffect(() => {
    if (!playing || typeof window === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const timer = window.setInterval(() => {
      setStepIdx((prev) => (prev + 1) % TIMELINE_STEPS.length);
    }, 2400);

    return () => window.clearInterval(timer);
  }, [playing]);

  const current = TIMELINE_STEPS[stepIdx];
  const activeCount = bufferEnabled
    ? current.activeNoBuffer + 1
    : current.activeNoBuffer;
  const isBreach = activeCount < current.needed;

  return (
    <div className="mt-4 rounded-xl border border-[#E7E4DE] bg-[#F6F3ED]/75 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#747783]">
          Interactive 4-Hour Delay Trace (VM Medium · 140 req/s eff.)
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setBufferEnabled((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10px] font-semibold transition-colors ${
              bufferEnabled
                ? "border-[#91A697] bg-[#91A697]/20 text-[#202332]"
                : "border-[#E7E4DE] bg-[#FBF9F5] text-[#747783] hover:border-[#A39BC8] hover:text-[#202332]"
            }`}
          >
            <ShieldCheck className="h-3 w-3 text-[#91A697]" aria-hidden="true" />
            +1 Standby Buffer: {bufferEnabled ? "ON" : "OFF"}
          </button>
          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            aria-label={playing ? "Pause timeline animation" : "Play timeline animation"}
            className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[#E7E4DE] bg-[#FBF9F5] text-[#202332] transition-colors hover:border-[#A39BC8]"
          >
            {playing ? (
              <Pause className="h-3 w-3" aria-hidden="true" />
            ) : (
              <Play className="h-3 w-3" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* 4-Hour Interactive Nodes */}
      <div className="grid grid-cols-4 gap-2">
        {TIMELINE_STEPS.map((item, idx) => {
          const isSelected = idx === stepIdx;
          const stepActive = bufferEnabled
            ? item.activeNoBuffer + 1
            : item.activeNoBuffer;
          const stepBreach = stepActive < item.needed;

          return (
            <button
              key={item.hour}
              type="button"
              onClick={() => {
                setPlaying(false);
                setStepIdx(idx);
              }}
              className={`rounded-lg border px-2.5 py-2 text-left transition-all duration-200 ${
                isSelected
                  ? stepBreach
                    ? "border-[#B97A58] bg-[#B97A58]/10 shadow-xs"
                    : "border-[#202332] bg-[#FBF9F5] shadow-xs"
                  : "border-[#E7E4DE] bg-[#FBF9F5]/60 opacity-80 hover:opacity-100"
              }`}
            >
              <div className="flex items-center justify-between font-mono text-[10px]">
                <span className="font-semibold text-[#202332]">{item.hour}</span>
                <span
                  className={
                    stepBreach
                      ? "font-semibold text-[#B97A58]"
                      : "text-[#3D5A45]"
                  }
                >
                  {stepActive}/{item.needed}
                </span>
              </div>
              <div className="mt-1.5 flex items-center gap-1">
                {Array.from({ length: item.needed }).map((_, nIdx) => {
                  const online = nIdx < stepActive;
                  return (
                    <span
                      key={nIdx}
                      className={`h-2 flex-1 rounded-xs transition-colors duration-300 ${
                        online
                          ? "bg-[#91A697]"
                          : "border border-dashed border-[#B97A58] bg-[#B97A58]/20"
                      }`}
                    />
                  );
                })}
              </div>
              <p className="mt-1 font-mono text-[9px] text-[#747783] tabular-nums">
                {item.rps} req/s
              </p>
            </button>
          );
        })}
      </div>

      {/* Active step explanation */}
      {(() => {
        const pendingCount = Math.max(0, current.needed - activeCount);
        const effCapacity = activeCount * 140;
        const deficitRps = Math.max(0, current.rps - effCapacity);
        const deficitPct =
          current.rps > 0 ? Math.round((deficitRps / current.rps) * 100) : 0;

        return (
          <div className="mt-3 space-y-2 rounded-lg border border-[#E7E4DE] bg-[#FBF9F5] px-3 py-2.5 text-xs">
            <div>
              <span
                className={`font-mono text-[10px] font-semibold uppercase tracking-wider ${
                  isBreach ? "text-[#B97A58]" : "text-[#3D5A45]"
                }`}
              >
                {current.hour} ·{" "}
                {bufferEnabled && current.hour === "09:00"
                  ? "SIMULATED CAPACITY-RELATED SLA BREACH (2 Active vs 3 Needed)"
                  : current.status}
              </span>
              <p className="mt-0.5 text-[11px] leading-relaxed text-[#747783]">
                {current.detail}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-1.5 border-t border-[#E7E4DE]/80 pt-2 font-mono text-[10px] tabular-nums text-[#747783] sm:grid-cols-3">
              <span>Req / Active: <strong className="text-[#202332]">{current.needed} / {activeCount}</strong></span>
              <span>Pending (+1h): <strong className="text-[#B97A58]">{pendingCount}</strong></span>
              <span>Eff. Cap (70%): <strong className="text-[#202332]">{effCapacity} req/s</strong></span>
              <span>Req RPS: <strong className="text-[#202332]">{current.rps} req/s</strong></span>
              <span>Deficit: <strong className={deficitRps > 0 ? "text-[#B97A58]" : "text-[#3D5A45]"}>{deficitRps > 0 ? `-${deficitRps} req/s (${deficitPct}%)` : "0 (0%)"}</strong></span>
              <span>Breach Hrs: <strong className="text-[#202332]">{TIMELINE_STEPS.filter((s) => (bufferEnabled ? s.activeNoBuffer + 1 : s.activeNoBuffer) < s.needed).length}</strong></span>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
