"use client";

import React, { useMemo, useState } from "react";
import { ArrowUpRight, BarChart3, Info } from "lucide-react";
import {
  CAMPUS_PULSE_DISCLOSURE,
  CAMPUS_PULSE_PROFILES,
  computeCampusPulseMetrics,
  getCampusProfileWorkload,
} from "@/lib/campus-pulse";
import type { WorkloadInput } from "@/lib/types";

interface CampusPulsePanelProps {
  onSelectWorkload: (workload: WorkloadInput, target: "advisor" | "blast" | "verdict") => void;
}

export function CampusPulsePanel({ onSelectWorkload }: CampusPulsePanelProps) {
  const [selectedKey, setSelectedKey] = useState(CAMPUS_PULSE_PROFILES[0].key);

  const selectedProfile = useMemo(
    () =>
      CAMPUS_PULSE_PROFILES.find((p) => p.key === selectedKey) ??
      CAMPUS_PULSE_PROFILES[0],
    [selectedKey]
  );

  const metrics = useMemo(
    () => computeCampusPulseMetrics(selectedProfile),
    [selectedProfile]
  );

  const peakMax = Math.max(...selectedProfile.hourlyRps, 1);

  return (
    <div className="space-y-6">
      <div className="cw-card rounded-2xl p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E7E4DE] pb-4">
          <div>
            <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#B97A58]">
              MODULE 02 / WORKLOAD INTELLIGENCE LIBRARY
            </span>
            <h2 className="mt-1 font-serif text-3xl tracking-tight text-[#202332]">
              Campus Pulse — Synthetic Workload Profiles
            </h2>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-[#747783]">
              Explore 7 canonical campus &amp; startup traffic signatures, inspect
              peak-to-average variability, and route any profile into Advisor,
              Blast Lab, or the Engineering Verdict.
            </p>
          </div>
          <div className="inline-flex items-center gap-2 rounded-full border border-[#B97A58]/50 bg-[#B97A58]/10 px-3.5 py-1.5 font-mono text-[10.5px] font-medium text-[#8E5132]">
            <Info className="h-3.5 w-3.5 shrink-0" />
            <span>{CAMPUS_PULSE_DISCLOSURE}</span>
          </div>
        </div>

        {/* 7 Profile Selector Cards */}
        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {CAMPUS_PULSE_PROFILES.map((profile) => {
            const pPeak = Math.max(...profile.hourlyRps, 0);
            const active = profile.key === selectedKey;
            return (
              <button
                key={profile.key}
                type="button"
                onClick={() => setSelectedKey(profile.key)}
                className={`rounded-xl border p-4 text-left transition-all ${
                  active
                    ? "border-[#202332] bg-[#202332] text-[#F6F3ED]"
                    : "border-[#E7E4DE] bg-[#F6F3ED] text-[#202332] hover:border-[#A39BC8] hover:bg-white"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`font-mono text-[9.5px] uppercase tracking-wider ${
                      active ? "text-[#A39BC8]" : "text-[#747783]"
                    }`}
                  >
                    {profile.category}
                  </span>
                  <span className="font-mono text-[10px] font-semibold text-[#B97A58]">
                    {pPeak} req/s
                  </span>
                </div>
                <p className="mt-1.5 font-serif text-xl leading-tight">
                  {profile.name}
                </p>
                <p
                  className={`mt-1 text-[11px] leading-snug ${
                    active ? "text-[#F6F3ED]/75" : "text-[#747783]"
                  }`}
                >
                  {profile.description}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected Profile Telemetry & Actions */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="cw-card rounded-2xl p-6 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E7E4DE] pb-3">
            <div>
              <span className="font-mono text-[10px] uppercase tracking-wider text-[#747783]">
                24-HOUR SYNTHETIC CURVE
              </span>
              <h3 className="font-serif text-2xl text-[#202332]">
                {selectedProfile.name}
              </h3>
            </div>
            <BarChart3 className="h-5 w-5 text-[#A39BC8]" />
          </div>

          <p className="mt-3 text-xs leading-relaxed text-[#747783]">
            {selectedProfile.characteristics}
          </p>

          {/* 24-hour Bar Strip */}
          <div className="mt-4 flex h-40 items-end gap-1 rounded-xl border border-[#E7E4DE] bg-[#F6F3ED] p-3">
            {selectedProfile.hourlyRps.map((rps, hr) => {
              const pct = Math.max(2, (rps / peakMax) * 100);
              const isPeak = metrics.peakHours.includes(hr);
              return (
                <div
                  key={hr}
                  title={`${String(hr).padStart(2, "0")}:00 — ${rps} req/s`}
                  className="flex h-full flex-1 flex-col items-center justify-end"
                >
                  <div
                    style={{ height: `${pct}%` }}
                    className={`w-full rounded-t-xs ${
                      isPeak ? "bg-[#B97A58]" : "bg-[#202332]"
                    }`}
                  />
                </div>
              );
            })}
          </div>
          <div className="mt-1.5 flex text-center font-mono text-[9.5px] text-[#747783]">
            {selectedProfile.hourlyRps.map((_, hr) => (
              <span key={hr} className="flex-1">
                {String(hr).padStart(2, "0")}
              </span>
            ))}
          </div>
        </div>

        <div className="cw-card flex flex-col justify-between rounded-2xl p-6 lg:col-span-5">
          <div>
            <span className="font-mono text-[10px] uppercase tracking-wider text-[#747783]">
              WORKLOAD DIAGNOSTICS
            </span>
            <h3 className="mt-1 font-serif text-2xl text-[#202332]">
              Statistical Signature
            </h3>

            <dl className="mt-4 grid grid-cols-2 gap-3 font-mono text-xs tabular-nums">
              <div className="rounded-xl border border-[#E7E4DE] bg-[#F6F3ED] p-3">
                <dt className="text-[10px] uppercase text-[#747783]">Avg RPS</dt>
                <dd className="mt-1 text-base font-semibold text-[#202332]">
                  {metrics.avgRps} req/s
                </dd>
              </div>
              <div className="rounded-xl border border-[#E7E4DE] bg-[#F6F3ED] p-3">
                <dt className="text-[10px] uppercase text-[#747783]">
                  Peak RPS
                </dt>
                <dd className="mt-1 text-base font-semibold text-[#B97A58]">
                  {metrics.peakRps} req/s
                </dd>
              </div>
              <div className="rounded-xl border border-[#E7E4DE] bg-[#F6F3ED] p-3">
                <dt className="text-[10px] uppercase text-[#747783]">
                  Peak-to-Avg Ratio
                </dt>
                <dd className="mt-1 text-base font-semibold text-[#202332]">
                  {metrics.peakToAvgRatio}×
                </dd>
              </div>
              <div className="rounded-xl border border-[#E7E4DE] bg-[#F6F3ED] p-3">
                <dt className="text-[10px] uppercase text-[#747783]">
                  Variability (σ)
                </dt>
                <dd className="mt-1 text-base font-semibold text-[#202332]">
                  {metrics.variabilityStdDev} req/s
                </dd>
              </div>
              <div className="rounded-xl border border-[#E7E4DE] bg-[#F6F3ED] p-3 col-span-2">
                <dt className="text-[10px] uppercase text-[#747783]">
                  Est. Monthly Requests (30 days)
                </dt>
                <dd className="mt-1 text-base font-semibold text-[#3D5A45]">
                  {metrics.estimatedMonthlyRequests.toLocaleString("en-IN")} reqs
                </dd>
              </div>
              <div className="rounded-xl border border-[#E7E4DE] bg-[#F6F3ED] p-3">
                <dt className="text-[10px] uppercase text-[#747783]">Storage</dt>
                <dd className="mt-1 font-semibold text-[#202332]">
                  {metrics.storageGb} GB
                </dd>
              </div>
              <div className="rounded-xl border border-[#E7E4DE] bg-[#F6F3ED] p-3">
                <dt className="text-[10px] uppercase text-[#747783]">Egress</dt>
                <dd className="mt-1 font-semibold text-[#202332]">
                  {metrics.dataOutGb} GB
                </dd>
              </div>
            </dl>
          </div>

          <div className="mt-5 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() =>
                onSelectWorkload(
                  getCampusProfileWorkload(selectedProfile.key),
                  "advisor"
                )
              }
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-[#202332] px-4 py-2 text-xs font-semibold text-[#F6F3ED] hover:bg-[#2d3247]"
            >
              Load in Advisor <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() =>
                onSelectWorkload(
                  getCampusProfileWorkload(selectedProfile.key),
                  "blast"
                )
              }
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-[#B97A58] px-4 py-2 text-xs font-semibold text-[#FBF9F5] hover:bg-[#a66b4b]"
            >
              Simulate in Blast Lab
            </button>
            <button
              type="button"
              onClick={() =>
                onSelectWorkload(
                  getCampusProfileWorkload(selectedProfile.key),
                  "verdict"
                )
              }
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-full border border-[#E7E4DE] bg-[#F6F3ED] px-4 py-2 text-xs font-semibold text-[#202332] hover:border-[#202332]"
            >
              Generate Engineering Verdict →
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
