"use client";

import React, { useMemo, useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { runSensitivityAnalysis } from "@/lib/finops-intelligence";
import type { SensitivityVariable } from "@/lib/intelligence-types";
import type { WorkloadInput } from "@/lib/types";

interface WhatIfExplorerPanelProps {
  baseWorkload: Required<WorkloadInput>;
}

const VARIABLES: Array<{ id: SensitivityVariable; label: string }> = [
  { id: "traffic-scale", label: "Traffic Scale (RPS)" },
  { id: "peak-intensity", label: "Peak Spike Intensity" },
  { id: "dataOutGb", label: "Data Transfer Out (GB)" },
  { id: "storageGb", label: "Storage Footprint (GB)" },
  { id: "users", label: "User Count" },
  { id: "iaasSize", label: "VM Tier (Small/Med/Large)" },
];

function formatInr(amount: number): string {
  const abs = Math.abs(amount);
  const formatted = abs.toLocaleString("en-IN", {
    maximumFractionDigits: 2,
  });
  return amount < 0 ? `-₹${formatted}` : `₹${formatted}`;
}

export function WhatIfExplorerPanel({
  baseWorkload,
}: WhatIfExplorerPanelProps) {
  const [variable, setVariable] =
    useState<SensitivityVariable>("traffic-scale");

  const analysis = useMemo(
    () => runSensitivityAnalysis(baseWorkload, variable),
    [baseWorkload, variable]
  );

  const maxCost = Math.max(
    ...analysis.points.map((p) => p.totalMonthlyCostInr),
    analysis.baselineCostInr,
    1
  );

  return (
    <div className="space-y-6">
      <div className="cw-card rounded-2xl p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E7E4DE] pb-4">
          <div>
            <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#B97A58]">
              WHAT-IF EXPLORER / ONE-VARIABLE SENSITIVITY
            </span>
            <h2 className="mt-1 flex items-center gap-2 font-serif text-3xl tracking-tight text-[#202332]">
              <SlidersHorizontal className="h-5 w-5 text-[#A39BC8]" />
              Cost Sensitivity Analysis
            </h2>
            <p className="mt-1 text-xs text-[#747783]">
              Varies one workload dimension at a time against your current
              baseline (
              <strong className="font-mono text-[#202332]">
                {baseWorkload.name} · {formatInr(analysis.baselineCostInr)}/mo
              </strong>
              ) without altering the ABES Cloud rate card.
            </p>
          </div>
        </div>

        {/* Variable Selector */}
        <div className="mt-4 flex flex-wrap gap-2">
          {VARIABLES.map((v) => (
            <button
              key={v.id}
              type="button"
              onClick={() => setVariable(v.id)}
              className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                variable === v.id
                  ? "border-[#202332] bg-[#202332] text-[#F6F3ED]"
                  : "border-[#E7E4DE] bg-[#F6F3ED] text-[#202332] hover:border-[#A39BC8]"
              }`}
            >
              {v.label}
            </button>
          ))}
        </div>

        {/* Sensitivity Bar Visualization + Table */}
        <div className="mt-6 grid gap-6 lg:grid-cols-12">
          <div className="rounded-xl border border-[#E7E4DE] bg-[#F6F3ED] p-4 lg:col-span-7">
            <p className="mb-3 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#747783]">
              Monthly Spend Curve ({VARIABLES.find((x) => x.id === variable)?.label})
            </p>
            <div className="space-y-3">
              {analysis.points.map((pt) => {
                const isBase = pt.deltaInr === 0 && pt.label.startsWith("1");
                const widthPct = Math.max(
                  4,
                  (pt.totalMonthlyCostInr / maxCost) * 100
                );
                return (
                  <div key={pt.label} className="space-y-1 text-xs">
                    <div className="flex items-center justify-between font-mono text-[11px]">
                      <span className="font-semibold text-[#202332]">
                        {pt.label}{" "}
                        <span className="text-[#747783]">
                          ({pt.factorOrValue})
                        </span>
                        {isBase && (
                          <span className="ml-2 rounded bg-[#91A697]/30 px-1.5 py-0.5 text-[9px] text-[#2F4A36]">
                            BASELINE
                          </span>
                        )}
                      </span>
                      <span className="tabular-nums text-[#202332]">
                        <strong>{formatInr(pt.totalMonthlyCostInr)}</strong>{" "}
                        <span
                          className={
                            pt.deltaInr > 0
                              ? "text-[#B97A58]"
                              : pt.deltaInr < 0
                                ? "text-[#3D5A45]"
                                : "text-[#747783]"
                          }
                        >
                          ({pt.deltaInr > 0 ? "+" : ""}
                          {formatInr(pt.deltaInr)} / {pt.deltaPercent > 0 ? "+" : ""}
                          {pt.deltaPercent}%)
                        </span>
                      </span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#E7E4DE]">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          isBase
                            ? "bg-[#91A697]"
                            : pt.deltaInr > 0
                              ? "bg-[#B97A58]"
                              : "bg-[#202332]"
                        }`}
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rounded-xl border border-[#E7E4DE] bg-[#FBF9F5] p-5 lg:col-span-5">
            <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#747783]">
              Most Influential Cost Drivers (0.5× → 2× Swing)
            </p>
            <div className="mt-3 space-y-3">
              {analysis.mostInfluentialDrivers.map((d, idx) => (
                <div
                  key={d.variable}
                  className="rounded-xl border border-[#E7E4DE] bg-[#F6F3ED] p-3 text-xs"
                >
                  <div className="flex items-center justify-between font-mono">
                    <span className="font-semibold text-[#202332]">
                      #{idx + 1} {d.variable}
                    </span>
                    <span className="font-bold text-[#B97A58]">
                      ±{formatInr(d.costSwingInr)}/mo
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-[#747783]">{d.summary}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
