"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
} from "lucide-react";
import { ABES_RATE_CARD, type IaasSizeKey } from "@/config/cloudwise";
import {
  BLAST_PRESETS,
  normalizeBlastConfig,
  runBlastLabSimulation,
} from "@/lib/blast-lab";
import {
  SCALE_MODEL_ASSUMPTIONS,
  SLA_BREACH_DISCLAIMER,
} from "@/lib/feasibility";
import type {
  BlastLabConfig,
  BlastTrafficPattern,
} from "@/lib/intelligence-types";
import type { WorkloadInput } from "@/lib/types";

interface BlastLabPanelProps {
  baseWorkload: Required<WorkloadInput>;
  initialHour?: number | null;
  onApplyCurveToAdvisor?: (hourlyRps: number[], name: string) => void;
}

function formatInr(amount: number): string {
  return `₹${new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: 2,
  }).format(amount)}`;
}

export function BlastLabPanel({
  baseWorkload,
  initialHour = null,
  onApplyCurveToAdvisor,
}: BlastLabPanelProps) {
  const [config, setConfig] = useState<BlastLabConfig>(() =>
    normalizeBlastConfig({
      concurrentUsers: Math.min(800, Math.max(100, baseWorkload.users)),
      iaasSize: baseWorkload.iaasSize,
      storageGb: baseWorkload.storageGb,
      dataOutGb: baseWorkload.dataOutGb,
      pattern: "flash-crowd",
      baseWorkloadName: baseWorkload.name,
    })
  );
  const [useWorkloadCurve, setUseWorkloadCurve] = useState(false);

  const result = useMemo(
    () =>
      runBlastLabSimulation(
        config,
        useWorkloadCurve ? baseWorkload.hourlyRps : undefined
      ),
    [config, useWorkloadCurve, baseWorkload.hourlyRps]
  );

  const [selectedHour, setSelectedHour] = useState<number>(() =>
    initialHour !== null && initialHour >= 0 && initialHour <= 23
      ? initialHour
      : result.highestDeficitHour ?? 10
  );
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (initialHour !== null && initialHour >= 0 && initialHour <= 23) {
      setSelectedHour(initialHour);
      setUseWorkloadCurve(true);
    }
  }, [initialHour]);

  useEffect(() => {
    if (!playing || typeof window === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setPlaying(false);
      return;
    }

    const id = window.setInterval(() => {
      setSelectedHour((prev) => {
        if (prev >= 23) {
          setPlaying(false);
          return 23;
        }
        return prev + 1;
      });
    }, 650);

    return () => window.clearInterval(id);
  }, [playing]);

  const applyPreset = (pattern: BlastTrafficPattern) => {
    const preset = BLAST_PRESETS[pattern];
    setUseWorkloadCurve(false);
    setPlaying(false);
    setConfig((prev) =>
      normalizeBlastConfig({
        ...prev,
        ...preset.defaults,
        pattern,
      })
    );
  };

  const activeHourPoint = result.hourly[selectedHour] ?? result.hourly[0];

  const maxChartRps = useMemo(() => {
    const vals = result.hourly.flatMap((r) => [
      r.offeredRps,
      r.availableCapacityRps,
      r.fixedPeakInstances *
        (ABES_RATE_CARD.iaas[config.iaasSize].capacityRps * 0.7),
    ]);
    return Math.max(...vals, 100);
  }, [result.hourly, config.iaasSize]);

  return (
    <div className="space-y-6">
      {/* Header + Engineering Assumption Notice */}
      <div className="cw-card rounded-2xl p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E7E4DE] pb-4">
          <div>
            <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#B97A58]">
              MODULE 01 / CAPACITY &amp; LOAD ENGINEERING
            </span>
            <h2 className="mt-1 font-serif text-3xl tracking-tight text-[#202332]">
              Blast Lab — Elastic Load Simulator
            </h2>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-[#747783]">
              Mathematical capacity simulation reusing CloudWise&apos;s 70% target
              utilisation &amp; 1-hour scale-up delay engine. Zero live network
              packets are sent to any host.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setUseWorkloadCurve((v) => !v)}
              className={`rounded-full border px-3.5 py-1.5 font-mono text-[11px] font-medium transition-colors ${
                useWorkloadCurve
                  ? "border-[#202332] bg-[#202332] text-[#F6F3ED]"
                  : "border-[#E7E4DE] bg-[#F6F3ED] text-[#202332] hover:border-[#A39BC8]"
              }`}
            >
              {useWorkloadCurve
                ? `Source: Active Workload (${baseWorkload.name})`
                : "Source: Synthetic Blast Preset"}
            </button>

            {onApplyCurveToAdvisor && (
              <button
                type="button"
                onClick={() =>
                  onApplyCurveToAdvisor(
                    result.syntheticHourlyRps,
                    `${BLAST_PRESETS[config.pattern].label}`
                  )
                }
                className="rounded-full bg-[#B97A58] px-4 py-1.5 font-mono text-[11px] font-semibold text-[#FBF9F5] transition-colors hover:bg-[#a66b4b]"
              >
                Send Curve to Advisor →
              </button>
            )}
          </div>
        </div>

        {/* Explicit Formula Assumption Banner */}
        <div className="mt-4 rounded-xl border border-[#202332] bg-[#202332] px-4 py-3 text-xs text-[#F6F3ED]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-[11px] text-[#A39BC8]">
              ASSUMPTION FORMULA (800 concurrent users ≠ 800 req/s):
            </span>
            <span className="font-mono text-[11px] text-[#91A697]">
              Peak Offered: {result.peakOfferedRps} req/s
            </span>
          </div>
          <p className="mt-1 font-mono text-xs text-[#F6F3ED]">
            {result.assumptionFormula}
          </p>
        </div>

        {/* Presets */}
        <div className="mt-5">
          <p className="mb-2 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#747783]">
            Blast Pattern Presets
          </p>
          <div className="flex flex-wrap gap-2">
            {(Object.keys(BLAST_PRESETS) as BlastTrafficPattern[]).map(
              (key) => {
                const preset = BLAST_PRESETS[key];
                const active = !useWorkloadCurve && config.pattern === key;
                return (
                  <button
                    key={key}
                    type="button"
                    title={preset.summary}
                    onClick={() => applyPreset(key)}
                    className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-all ${
                      active
                        ? "border-[#202332] bg-[#202332] text-[#F6F3ED]"
                        : "border-[#E7E4DE] bg-[#F6F3ED] text-[#202332] hover:border-[#A39BC8]"
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              }
            )}
          </div>
        </div>

        {/* Controls Grid */}
        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="rounded-xl border border-[#E7E4DE] bg-[#F6F3ED] p-3 text-xs">
            <span className="flex justify-between font-mono text-[10px] uppercase text-[#747783]">
              <span>Concurrent Users</span>
              <strong className="text-[#202332]">{config.concurrentUsers}</strong>
            </span>
            <input
              type="range"
              min={100}
              max={800}
              step={25}
              value={config.concurrentUsers}
              onChange={(e) => {
                setUseWorkloadCurve(false);
                setConfig((p) =>
                  normalizeBlastConfig({
                    ...p,
                    concurrentUsers: Number(e.target.value),
                  })
                );
              }}
              className="mt-2 w-full accent-[#202332]"
            />
          </label>

          <label className="rounded-xl border border-[#E7E4DE] bg-[#F6F3ED] p-3 text-xs">
            <span className="flex justify-between font-mono text-[10px] uppercase text-[#747783]">
              <span>Active User %</span>
              <strong className="text-[#202332]">
                {config.activeUserPercent}%
              </strong>
            </span>
            <input
              type="range"
              min={10}
              max={100}
              step={5}
              value={config.activeUserPercent}
              onChange={(e) => {
                setUseWorkloadCurve(false);
                setConfig((p) =>
                  normalizeBlastConfig({
                    ...p,
                    activeUserPercent: Number(e.target.value),
                  })
                );
              }}
              className="mt-2 w-full accent-[#202332]"
            />
          </label>

          <label className="rounded-xl border border-[#E7E4DE] bg-[#F6F3ED] p-3 text-xs">
            <span className="flex justify-between font-mono text-[10px] uppercase text-[#747783]">
              <span>Req / Active User / Min</span>
              <strong className="text-[#202332]">
                {config.requestsPerActiveUserPerMin}
              </strong>
            </span>
            <input
              type="range"
              min={5}
              max={60}
              step={1}
              value={config.requestsPerActiveUserPerMin}
              onChange={(e) => {
                setUseWorkloadCurve(false);
                setConfig((p) =>
                  normalizeBlastConfig({
                    ...p,
                    requestsPerActiveUserPerMin: Number(e.target.value),
                  })
                );
              }}
              className="mt-2 w-full accent-[#202332]"
            />
          </label>

          <label className="rounded-xl border border-[#E7E4DE] bg-[#F6F3ED] p-3 text-xs">
            <span className="flex justify-between font-mono text-[10px] uppercase text-[#747783]">
              <span>Spike Intensity (×)</span>
              <strong className="text-[#B97A58]">{config.spikeIntensity}×</strong>
            </span>
            <input
              type="range"
              min={1}
              max={5}
              step={0.2}
              value={config.spikeIntensity}
              onChange={(e) => {
                setUseWorkloadCurve(false);
                setConfig((p) =>
                  normalizeBlastConfig({
                    ...p,
                    spikeIntensity: Number(e.target.value),
                  })
                );
              }}
              className="mt-2 w-full accent-[#B97A58]"
            />
          </label>

          <label className="rounded-xl border border-[#E7E4DE] bg-[#F6F3ED] p-3 text-xs">
            <span className="flex justify-between font-mono text-[10px] uppercase text-[#747783]">
              <span>Spike Duration (Hrs)</span>
              <strong className="text-[#202332]">
                {config.spikeDurationHours}h
              </strong>
            </span>
            <input
              type="range"
              min={1}
              max={10}
              step={1}
              value={config.spikeDurationHours}
              onChange={(e) => {
                setUseWorkloadCurve(false);
                setConfig((p) =>
                  normalizeBlastConfig({
                    ...p,
                    spikeDurationHours: Number(e.target.value),
                  })
                );
              }}
              className="mt-2 w-full accent-[#202332]"
            />
          </label>

          <label className="rounded-xl border border-[#E7E4DE] bg-[#F6F3ED] p-3 text-xs">
            <span className="flex justify-between font-mono text-[10px] uppercase text-[#747783]">
              <span>Simulation Start Hour</span>
              <strong className="text-[#202332]">
                {String(config.simulationStartHour).padStart(2, "0")}:00
              </strong>
            </span>
            <input
              type="range"
              min={0}
              max={23}
              step={1}
              value={config.simulationStartHour}
              onChange={(e) => {
                setUseWorkloadCurve(false);
                setConfig((p) =>
                  normalizeBlastConfig({
                    ...p,
                    simulationStartHour: Number(e.target.value),
                  })
                );
              }}
              className="mt-2 w-full accent-[#202332]"
            />
          </label>

          <div className="rounded-xl border border-[#E7E4DE] bg-[#F6F3ED] p-3 text-xs sm:col-span-2">
            <span className="block font-mono text-[10px] uppercase text-[#747783]">
              Instance Tier (ABES Rate Card)
            </span>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {(["small", "medium", "large"] as IaasSizeKey[]).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() =>
                    setConfig((p) => normalizeBlastConfig({ ...p, iaasSize: sz }))
                  }
                  className={`rounded-lg border px-2 py-1.5 font-mono text-[11px] font-semibold transition-colors ${
                    config.iaasSize === sz
                      ? "border-[#202332] bg-[#202332] text-[#F6F3ED]"
                      : "border-[#E7E4DE] bg-[#FBF9F5] text-[#202332]"
                  }`}
                >
                  {ABES_RATE_CARD.iaas[sz].shortLabel} (₹
                  {ABES_RATE_CARD.iaas[sz].pricePerHour}/hr)
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Interactive Timeline + Chart + Hour Inspector */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="cw-card min-w-0 rounded-2xl p-4 sm:p-6 lg:col-span-8">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="flex items-center gap-2 font-serif text-2xl text-[#202332]">
                <Activity className="h-5 w-5 text-[#B97A58]" />
                24-Hour Capacity &amp; Deficit Simulation
              </h3>
              <p className="font-mono text-[11px] text-[#747783]">
                Click any bar/hour or press Play to step through 1-hour scale-up
                lag.
              </p>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPlaying((p) => !p)}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#202332] px-3.5 py-1.5 font-mono text-[11px] font-semibold text-[#F6F3ED] hover:bg-[#2d3247]"
              >
                {playing ? (
                  <>
                    <Pause className="h-3.5 w-3.5" /> Pause
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5" /> Run
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedHour(0);
                  setPlaying(true);
                }}
                aria-label="Replay simulation"
                className="inline-flex items-center gap-1 rounded-full border border-[#E7E4DE] bg-[#F6F3ED] px-3 py-1.5 font-mono text-[11px] font-medium text-[#202332] hover:border-[#202332]"
              >
                <RotateCcw className="h-3 w-3" /> Replay
              </button>
              <button
                type="button"
                onClick={() => {
                  setPlaying(false);
                  setSelectedHour(0);
                }}
                aria-label="Reset timeline to hour 0"
                className="inline-flex items-center gap-1 rounded-full border border-[#E7E4DE] bg-[#F6F3ED] px-3 py-1.5 font-mono text-[11px] font-medium text-[#202332] hover:border-[#202332]"
              >
                <SkipBack className="h-3 w-3" /> Reset
              </button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-[#E7E4DE] bg-[#F6F3ED]/80 p-3">
            <div className="mb-2 flex flex-wrap gap-4 font-mono text-[10.5px] text-[#747783]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-[#202332]" />
                Offered RPS
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-0.5 w-4 bg-[#91A697]" />
                Active 70% Capacity
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-[#B97A58]/40" />
                Simulated Capacity-Related SLA Breach
              </span>
            </div>

            {(() => {
              const w = 680;
              const h = 215;
              const padL = 44;
              const padR = 12;
              const padT = 14;
              const padB = 26;
              const plotW = w - padL - padR;
              const plotH = h - padT - padB;
              const colW = plotW / 24;
              const toX = (hr: number) => padL + hr * colW + colW / 2;
              const toY = (rps: number) =>
                padT + plotH - (rps / maxChartRps) * plotH;

              const capPts = result.hourly
                .map((r) => `${toX(r.hour)},${toY(r.availableCapacityRps)}`)
                .join(" ");

              return (
                <svg
                  viewBox={`0 0 ${w} ${h}`}
                  className="h-auto w-full min-w-[520px]"
                  role="img"
                  aria-label="Blast Lab 24-hour demand versus active capacity chart"
                >
                  {[0, 0.5, 1].map((frac) => {
                    const v = Math.round(maxChartRps * frac);
                    return (
                      <g key={frac}>
                        <line
                          x1={padL}
                          y1={toY(v)}
                          x2={w - padR}
                          y2={toY(v)}
                          stroke="#E7E4DE"
                        />
                        <text
                          x={padL - 6}
                          y={toY(v) + 3}
                          textAnchor="end"
                          fontSize="9.5"
                          fontFamily="monospace"
                          fill="#747783"
                        >
                          {v}
                        </text>
                      </g>
                    );
                  })}

                  {result.hourly.map((row) => {
                    const isSel = row.hour === selectedHour;
                    const barH = (row.offeredRps / maxChartRps) * plotH;
                    return (
                      <g
                        key={row.hour}
                        className="cursor-pointer"
                        onClick={() => {
                          setPlaying(false);
                          setSelectedHour(row.hour);
                        }}
                      >
                        <rect
                          x={padL + row.hour * colW}
                          y={padT}
                          width={colW}
                          height={plotH}
                          fill={
                            isSel
                              ? "#A39BC8"
                              : row.slaBreach
                                ? "#B97A58"
                                : "transparent"
                          }
                          opacity={isSel ? 0.24 : row.slaBreach ? 0.16 : 0}
                        />
                        <rect
                          x={padL + row.hour * colW + 4}
                          y={toY(row.offeredRps)}
                          width={Math.max(4, colW - 8)}
                          height={Math.max(1, barH)}
                          rx={2}
                          fill={row.slaBreach ? "#B97A58" : "#202332"}
                          opacity={isSel ? 1 : 0.82}
                        />
                        <text
                          x={toX(row.hour)}
                          y={h - 8}
                          textAnchor="middle"
                          fontSize="9"
                          fontFamily="monospace"
                          fontWeight={isSel || row.slaBreach ? "700" : "400"}
                          fill={isSel ? "#202332" : row.slaBreach ? "#B97A58" : "#747783"}
                        >
                          {String(row.hour).padStart(2, "0")}
                        </text>
                      </g>
                    );
                  })}

                  <polyline
                    fill="none"
                    stroke="#3D5A45"
                    strokeWidth={2.25}
                    points={capPts}
                  />
                </svg>
              );
            })()}
          </div>

          {/* Clickable 24-Hour Strip */}
          <div className="mt-3 grid grid-cols-4 gap-1.5 sm:grid-cols-8 md:grid-cols-12">
            {result.hourly.map((row) => (
              <button
                key={row.hour}
                type="button"
                onClick={() => {
                  setPlaying(false);
                  setSelectedHour(row.hour);
                }}
                className={`rounded-md border px-1.5 py-1 font-mono text-[10px] tabular-nums transition-colors ${
                  row.hour === selectedHour
                    ? "border-[#202332] bg-[#202332] text-[#F6F3ED]"
                    : row.slaBreach
                      ? "border-[#B97A58]/70 bg-[#B97A58]/15 text-[#202332]"
                      : "border-[#E7E4DE] bg-[#FBF9F5] text-[#747783] hover:text-[#202332]"
                }`}
              >
                {String(row.hour).padStart(2, "0")}h · {row.activeInstances}/
                {row.requiredInstances}
              </button>
            ))}
          </div>
        </div>

        {/* Selected Hour Inspection Panel + Bottleneck Explanation */}
        <div className="min-w-0 space-y-4 lg:col-span-4">
          <div className="cw-card min-w-0 rounded-2xl p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E7E4DE] pb-3">
              <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#747783]">
                HOUR INSPECTOR · {String(activeHourPoint.hour).padStart(2, "0")}
                :00
              </span>
              {activeHourPoint.slaBreach ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#B97A58]/18 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#8E5132]">
                  <AlertTriangle className="h-3 w-3" /> SIMULATED CAPACITY-RELATED SLA BREACH
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#91A697]/22 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#2F4A36]">
                  <CheckCircle2 className="h-3 w-3" /> HEALTHY
                </span>
              )}
            </div>

            <dl className="mt-3 space-y-2 font-mono text-xs tabular-nums">
              <div className="flex justify-between">
                <dt className="text-[#747783]">Offered Load</dt>
                <dd className="font-semibold text-[#202332]">
                  {activeHourPoint.offeredRps} req/s
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#747783]">Required Instances</dt>
                <dd className="font-semibold text-[#202332]">
                  {activeHourPoint.requiredInstances}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#747783]">Active Instances</dt>
                <dd className="font-semibold text-[#3D5A45]">
                  {activeHourPoint.activeInstances}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#747783]">Pending (Booting +1h)</dt>
                <dd className="font-semibold text-[#B97A58]">
                  {activeHourPoint.pendingInstances}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#747783]">Available 70% Cap</dt>
                <dd className="font-semibold text-[#202332]">
                  {activeHourPoint.availableCapacityRps} req/s
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#747783]">Headroom / Shortfall</dt>
                <dd
                  className={`font-semibold ${
                    activeHourPoint.capacityDeficitRps > 0
                      ? "text-[#B97A58]"
                      : "text-[#3D5A45]"
                  }`}
                >
                  {activeHourPoint.capacityDeficitRps > 0
                    ? `-${activeHourPoint.capacityDeficitRps} req/s (${activeHourPoint.capacityDeficitPercent}%)`
                    : `+${activeHourPoint.headroomRps} req/s`}
                </dd>
              </div>
            </dl>

            <div className="mt-3 rounded-lg bg-[#202332] p-2.5 font-mono text-[10.5px] leading-relaxed text-[#F6F3ED]">
              {activeHourPoint.formulaNote}
            </div>
          </div>

          <div className="rounded-2xl border border-[#B97A58]/50 bg-[#B97A58]/10 p-5">
            <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#8E5132]">
              What Fails First (Simulated Capacity-Related SLA Breach)
            </p>
            <p className="mt-2 text-xs leading-relaxed text-[#202332]">
              {result.firstFailureExplanation}
            </p>
            <p className="mt-2.5 border-t border-[#B97A58]/25 pt-2 text-[10.5px] leading-relaxed text-[#747783]">
              {SLA_BREACH_DISCLAIMER}
            </p>
            <p className="mt-1.5 border-t border-[#B97A58]/20 pt-1.5 text-[10px] leading-relaxed text-[#747783]">
              <strong className="text-[#202332]">Assumptions:</strong>{" "}
              {SCALE_MODEL_ASSUMPTIONS[0].label} — {SCALE_MODEL_ASSUMPTIONS[0].detail}{" "}
              {SCALE_MODEL_ASSUMPTIONS[1].label} — {SCALE_MODEL_ASSUMPTIONS[1].detail}
            </p>
          </div>
        </div>
      </div>

      {/* 4-Strategy Comparison Table */}
      <div className="cw-card min-w-0 overflow-hidden rounded-2xl">
        <div className="border-b border-[#E7E4DE] px-6 py-4">
          <h3 className="font-serif text-2xl text-[#202332]">
            Provisioning Strategy Comparison
          </h3>
          <p className="text-xs text-[#747783]">
            Same traffic curve evaluated across Fixed Peak, Automatic
            Elasticity, +1 Standby Buffer, and Mixed Reserved+Burst.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#EFECE4]/70 font-mono text-[10.5px] uppercase tracking-wider text-[#747783]">
              <tr>
                <th className="px-5 py-3">Strategy</th>
                <th className="px-5 py-3 text-right">Monthly Cost</th>
                <th className="px-5 py-3 text-right">Peak 70% Cap</th>
                <th className="px-5 py-3 text-right">Over-Prov / Overhead</th>
                <th className="px-5 py-3 text-right">Sim. SLA Breach Hrs</th>
                <th className="px-5 py-3">Engineering Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E7E4DE]/70">
              {result.strategies.map((st) => (
                <tr key={st.id} className="hover:bg-[#F6F3ED]/70">
                  <td className="px-5 py-3 font-semibold text-[#202332]">
                    {st.label}
                  </td>
                  <td className="px-5 py-3 text-right font-mono text-xs font-semibold tabular-nums text-[#202332]">
                    {formatInr(st.monthlyCostInr)}/mo
                  </td>
                  <td className="px-5 py-3 text-right font-mono text-xs tabular-nums text-[#747783]">
                    {st.peakCapacityRps} req/s
                  </td>
                  <td className="px-5 py-3 text-right font-mono text-xs tabular-nums text-[#747783]">
                    {st.wastePercent}%
                  </td>
                  <td className="px-5 py-3 text-right font-mono text-xs font-semibold tabular-nums">
                    <span
                      className={
                        st.slaBreachHours > 0
                          ? "text-[#B97A58]"
                          : "text-[#3D5A45]"
                      }
                    >
                      {st.slaBreachHours} hr(s)
                    </span>
                  </td>
                  <td className="px-5 py-3 text-xs text-[#747783]">
                    {st.notes}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
