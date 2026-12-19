"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  ChevronDown,
  FileDown,
  ShieldCheck,
} from "lucide-react";
import type { EngineeringVerdictReport } from "@/lib/intelligence-types";
import { exportEngineeringVerdictPdf } from "@/lib/pdf-export";
import { SLA_BREACH_DISCLAIMER } from "@/lib/feasibility";

interface EngineeringVerdictPanelProps {
  verdict: EngineeringVerdictReport;
  isOutdated?: boolean;
  onSaveSnapshot?: () => void;
  savingSnapshot?: boolean;
}

function formatInr(amount: number): string {
  return `₹${new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: 2,
  }).format(amount)}`;
}

export function EngineeringVerdictPanel({
  verdict,
  isOutdated = false,
  onSaveSnapshot,
  savingSnapshot = false,
}: EngineeringVerdictPanelProps) {
  const [showTechnicalDetails, setShowTechnicalDetails] = useState(false);

  const {
    executiveSummary,
    architectureVerdict,
    capacityVerdict,
    financialVerdict,
    securityVerdict,
    scalabilityVerdict,
    engineeringTradeOffs,
    finalRecommendation,
    assumptionsAndLimitations,
  } = verdict;

  const blastDeepLink =
    capacityVerdict.mostProblematicHour !== null
      ? `/lab?tab=blast&hour=${capacityVerdict.mostProblematicHour}`
      : "/lab?tab=blast";

  return (
    <div className="space-y-8">
      {/* Outdated Fingerprint Alert */}
      {(isOutdated || verdict.outdated) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#B97A58] bg-[#B97A58]/14 px-5 py-3.5 text-xs text-[#202332]">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-[#B97A58]" />
            <span>
              <strong>Outdated Snapshot Notice:</strong> Stored verdict
              fingerprint differs from the current config/engine version or
              modified workload. Re-save to mint a fresh reproducible verdict.
            </span>
          </div>
          {onSaveSnapshot && (
            <button
              type="button"
              onClick={onSaveSnapshot}
              disabled={savingSnapshot}
              className="rounded-full bg-[#202332] px-4 py-1.5 font-mono text-[11px] font-semibold text-[#F6F3ED]"
            >
              {savingSnapshot ? "Saving..." : "Regenerate & Save"}
            </button>
          )}
        </div>
      )}

      {/* Signature Engineering Verdict Hero Banner */}
      <section className="rounded-2xl border border-[#202332] bg-[#202332] p-7 text-[#F6F3ED]">
        <div className="flex flex-wrap items-start justify-between gap-5 border-b border-[#F6F3ED]/14 pb-5">
          <div>
            <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.18em] text-[#A39BC8]">
              CLOUDWISE 2.0 · AUDITABLE DECISION REPORT
            </p>
            <h2 className="mt-1.5 font-serif text-4xl leading-none tracking-tight sm:text-5xl">
              Engineering Verdict
            </h2>
            <p className="mt-2 font-mono text-xs text-[#E7E4DE]/80">
              Workload:{" "}
              <strong className="text-[#F6F3ED]">
                {executiveSummary.workloadName}
              </strong>
              {verdict.scenarioId ? ` · Scenario ID: ${verdict.scenarioId}` : ""}{" "}
              · Verdict: {verdict.verdictId}
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5">
            {onSaveSnapshot && (
              <button
                type="button"
                onClick={onSaveSnapshot}
                disabled={savingSnapshot}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#F6F3ED]/25 bg-transparent px-4 py-2 text-xs font-semibold text-[#F6F3ED] transition-colors hover:border-[#A39BC8] hover:bg-[#F6F3ED]/10 disabled:opacity-60"
              >
                {savingSnapshot ? "Saving..." : "Save Scenario Snapshot"}
              </button>
            )}
            <button
              type="button"
              onClick={() => exportEngineeringVerdictPdf(verdict)}
              className="inline-flex items-center gap-2 rounded-full bg-[#B97A58] px-5 py-2 text-xs font-semibold text-[#FBF9F5] transition-all hover:-translate-y-0.5 hover:bg-[#c58563]"
            >
              <FileDown className="h-4 w-4" />
              Export Multi-Page PDF
            </button>
          </div>
        </div>

        {/* 1. Executive Summary Strip */}
        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-[#F6F3ED]/12 bg-[#191C29] p-4">
            <span className="font-mono text-[10px] uppercase tracking-wider text-[#A39BC8]">
              Recommended Architecture
            </span>
            <p className="mt-1 font-serif text-2xl text-[#F6F3ED]">
              {executiveSummary.recommendedServiceModel} ·{" "}
              {executiveSummary.recommendedDeploymentModel}
            </p>
          </div>
          <div className="rounded-xl border border-[#F6F3ED]/12 bg-[#191C29] p-4">
            <span className="font-mono text-[10px] uppercase tracking-wider text-[#A39BC8]">
              Lowest-Cost Feasible Option
            </span>
            <p className="mt-1 font-serif text-2xl text-[#91A697] tabular-nums">
              {formatInr(executiveSummary.estimatedMonthlyCostInr)}/mo
            </p>
          </div>
          <div className="rounded-xl border border-[#F6F3ED]/12 bg-[#191C29] p-4">
            <span className="font-mono text-[10px] uppercase tracking-wider text-[#A39BC8]">
              Compute Strategy
            </span>
            <p className="mt-1 text-xs font-medium text-[#F6F3ED]/90">
              {executiveSummary.recommendedComputeStrategy}
            </p>
          </div>
          <div className="rounded-xl border border-[#F6F3ED]/12 bg-[#191C29] p-4">
            <span className="font-mono text-[10px] uppercase tracking-wider text-[#B97A58]">
              Primary Engineering Risk
            </span>
            <p className="mt-1 text-xs font-medium text-[#F6F3ED]/90">
              {executiveSummary.primaryEngineeringRisk}
            </p>
          </div>
        </div>

        <ul className="mt-4 grid gap-2 text-xs text-[#E7E4DE]/85 sm:grid-cols-2">
          {executiveSummary.keyFindings.map((f, i) => (
            <li key={i} className="flex items-start gap-2">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#91A697]" />
              <span>{f}</span>
            </li>
          ))}
        </ul>

        {/* Reproducibility Fingerprint Strip */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[#F6F3ED]/12 pt-3 font-mono text-[10px] text-[#747783]">
          <span>
            FINGERPRINT: {verdict.workloadFingerprint} · CONFIG:{" "}
            {verdict.configVersion} · ENGINE: {verdict.engineVersion}
          </span>
          <span>
            GENERATED: {verdict.generatedAt.replace("T", " ").slice(0, 19)} UTC
          </span>
        </div>
      </section>

      {/* Sections 2 & 3: Architecture + Capacity */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* 2. Architecture Verdict */}
        <section className="cw-card rounded-2xl p-6">
          <div className="flex items-center justify-between border-b border-[#E7E4DE] pb-3">
            <div>
              <span className="font-mono text-[10px] uppercase tracking-wider text-[#747783]">
                SECTION 02 / ARCHITECTURE VERDICT
              </span>
              <h3 className="mt-0.5 font-serif text-2xl text-[#202332]">
                Model Justification &amp; Constraints
              </h3>
            </div>
            <Link
              href="/intelligence?tab=dna"
              className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-[#B97A58] hover:underline"
            >
              Decision DNA <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="mt-4 space-y-3 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono text-[10.5px] uppercase tracking-wider text-[#747783]">
                Matched Policies:
              </span>
              {verdict.decisionDna.triggeredRules.map((rule) => (
                <span
                  key={rule.id}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#E7E4DE] bg-[#F6F3ED] px-2.5 py-0.5 text-[11px] font-medium text-[#202332]"
                >
                  <span>{rule.title}</span>
                  <span className="rounded bg-white px-1 py-px font-mono text-[9.5px] text-[#747783]">
                    {rule.id}
                  </span>
                </span>
              ))}
            </div>
            <ul className="space-y-1.5 text-[#202332]">
              {architectureVerdict.whyRecommended.map((r, i) => (
                <li key={i}>• {r}</li>
              ))}
            </ul>

            <div className="rounded-xl border border-[#E7E4DE] bg-[#F6F3ED] p-3.5">
              <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#747783]">
                Rejected Alternatives
              </p>
              <ul className="mt-2 space-y-1.5 text-[11px] text-[#747783]">
                {architectureVerdict.rejectedAlternatives
                  .slice(0, 4)
                  .map((alt) => (
                    <li key={`${alt.kind}-${alt.option}`}>
                      <strong className="text-[#202332]">{alt.option}:</strong>{" "}
                      {alt.reason}
                    </li>
                  ))}
              </ul>
            </div>
          </div>
        </section>

        {/* 3. Capacity & Elasticity Verdict */}
        <section className="cw-card rounded-2xl p-6">
          <div className="flex items-center justify-between border-b border-[#E7E4DE] pb-3">
            <div>
              <span className="font-mono text-[10px] uppercase tracking-wider text-[#747783]">
                SECTION 03 / CAPACITY &amp; ELASTICITY VERDICT
              </span>
              <h3 className="mt-0.5 font-serif text-2xl text-[#202332]">
                Throughput &amp; Delay Exposure
              </h3>
            </div>
            <Link
              href={blastDeepLink}
              className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-[#B97A58] hover:underline"
            >
              Inspect in Blast Lab <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <dl className="mt-4 grid grid-cols-2 gap-3 font-mono text-xs tabular-nums">
            <div className="rounded-xl border border-[#E7E4DE] bg-[#F6F3ED] p-3">
              <dt className="text-[10px] uppercase text-[#747783]">
                Peak Req / Eff. Cap
              </dt>
              <dd className="mt-1 text-base font-bold text-[#202332]">
                {capacityVerdict.peakRequiredInstances} inst (
                {capacityVerdict.totalPeakCapacityRps} req/s)
              </dd>
            </div>
            <div className="rounded-xl border border-[#E7E4DE] bg-[#F6F3ED] p-3">
              <dt className="text-[10px] uppercase text-[#747783]">
                Highest Deficit &amp; Breach Hrs
              </dt>
              <dd className="mt-1 text-base font-bold text-[#B97A58]">
                {capacityVerdict.highestCapacityDeficitRps} req/s ·{" "}
                {capacityVerdict.slaBreachHours.length} hr(s)
              </dd>
            </div>
          </dl>

          {(() => {
            const worstHour =
              capacityVerdict.mostProblematicHour !== null
                ? verdict.blastLab.hourly[capacityVerdict.mostProblematicHour]
                : verdict.blastLab.hourly.reduce(
                    (w, r) => (r.offeredRps > w.offeredRps ? r : w),
                    verdict.blastLab.hourly[0]
                  );
            if (!worstHour) return null;
            return (
              <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 rounded-xl border border-[#E7E4DE] bg-[#F6F3ED]/70 px-3 py-2 font-mono text-[10.5px] tabular-nums text-[#747783] sm:grid-cols-3">
                <span>
                  Worst Hour:{" "}
                  <strong className="text-[#202332]">
                    {String(worstHour.hour).padStart(2, "0")}:00
                  </strong>
                </span>
                <span>
                  Req / Active:{" "}
                  <strong className="text-[#202332]">
                    {worstHour.requiredInstances} / {worstHour.activeInstances}
                  </strong>
                </span>
                <span>
                  Pending (+1h):{" "}
                  <strong className="text-[#B97A58]">
                    {worstHour.pendingInstances}
                  </strong>
                </span>
                <span>
                  Eff. Cap:{" "}
                  <strong className="text-[#202332]">
                    {worstHour.availableCapacityRps} req/s
                  </strong>
                </span>
                <span>
                  Req RPS:{" "}
                  <strong className="text-[#202332]">
                    {worstHour.offeredRps} req/s
                  </strong>
                </span>
                <span>
                  Deficit:{" "}
                  <strong className="text-[#B97A58]">
                    {worstHour.capacityDeficitRps} req/s (
                    {worstHour.capacityDeficitPercent}%)
                  </strong>
                </span>
              </div>
            );
          })()}

          <div className="mt-3 space-y-2 text-xs leading-relaxed text-[#747783]">
            <p className="rounded-xl border border-[#B97A58]/40 bg-[#B97A58]/10 p-3 text-[#202332]">
              {capacityVerdict.mostProblematicHourExplanation}
            </p>
            <p className="rounded-lg border border-[#E7E4DE] bg-[#F6F3ED] px-3 py-2 text-[11px] text-[#747783]">
              <strong>SIMULATED CAPACITY-RELATED SLA BREACH:</strong>{" "}
              {SLA_BREACH_DISCLAIMER}
            </p>
            <p>{capacityVerdict.pendingActivationNote}</p>
            <p>{capacityVerdict.bufferEffectivenessNote}</p>
          </div>
        </section>
      </div>

      {/* Sections 4 & 5: Financial + Security */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* 4. Financial Verdict */}
        <section className="cw-card rounded-2xl p-6">
          <div className="flex items-center justify-between border-b border-[#E7E4DE] pb-3">
            <div>
              <span className="font-mono text-[10px] uppercase tracking-wider text-[#747783]">
                SECTION 04 / FINANCIAL VERDICT
              </span>
              <h3 className="mt-0.5 font-serif text-2xl text-[#202332]">
                FinOps &amp; Break-Even Summary
              </h3>
            </div>
            <Link
              href="/intelligence?tab=finops"
              className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-[#B97A58] hover:underline"
            >
              FinOps Intelligence <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <dl className="mt-4 space-y-2.5 text-xs">
            <div className="flex justify-between border-b border-[#E7E4DE] pb-2">
              <dt className="text-[#747783]">Cheapest Feasible Plan</dt>
              <dd className="font-mono font-semibold text-[#202332]">
                {financialVerdict.cheapestFeasiblePlan} (
                {formatInr(financialVerdict.monthlyTotalCostInr)}/mo)
              </dd>
            </div>
            <div className="flex justify-between border-b border-[#E7E4DE] pb-2">
              <dt className="text-[#747783]">Unit Economics</dt>
              <dd className="font-mono font-semibold text-[#202332]">
                {formatInr(financialVerdict.costPer1000RequestsInr)} per 1,000
                requests
              </dd>
            </div>
            <div className="flex justify-between border-b border-[#E7E4DE] pb-2">
              <dt className="text-[#747783]">Largest Cost Driver</dt>
              <dd className="font-mono font-semibold text-[#B97A58]">
                {financialVerdict.largestCostDriver}
              </dd>
            </div>
          </dl>

          <div className="mt-3 space-y-1.5 text-xs text-[#747783]">
            <p>• {financialVerdict.mixedPlanSummary}</p>
            <p>• {financialVerdict.breakEvenSummary}</p>
            <p className="font-mono text-[10.5px] text-[#747783]">
              {financialVerdict.estimateDisclaimer}
            </p>
          </div>
        </section>

        {/* 5. Security Verdict */}
        <section className="cw-card rounded-2xl p-6">
          <div className="flex items-center justify-between border-b border-[#E7E4DE] pb-3">
            <div>
              <span className="font-mono text-[10px] uppercase tracking-wider text-[#747783]">
                SECTION 05 / SECURITY VERDICT
              </span>
              <h3 className="mt-0.5 font-serif text-2xl text-[#202332]">
                Architecture Security Controls
              </h3>
            </div>
            <Link
              href="/intelligence?tab=security"
              className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-[#B97A58] hover:underline"
            >
              Security Sentinel <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="mt-4 flex flex-wrap gap-2 font-mono text-[11px] font-semibold">
            <span className="rounded-full bg-[#91A697]/20 px-3 py-1 text-[#2F4A36]">
              PASS: {securityVerdict.passCount}
            </span>
            <span className="rounded-full bg-[#B97A58]/18 px-3 py-1 text-[#8E5132]">
              NEEDS ATTENTION: {securityVerdict.needsAttentionCount}
            </span>
            <span className="rounded-full bg-[#A39BC8]/22 px-3 py-1 text-[#202332]">
              UNKNOWN: {securityVerdict.unknownCount}
            </span>
          </div>

          <div className="mt-3 space-y-2 text-xs text-[#747783]">
            {securityVerdict.criticalConcerns.length > 0 && (
              <div className="rounded-xl border border-[#B97A58]/40 bg-[#B97A58]/10 p-3 text-[#202332]">
                <p className="font-mono text-[10px] font-semibold uppercase text-[#8E5132]">
                  Controls Needing Attention
                </p>
                <ul className="mt-1 space-y-1">
                  {securityVerdict.criticalConcerns.map((c) => (
                    <li key={c.id}>
                      • <strong>{c.control}:</strong> {c.recommendedMitigation}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <p>
              <strong className="text-[#202332]">Missing Evidence (UNKNOWN):</strong>{" "}
              {securityVerdict.missingEvidenceControls.join(", ") || "None"}
            </p>
          </div>
        </section>
      </div>

      {/* Section 6 & 7: Scalability + Engineering Trade-Offs */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="cw-card rounded-2xl p-6">
          <div className="flex items-center justify-between border-b border-[#E7E4DE] pb-3">
            <div>
              <span className="font-mono text-[10px] uppercase tracking-wider text-[#747783]">
                SECTION 06 / SCALABILITY VERDICT
              </span>
              <h3 className="mt-0.5 font-serif text-2xl text-[#202332]">
                Growth Ceiling &amp; Bottlenecks
              </h3>
            </div>
            <Link
              href="/intelligence?tab=blueprint"
              className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-[#B97A58] hover:underline"
            >
              Architecture Blueprint <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <div className="mt-4 space-y-2.5 text-xs leading-relaxed text-[#747783]">
            <p>
              <strong className="text-[#202332]">Current Peak Ceiling:</strong>{" "}
              {scalabilityVerdict.currentCapacityLimitRps} req/s at 70% target
              utilisation.
            </p>
            <p>
              <strong className="text-[#202332]">First Likely Bottleneck:</strong>{" "}
              {scalabilityVerdict.firstLikelyBottleneck}
            </p>
            <p>
              <strong className="text-[#202332]">Traffic Growth Behaviour:</strong>{" "}
              {scalabilityVerdict.trafficGrowthReaction}
            </p>
            <p>
              <strong className="text-[#202332]">Cost Implication:</strong>{" "}
              {scalabilityVerdict.costImplications}
            </p>
          </div>
        </section>

        <section className="cw-card rounded-2xl p-6">
          <div className="border-b border-[#E7E4DE] pb-3">
            <span className="font-mono text-[10px] uppercase tracking-wider text-[#747783]">
              SECTION 07 / ENGINEERING TRADE-OFFS
            </span>
            <h3 className="mt-0.5 font-serif text-2xl text-[#202332]">
              Honest Architectural Compromises
            </h3>
          </div>
          <div className="mt-4 space-y-2.5">
            {engineeringTradeOffs.map((t) => (
              <div
                key={t.dimension}
                className="rounded-xl border border-[#E7E4DE] bg-[#F6F3ED] p-3 text-xs"
              >
                <p className="font-semibold text-[#202332]">{t.dimension}</p>
                <p className="mt-0.5 text-[#747783]">{t.tradeOff}</p>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Section 8: Final Engineering Recommendation + Expandable Technical Assumptions */}
      <section className="cw-card rounded-2xl border-l-4 border-l-[#B97A58] p-6">
        <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#B97A58]">
          <ShieldCheck className="h-4 w-4" />
          SECTION 08 / FINAL ENGINEERING RECOMMENDATION
        </div>
        <h3 className="mt-1 font-serif text-3xl text-[#202332]">
          {finalRecommendation.selectedArchitecture} ·{" "}
          {finalRecommendation.selectedProvisioningStrategy} (
          {formatInr(finalRecommendation.estimatedMonthlyCostInr)}/mo)
        </h3>

        <div className="mt-4 grid gap-4 md:grid-cols-2 text-xs">
          <div className="rounded-xl border border-[#E7E4DE] bg-[#F6F3ED] p-4">
            <p className="font-mono text-[10px] uppercase text-[#747783]">
              Main Operational Concern
            </p>
            <p className="mt-1 font-medium text-[#202332]">
              {finalRecommendation.mainOperationalConcern}
            </p>
          </div>
          <div className="rounded-xl border border-[#E7E4DE] bg-[#F6F3ED] p-4">
            <p className="font-mono text-[10px] uppercase text-[#3D5A45]">
              Main Financial Advantage
            </p>
            <p className="mt-1 font-medium text-[#202332]">
              {finalRecommendation.mainFinancialAdvantage}
            </p>
          </div>
          <div className="rounded-xl border border-[#E7E4DE] bg-[#F6F3ED] p-4">
            <p className="font-mono text-[10px] uppercase text-[#8E5132]">
              Highest-Priority Security Action
            </p>
            <p className="mt-1 font-medium text-[#202332]">
              {finalRecommendation.highestPrioritySecurityImprovement}
            </p>
          </div>
          <div className="rounded-xl border border-[#202332] bg-[#202332] p-4 text-[#F6F3ED]">
            <p className="font-mono text-[10px] uppercase text-[#A39BC8]">
              Recommended Next Action
            </p>
            <p className="mt-1 font-medium">
              {finalRecommendation.recommendedNextAction}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowTechnicalDetails((v) => !v)}
          className="mt-4 inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold text-[#747783] hover:text-[#202332]"
        >
          <ChevronDown
            className={`h-3.5 w-3.5 transition-transform ${
              showTechnicalDetails ? "rotate-180" : ""
            }`}
          />
          {showTechnicalDetails
            ? "Hide Model Assumptions & Simulation Limitations"
            : "Inspect Model Assumptions & Simulation Limitations"}
        </button>

        {showTechnicalDetails && (
          <div className="mt-3 rounded-xl border border-[#E7E4DE] bg-[#F6F3ED] p-4 text-xs text-[#747783]">
            <ul className="space-y-1">
              {assumptionsAndLimitations.map((a, i) => (
                <li key={i}>• {a}</li>
              ))}
              {scalabilityVerdict.simulationLimitations.map((l, i) => (
                <li key={`lim-${i}`}>• {l}</li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </div>
  );
}
