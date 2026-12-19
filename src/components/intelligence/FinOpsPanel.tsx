"use client";

import React, { useMemo } from "react";
import { Coins, PieChart, TrendingUp } from "lucide-react";
import { runEstimate } from "@/lib/cloudwise-engine";
import { buildFinOpsIntelligence } from "@/lib/finops-intelligence";
import type { WorkloadInput } from "@/lib/types";

interface FinOpsPanelProps {
  baseWorkload: Required<WorkloadInput>;
}

function formatInr(amount: number): string {
  return `₹${new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: 2,
  }).format(amount)}`;
}

export function FinOpsPanel({ baseWorkload }: FinOpsPanelProps) {
  const estimate = useMemo(() => runEstimate(baseWorkload), [baseWorkload]);
  const finOps = useMemo(() => buildFinOpsIntelligence(estimate), [estimate]);

  const { unitEconomics, costDrivers, avoidableSpendNotes, peakCostHours, efficiencyIndicators, breakEvenDistinction } =
    finOps;

  return (
    <div className="space-y-6">
      {/* Unit Economics Overview */}
      <div className="cw-card rounded-2xl p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E7E4DE] pb-4">
          <div>
            <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#B97A58]">
              MODULE 04 / FINOPS INTELLIGENCE
            </span>
            <h2 className="mt-1 flex items-center gap-2 font-serif text-3xl tracking-tight text-[#202332]">
              <Coins className="h-5 w-5 text-[#B97A58]" />
              Unit Economics, Attribution &amp; Efficiency
            </h2>
            <p className="mt-1 text-xs text-[#747783]">
              Derived strictly from CloudWise&apos;s ABES Cloud cost calculator
              — zero competing estimates.
            </p>
          </div>
          <span className="rounded-full border border-[#E7E4DE] bg-[#F6F3ED] px-3.5 py-1.5 font-mono text-[11px] font-semibold text-[#202332]">
            Plan: {unitEconomics.selectedPlanLabel}
          </span>
        </div>

        {/* Unit Economics Strip */}
        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-[#202332] bg-[#202332] p-4 text-[#F6F3ED]">
            <p className="font-mono text-[10px] uppercase tracking-wider text-[#A39BC8]">
              Total Monthly Cost
            </p>
            <p className="mt-1 font-serif text-3xl tabular-nums">
              {formatInr(unitEconomics.totalMonthlyCostInr)}
            </p>
            <p className="mt-1 font-mono text-[10px] text-[#91A697]">
              {unitEconomics.estimatedMonthlyRequests.toLocaleString("en-IN")}{" "}
              est. req/mo
            </p>
          </div>

          <div className="rounded-xl border border-[#E7E4DE] bg-[#F6F3ED] p-4">
            <p className="font-mono text-[10px] uppercase tracking-wider text-[#747783]">
              Cost per 1,000 Requests
            </p>
            <p className="mt-1 font-serif text-3xl text-[#202332] tabular-nums">
              {formatInr(unitEconomics.costPer1000RequestsInr)}
            </p>
            <p className="mt-1 font-mono text-[10px] text-[#747783]">
              Total Monthly / (Mo Reqs ÷ 1,000)
            </p>
          </div>

          <div className="rounded-xl border border-[#E7E4DE] bg-[#F6F3ED] p-4">
            <p className="font-mono text-[10px] uppercase tracking-wider text-[#747783]">
              Idle Capacity / Fixed-Peak Waste
            </p>
            <p className="mt-1 font-serif text-3xl text-[#B97A58] tabular-nums">
              {formatInr(unitEconomics.idleCapacityCostInr)}
            </p>
            <p className="mt-1 font-mono text-[10px] text-[#747783]">
              Elasticity saves {formatInr(unitEconomics.elasticitySavingsInr)}
              /mo
            </p>
          </div>

          <div className="rounded-xl border border-[#E7E4DE] bg-[#F6F3ED] p-4">
            <p className="font-mono text-[10px] uppercase tracking-wider text-[#747783]">
              Mixed Plan Opportunity
            </p>
            <p className="mt-1 font-serif text-3xl text-[#3D5A45] tabular-nums">
              {formatInr(unitEconomics.mixedPlanSavingsInr)}
            </p>
            <p className="mt-1 font-mono text-[10px] text-[#747783]">
              Reserved {formatInr(unitEconomics.reservedCapacityCostInr)} + Burst{" "}
              {formatInr(unitEconomics.onDemandBurstCostInr)}
            </p>
          </div>
        </div>

        <ul className="mt-4 space-y-1 text-[11px] text-[#747783]">
          {unitEconomics.assumptions.map((a, idx) => (
            <li key={idx}>• {a}</li>
          ))}
        </ul>
      </div>

      {/* Cost Attribution + Top Compute Hours */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="cw-card rounded-2xl p-6 lg:col-span-7">
          <h3 className="flex items-center gap-2 font-serif text-2xl text-[#202332]">
            <PieChart className="h-5 w-5 text-[#A39BC8]" />
            Ranked Cost Drivers &amp; Avoidable Spend
          </h3>
          <div className="mt-4 space-y-3">
            {costDrivers.map((d, idx) => (
              <div
                key={d.driver}
                className="rounded-xl border border-[#E7E4DE] bg-[#F6F3ED] p-3.5 text-xs"
              >
                <div className="flex items-center justify-between font-mono">
                  <span className="font-semibold text-[#202332]">
                    #{idx + 1} {d.driver}
                  </span>
                  <span className="font-bold text-[#202332] tabular-nums">
                    {formatInr(d.monthlyCostInr)} ({d.sharePercent}%)
                  </span>
                </div>
                <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#E7E4DE]">
                  <div
                    className="h-full rounded-full bg-[#202332]"
                    style={{ width: `${Math.min(100, d.sharePercent)}%` }}
                  />
                </div>
                <p className="mt-1.5 text-[11px] text-[#747783]">
                  {d.explanation}
                </p>
              </div>
            ))}
          </div>

          <div className="mt-4 rounded-xl border border-[#B97A58]/40 bg-[#B97A58]/10 p-4 text-xs">
            <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#8E5132]">
              Avoidable Spend Diagnostics
            </p>
            <ul className="mt-2 space-y-1 text-[#202332]">
              {avoidableSpendNotes.map((n, i) => (
                <li key={i}>• {n}</li>
              ))}
            </ul>
          </div>
        </div>

        <div className="cw-card rounded-2xl p-6 lg:col-span-5">
          <h3 className="flex items-center gap-2 font-serif text-2xl text-[#202332]">
            <TrendingUp className="h-5 w-5 text-[#B97A58]" />
            Highest Compute Hours
          </h3>
          <p className="mt-1 text-xs text-[#747783]">
            Hourly spend ranking on your selected IaaS tier (
            {baseWorkload.iaasSize}).
          </p>
          <div className="mt-4 space-y-2">
            {peakCostHours.map((h) => (
              <div
                key={h.hour}
                className="flex items-center justify-between rounded-xl border border-[#E7E4DE] bg-[#F6F3ED] px-3.5 py-2.5 font-mono text-xs tabular-nums"
              >
                <span className="font-semibold text-[#202332]">
                  {String(h.hour).padStart(2, "0")}:00
                </span>
                <span className="text-[#747783]">{h.rps} req/s</span>
                <span className="font-semibold text-[#B97A58]">
                  {formatInr(h.hourlyComputeInr)}/hr
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Transparent Efficiency Indicators */}
      <div className="cw-card rounded-2xl p-6">
        <h3 className="font-serif text-2xl text-[#202332]">
          Transparent Efficiency Indicators (Formula-Backed)
        </h3>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {efficiencyIndicators.map((ind) => (
            <div
              key={ind.id}
              className="rounded-xl border border-[#E7E4DE] bg-[#F6F3ED] p-4 text-xs"
            >
              <div className="flex items-baseline justify-between">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#747783]">
                  {ind.label}
                </span>
                <span className="font-serif text-3xl text-[#202332] tabular-nums">
                  {ind.valuePercent}%
                </span>
              </div>
              <div className="mt-2 rounded bg-[#202332] px-2.5 py-1.5 font-mono text-[10px] text-[#A39BC8]">
                {ind.formula}
              </div>
              <p className="mt-2 text-[11px] leading-relaxed text-[#747783]">
                {ind.definition}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Break-Even Cash Flow vs 36-Month Amortization Clarity */}
      <div className="cw-card rounded-2xl p-6">
        <h3 className="font-serif text-2xl text-[#202332]">
          Break-Even Accuracy: Cash Flow vs. 36-Month Amortisation
        </h3>
        <p className="mt-1 text-xs text-[#747783]">
          Monthly cost tables use 36-month straight-line accounting amortisation;
          48-month break-even compares true cumulative cash outlay from Month 1.
        </p>

        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4 font-mono text-xs tabular-nums">
          <div className="rounded-xl border border-[#E7E4DE] bg-[#F6F3ED] p-4">
            <p className="text-[10px] uppercase text-[#747783]">
              Day-0 Cash CapEx Outlay
            </p>
            <p className="mt-1 text-base font-bold text-[#202332]">
              {formatInr(breakEvenDistinction.initialCapexOutlayInr)}
            </p>
            <p className="mt-1 text-[10px] text-[#747783]">
              + {formatInr(breakEvenDistinction.monthlyUpkeepOpExInr)}/mo upkeep
            </p>
          </div>
          <div className="rounded-xl border border-[#E7E4DE] bg-[#F6F3ED] p-4">
            <p className="text-[10px] uppercase text-[#747783]">
              36-Mo Amortised Equivalent
            </p>
            <p className="mt-1 text-base font-bold text-[#202332]">
              {formatInr(breakEvenDistinction.amortizedMonthlyEquivalentInr)}/mo
            </p>
            <p className="mt-1 text-[10px] text-[#747783]">
              Accounting basis (table)
            </p>
          </div>
          <div className="rounded-xl border border-[#E7E4DE] bg-[#F6F3ED] p-4">
            <p className="text-[10px] uppercase text-[#747783]">
              Month 12 Cash Cumulative
            </p>
            <p className="mt-1 text-sm font-bold text-[#3D5A45]">
              Cloud: {formatInr(breakEvenDistinction.cashFlowMonth12CloudInr)}
            </p>
            <p className="text-[11px] text-[#B97A58]">
              On-Prem: {formatInr(breakEvenDistinction.cashFlowMonth12OnPremInr)}
            </p>
          </div>
          <div className="rounded-xl border border-[#E7E4DE] bg-[#F6F3ED] p-4">
            <p className="text-[10px] uppercase text-[#747783]">
              Month 36 Cash Cumulative
            </p>
            <p className="mt-1 text-sm font-bold text-[#3D5A45]">
              Cloud: {formatInr(breakEvenDistinction.cashFlowMonth36CloudInr)}
            </p>
            <p className="text-[11px] text-[#B97A58]">
              On-Prem: {formatInr(breakEvenDistinction.cashFlowMonth36OnPremInr)}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
