"use client";

import React, { useMemo, useState } from "react";
import { CheckCircle2, GitBranch, RefreshCw, XCircle } from "lucide-react";
import { runEstimate } from "@/lib/cloudwise-engine";
import {
  buildDecisionDna,
  COUNTERFACTUAL_PRESETS,
  runCounterfactualAnalysis,
} from "@/lib/decision-dna";
import type { WorkloadInput } from "@/lib/types";

interface DecisionDnaPanelProps {
  baseWorkload: Required<WorkloadInput>;
}

function formatInr(amount: number): string {
  return `₹${new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: 2,
  }).format(amount)}`;
}

export function DecisionDnaPanel({ baseWorkload }: DecisionDnaPanelProps) {
  const baseEstimate = useMemo(() => runEstimate(baseWorkload), [baseWorkload]);
  const dna = useMemo(() => buildDecisionDna(baseEstimate), [baseEstimate]);

  const [selectedPresetId, setSelectedPresetId] = useState<string>(
    COUNTERFACTUAL_PRESETS[0].id
  );
  const [customPatch, setCustomPatch] = useState<Partial<WorkloadInput> | null>(
    null
  );

  const activePatch = useMemo(() => {
    if (customPatch) return customPatch;
    const preset =
      COUNTERFACTUAL_PRESETS.find((p) => p.id === selectedPresetId) ??
      COUNTERFACTUAL_PRESETS[0];
    return preset.patch;
  }, [customPatch, selectedPresetId]);

  const counterfactual = useMemo(
    () => runCounterfactualAnalysis(baseWorkload, activePatch),
    [baseWorkload, activePatch]
  );

  return (
    <div className="space-y-6">
      {/* Audit Header */}
      <div className="cw-card rounded-2xl p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E7E4DE] pb-4">
          <div>
            <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#B97A58]">
              MODULE 03 / EXPLAINABLE ARCHITECTURE DECISIONS
            </span>
            <h2 className="mt-1 flex items-center gap-2 font-serif text-3xl tracking-tight text-[#202332]">
              <GitBranch className="h-5 w-5 text-[#A39BC8]" />
              Decision DNA — Rule Trace &amp; Counterfactuals
            </h2>
            <p className="mt-1 text-xs text-[#747783]">
              Every CloudWise recommendation traces deterministically through transparent
              service and deployment decision rules — zero black-box weights.
            </p>
          </div>
          <div className="rounded-xl border border-[#202332] bg-[#202332] px-4 py-2 text-right text-[#F6F3ED]">
            <p className="font-mono text-[10px] uppercase tracking-wider text-[#A39BC8]">
              Selected Stack
            </p>
            <p className="font-serif text-xl">
              {dna.selectedServiceModel} · {dna.selectedDeploymentModel} Cloud
            </p>
          </div>
        </div>

        {/* Inputs & Constraints Evaluated */}
        <div className="mt-5 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {dna.constraintsEvaluated.map((c) => (
            <div
              key={c.name}
              className="rounded-xl border border-[#E7E4DE] bg-[#F6F3ED] p-4 text-xs"
            >
              <p className="font-mono text-[10px] uppercase tracking-wider text-[#747783]">
                {c.name}
              </p>
              <p className="mt-1 font-mono text-sm font-semibold text-[#202332]">
                {c.value}
              </p>
              <p className="mt-1.5 text-[11px] leading-snug text-[#747783]">
                {c.impact}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Rules Evaluated + Alternatives Matrix */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="cw-card rounded-2xl p-6 lg:col-span-6">
          <h3 className="font-serif text-2xl text-[#202332]">
            Decision Policy Evaluation Ledger
          </h3>
          <div className="mt-4 space-y-2.5">
            {dna.rulesEvaluated.map((rule) => (
              <div
                key={rule.id}
                className={`rounded-xl border p-3.5 text-xs ${
                  rule.matched
                    ? "border-[#91A697] bg-[#91A697]/15"
                    : "border-[#E7E4DE] bg-[#F6F3ED]/70 opacity-80"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#202332]">
                    {rule.title}
                    <span className="ml-2 rounded border border-[#E7E4DE] bg-white px-1.5 py-0.5 font-mono text-[9.5px] font-normal text-[#747783]">
                      {rule.id}
                    </span>
                  </span>
                  <span
                    className={`font-mono text-[10px] font-semibold uppercase ${
                      rule.matched ? "text-[#2F4A36]" : "text-[#747783]"
                    }`}
                  >
                    {rule.matched ? "TRIGGERED" : "NOT MET"}
                  </span>
                </div>
                <p className="mt-1.5 font-mono text-[11px] text-[#747783]">
                  if ({rule.condition}) → {rule.outcome}
                </p>
              </div>
            ))}
          </div>
        </div>

        <div className="cw-card rounded-2xl p-6 lg:col-span-6">
          <h3 className="font-serif text-2xl text-[#202332]">
            Selected vs. Rejected Alternatives
          </h3>
          <div className="mt-4 space-y-2.5">
            {dna.alternatives.map((alt) => (
              <div
                key={`${alt.kind}-${alt.option}`}
                className={`rounded-xl border p-3.5 text-xs ${
                  alt.selected
                    ? "border-[#202332] bg-[#202332] text-[#F6F3ED]"
                    : "border-[#E7E4DE] bg-[#F6F3ED] text-[#202332]"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 font-semibold">
                    {alt.selected ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#91A697]" />
                    ) : (
                      <XCircle className="h-3.5 w-3.5 text-[#747783]" />
                    )}
                    {alt.option} ({alt.kind})
                  </span>
                  <span
                    className={`font-mono text-[10px] uppercase ${
                      alt.selected ? "text-[#91A697]" : "text-[#747783]"
                    }`}
                  >
                    {alt.selected ? "SELECTED" : "REJECTED"}
                  </span>
                </div>
                <p
                  className={`mt-1.5 text-[11px] leading-relaxed ${
                    alt.selected ? "text-[#F6F3ED]/80" : "text-[#747783]"
                  }`}
                >
                  {alt.reason}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Counterfactual Analyzer */}
      <div className="cw-card rounded-2xl p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E7E4DE] pb-4">
          <div>
            <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#B97A58]">
              COUNTERFACTUAL ANALYSIS
            </span>
            <h3 className="mt-1 flex items-center gap-2 font-serif text-2xl text-[#202332]">
              <RefreshCw className="h-4 w-4 text-[#B97A58]" />
              &ldquo;What Would Change This Decision?&rdquo;
            </h3>
            <p className="mt-0.5 text-xs text-[#747783]">
              Temporarily test hypothetical changes against the exact S1–S3 /
              D1–D4 recommendation engine without altering your saved workload.
            </p>
          </div>
        </div>

        {/* Counterfactual Presets */}
        <div className="mt-4 flex flex-wrap gap-2">
          {COUNTERFACTUAL_PRESETS.map((p) => {
            const active = !customPatch && selectedPresetId === p.id;
            return (
              <button
                key={p.id}
                type="button"
                title={p.description}
                onClick={() => {
                  setCustomPatch(null);
                  setSelectedPresetId(p.id);
                }}
                className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? "border-[#202332] bg-[#202332] text-[#F6F3ED]"
                    : "border-[#E7E4DE] bg-[#F6F3ED] text-[#202332] hover:border-[#A39BC8]"
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>

        {/* Diff Panel */}
        <div className="mt-5 grid gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-[#E7E4DE] bg-[#F6F3ED] p-4">
            <span className="font-mono text-[10px] uppercase tracking-wider text-[#747783]">
              Original Recommendation
            </span>
            <p className="mt-1 font-serif text-2xl text-[#202332]">
              {counterfactual.original.serviceModel} on{" "}
              {counterfactual.original.deploymentModel} Cloud
            </p>
            <p className="mt-1 font-mono text-xs text-[#747783]">
              Rules: {counterfactual.original.triggeredRuleIds.join(" + ")} ·{" "}
              {counterfactual.original.cheapestOptionLabel} (
              {formatInr(counterfactual.original.cheapestMonthlyCost)}/mo)
            </p>
          </div>

          <div
            className={`rounded-xl border p-4 ${
              counterfactual.architectureChanged
                ? "border-[#B97A58] bg-[#202332] text-[#F6F3ED]"
                : "border-[#91A697] bg-[#91A697]/14 text-[#202332]"
            }`}
          >
            <div className="flex items-center justify-between">
              <span
                className={`font-mono text-[10px] uppercase tracking-wider ${
                  counterfactual.architectureChanged
                    ? "text-[#A39BC8]"
                    : "text-[#3D5A45]"
                }`}
              >
                Modified Counterfactual Outcome
              </span>
              <span className="rounded-full bg-[#B97A58] px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#FBF9F5]">
                {counterfactual.architectureChanged
                  ? "ARCHITECTURE SHIFT"
                  : "SAME ARCHITECTURE"}
              </span>
            </div>
            <p className="mt-1 font-serif text-2xl">
              {counterfactual.modified.serviceModel} on{" "}
              {counterfactual.modified.deploymentModel} Cloud
            </p>
            <p
              className={`mt-1 font-mono text-xs ${
                counterfactual.architectureChanged
                  ? "text-[#F6F3ED]/75"
                  : "text-[#747783]"
              }`}
            >
              Rules: {counterfactual.modified.triggeredRuleIds.join(" + ")} ·{" "}
              {counterfactual.modified.cheapestOptionLabel} (
              {formatInr(counterfactual.modified.cheapestMonthlyCost)}/mo)
            </p>
          </div>
        </div>

        <div className="mt-4 rounded-xl border border-[#E7E4DE] bg-[#FBF9F5] p-4 text-xs">
          <p className="font-semibold text-[#202332]">
            {counterfactual.explanation}
          </p>
          {counterfactual.changedRules.length > 0 && (
            <p className="mt-1.5 font-mono text-[11px] text-[#B97A58]">
              Rule Delta: {counterfactual.changedRules.join(" · ")}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
