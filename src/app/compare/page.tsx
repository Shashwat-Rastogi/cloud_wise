"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Scale,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import type {
  CostOptionBreakdown,
  DeploymentModel,
  EstimateResponse,
  ServiceModel,
  WorkloadInput,
} from "@/lib/types";
import { Reveal } from "@/components/MotionPrimitives";
import { SLA_BREACH_DISCLAIMER } from "@/lib/feasibility";

interface SavedScenarioSummary {
  id: string;
  name: string;
  serviceModel: ServiceModel;
  deploymentModel: DeploymentModel;
  cheapestOptionId: string;
  cheapestMonthlyCost: number;
  users: number;
  peakRps: number;
  overProvisioningWastePercent: number;
  totalSlaBreachHours: number;
  createdAt: string;
}

interface SavedScenarioRecord {
  id: string;
  name: string;
  workload: Required<WorkloadInput>;
  estimate: EstimateResponse;
  createdAt: string;
}

interface ListScenariosResponse {
  scenarios: SavedScenarioSummary[];
  storageMode: "postgres" | "local-fallback";
}

interface GetScenarioResponse {
  scenario: SavedScenarioRecord;
}

function formatInr(value: number): string {
  const abs = Math.abs(value);
  const formatted = new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: 2,
  }).format(abs);
  return `${value < 0 ? "-" : ""}₹${formatted}`;
}

function formatSignedInr(delta: number): string {
  if (Math.abs(delta) < 0.005) return "₹0";
  return `${delta > 0 ? "+" : "-"}${formatInr(Math.abs(delta))}`;
}

function formatPercentDelta(base: number, target: number): string {
  if (base === 0) {
    return target === 0 ? "0%" : "N/A";
  }
  const pct = ((target - base) / Math.abs(base)) * 100;
  if (Math.abs(pct) < 0.05) return "0%";
  return `${pct > 0 ? "+" : ""}${pct.toFixed(1)}%`;
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function findCheapestCost(record: SavedScenarioRecord): CostOptionBreakdown {
  const found = record.estimate.costs.find(
    (c) => c.id === record.estimate.cheapestOptionId
  );
  return found ?? record.estimate.costs[0];
}

function getPeakRps(record: SavedScenarioRecord): number {
  return Math.max(...record.workload.hourlyRps, 0);
}

function DeltaBadge({
  delta,
  label,
  lowerIsBetter = true,
}: {
  delta: number;
  label: string;
  lowerIsBetter?: boolean;
}) {
  const isZero = Math.abs(delta) < 0.005;
  const isGood = isZero ? false : lowerIsBetter ? delta < 0 : delta > 0;
  const isBad = isZero ? false : lowerIsBetter ? delta > 0 : delta < 0;

  const tone = isZero
    ? "border-[#E7E4DE] bg-[#EFECE4] text-[#747783]"
    : isGood
      ? "border-[#91A697]/60 bg-[#91A697]/15 text-[#2F4A36]"
      : isBad
        ? "border-[#B97A58]/50 bg-[#B97A58]/12 text-[#8E5132]"
        : "border-[#E7E4DE] bg-[#EFECE4] text-[#747783]";

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-medium tabular-nums ${tone}`}
    >
      {!isZero && delta < 0 && (
        <TrendingDown className="h-3 w-3" aria-hidden="true" />
      )}
      {!isZero && delta > 0 && (
        <TrendingUp className="h-3 w-3" aria-hidden="true" />
      )}
      <span>{label}</span>
    </span>
  );
}

export default function ComparePage() {
  const [scenarios, setScenarios] = useState<SavedScenarioSummary[]>([]);
  const [storageMode, setStorageMode] = useState<
    "postgres" | "local-fallback" | null
  >(null);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);

  const [scenarioAId, setScenarioAId] = useState<string>("");
  const [scenarioBId, setScenarioBId] = useState<string>("");

  const [recordA, setRecordA] = useState<SavedScenarioRecord | null>(null);
  const [recordB, setRecordB] = useState<SavedScenarioRecord | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    async function loadScenarios() {
      setListLoading(true);
      setListError(null);
      try {
        const res = await fetch("/api/scenarios", {
          signal: controller.signal,
        });
        if (!res.ok) {
          const errJson = (await res.json().catch(() => null)) as {
            error?: string;
          } | null;
          throw new Error(
            errJson?.error ?? `Failed to load scenarios (HTTP ${res.status})`
          );
        }
        const data = (await res.json()) as ListScenariosResponse;
        const list = Array.isArray(data.scenarios) ? data.scenarios : [];
        setScenarios(list);
        setStorageMode(data.storageMode ?? null);

        if (list.length >= 2) {
          setScenarioAId(list[0].id);
          setScenarioBId(list[1].id);
        } else if (list.length === 1) {
          setScenarioAId(list[0].id);
        }
      } catch (err) {
        if ((err as Error).name === "AbortError") return;
        setListError(
          err instanceof Error ? err.message : "Failed to fetch saved scenarios"
        );
      } finally {
        setListLoading(false);
      }
    }

    loadScenarios();
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!scenarioAId || !scenarioBId) return;
    const controller = new AbortController();

    async function loadPair() {
      setDetailLoading(true);
      setDetailError(null);
      try {
        const [resA, resB] = await Promise.all([
          fetch(`/api/scenarios/${encodeURIComponent(scenarioAId)}`, {
            signal: controller.signal,
          }),
          fetch(`/api/scenarios/${encodeURIComponent(scenarioBId)}`, {
            signal: controller.signal,
          }),
        ]);

        if (!resA.ok || !resB.ok) {
          const failed = !resA.ok ? resA : resB;
          const errJson = (await failed.json().catch(() => null)) as {
            error?: string;
          } | null;
          throw new Error(
            errJson?.error ??
              `Failed to load scenario details (HTTP ${failed.status})`
          );
        }

        const [jsonA, jsonB] = (await Promise.all([
          resA.json(),
          resB.json(),
        ])) as [GetScenarioResponse, GetScenarioResponse];

        setRecordA(jsonA.scenario);
        setRecordB(jsonB.scenario);
      } catch (err) {
        if ((err as Error).name === "AbortError") return;
        setDetailError(
          err instanceof Error
            ? err.message
            : "Unable to load selected scenarios"
        );
      } finally {
        setDetailLoading(false);
      }
    }

    loadPair();
    return () => controller.abort();
  }, [scenarioAId, scenarioBId]);

  const alignedCostRows = useMemo(() => {
    if (!recordA || !recordB) return [];
    return recordA.estimate.costs.map((costA) => {
      const matchB =
        recordB.estimate.costs.find((c) => c.id === costA.id) ??
        (costA.category === "IaaS Reserved"
          ? recordB.estimate.costs.find((c) => c.category === "IaaS Reserved")
          : undefined);
      return {
        key: costA.id,
        label:
          costA.category === "IaaS Reserved" &&
          matchB &&
          matchB.id !== costA.id
            ? `Reserved IaaS (${recordA.workload.iaasSize} vs ${recordB.workload.iaasSize})`
            : costA.label,
        category: costA.category,
        costA,
        costB: matchB ?? null,
      };
    });
  }, [recordA, recordB]);

  return (
    <div className="mx-auto max-w-7xl space-y-10 px-4 py-10 sm:px-6 lg:px-8">
      {/* Page Header */}
      <header className="flex flex-col justify-between gap-6 border-b border-[#E7E4DE] pb-8 sm:flex-row sm:items-end">
        <div>
          <p className="font-mono text-[11px] font-medium uppercase tracking-[0.18em] text-[#B97A58]">
            SIDE-BY-SIDE SCENARIO DIFF · CLOUDWISE
          </p>
          <h1 className="mt-2 font-serif text-4xl leading-none tracking-tight text-[#202332] sm:text-5xl">
            Compare Scenarios
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#747783]">
            Select any two saved workloads to compare recommended cloud models,
            cheapest monthly cost, elasticity waste, SLA breach hours, mixed
            plans, and 48-month break-even points.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {storageMode && (
            <span className="inline-flex items-center gap-2 rounded-full border border-[#E7E4DE] bg-[#FBF9F5] px-3.5 py-1.5 font-mono text-[11px] text-[#747783]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#91A697]" />
              <span>
                {storageMode === "postgres" ? "Neon Postgres" : "Local Fallback"}
              </span>
            </span>
          )}
          <Link
            href="/"
            className="group inline-flex items-center gap-2 rounded-full border border-[#E7E4DE] bg-[#FBF9F5] px-4 py-2 text-xs font-semibold text-[#202332] transition-all duration-200 hover:border-[#202332] hover:bg-white"
          >
            <ArrowLeft
              className="h-3.5 w-3.5 transition-transform duration-200 group-hover:-translate-x-0.5"
              aria-hidden="true"
            />
            <span>Advisor</span>
          </Link>
        </div>
      </header>

      {/* Loading State */}
      {listLoading && (
        <div className="cw-card flex items-center justify-center gap-3 rounded-2xl p-12 text-sm font-medium text-[#747783]">
          <Loader2 className="h-4 w-4 animate-spin text-[#B97A58]" />
          Loading saved scenarios...
        </div>
      )}

      {/* List Error */}
      {!listLoading && listError && (
        <div className="rounded-2xl border border-[#B97A58]/50 bg-[#B97A58]/10 p-6 text-[#202332]">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#B97A58]" />
            <div>
              <h2 className="text-sm font-bold">
                Could not load saved scenarios
              </h2>
              <p className="mt-1 text-xs text-[#747783]">{listError}</p>
              <Link
                href="/"
                className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-[#202332] px-4 py-1.5 text-xs font-semibold text-[#F6F3ED] hover:bg-[#2d3247]"
              >
                Return to Advisor
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Empty State (< 2 scenarios) */}
      {!listLoading && !listError && scenarios.length < 2 && (
        <div className="cw-card rounded-2xl border-dashed p-12 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[#E7E4DE] bg-[#F6F3ED] text-[#B97A58]">
            <Scale className="h-5 w-5" aria-hidden="true" />
          </div>
          <h2 className="mt-4 font-serif text-2xl text-[#202332]">
            {scenarios.length === 0
              ? "No saved scenarios yet"
              : "Save one more scenario to compare"}
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-[#747783]">
            {scenarios.length === 0
              ? "You need at least 2 saved scenarios to run a side-by-side comparison. Head to the Advisor, tune or pick a preset, and click Save Scenario."
              : `Currently only "${scenarios[0].name}" is saved. Create and save one additional scenario in the Advisor to unlock side-by-side comparison.`}
          </p>
          <div className="mt-6">
            <Link
              href="/"
              className="inline-flex items-center gap-2 rounded-full bg-[#202332] px-6 py-2.5 text-xs font-semibold text-[#F6F3ED] transition-all hover:-translate-y-0.5 hover:bg-[#2d3247]"
            >
              Open CloudWise Advisor
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      )}

      {/* Dropdown Pickers */}
      {!listLoading && !listError && scenarios.length >= 2 && (
        <>
          <section className="cw-card grid gap-5 rounded-2xl p-6 md:grid-cols-2">
            <div>
              <label
                htmlFor="scenario-a-select"
                className="block font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#5F578A]"
              >
                Scenario A (Baseline)
              </label>
              <select
                id="scenario-a-select"
                value={scenarioAId}
                onChange={(e) => setScenarioAId(e.target.value)}
                className="mt-2 w-full rounded-xl border border-[#E7E4DE] bg-[#F6F3ED] px-3.5 py-2.5 text-sm font-medium text-[#202332] transition-colors focus:border-[#A39BC8] focus:bg-[#FBF9F5] focus:outline-none"
              >
                {scenarios.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} — {s.serviceModel}/{s.deploymentModel} (
                    {formatInr(s.cheapestMonthlyCost)}/mo)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="scenario-b-select"
                className="block font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#B97A58]"
              >
                Scenario B (Comparison)
              </label>
              <select
                id="scenario-b-select"
                value={scenarioBId}
                onChange={(e) => setScenarioBId(e.target.value)}
                className="mt-2 w-full rounded-xl border border-[#E7E4DE] bg-[#F6F3ED] px-3.5 py-2.5 text-sm font-medium text-[#202332] transition-colors focus:border-[#B97A58] focus:bg-[#FBF9F5] focus:outline-none"
              >
                {scenarios.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} — {s.serviceModel}/{s.deploymentModel} (
                    {formatInr(s.cheapestMonthlyCost)}/mo)
                  </option>
                ))}
              </select>
            </div>
          </section>

          {detailLoading && (
            <div className="cw-card flex items-center justify-center gap-2 rounded-2xl p-8 text-sm text-[#747783]">
              <Loader2 className="h-4 w-4 animate-spin text-[#B97A58]" />
              Fetching scenario details...
            </div>
          )}

          {detailError && (
            <div className="rounded-xl border border-[#B97A58]/50 bg-[#B97A58]/10 p-4 text-sm text-[#202332]">
              {detailError}
            </div>
          )}

          {!detailLoading && !detailError && recordA && recordB && (
            <CompareContent
              recordA={recordA}
              recordB={recordB}
              alignedCostRows={alignedCostRows}
            />
          )}
        </>
      )}
    </div>
  );
}

function CompareContent({
  recordA,
  recordB,
  alignedCostRows,
}: {
  recordA: SavedScenarioRecord;
  recordB: SavedScenarioRecord;
  alignedCostRows: {
    key: string;
    label: string;
    category: CostOptionBreakdown["category"];
    costA: CostOptionBreakdown;
    costB: CostOptionBreakdown | null;
  }[];
}) {
  const cheapestA = findCheapestCost(recordA);
  const cheapestB = findCheapestCost(recordB);
  const costDelta = cheapestB.totalMonthlyCost - cheapestA.totalMonthlyCost;
  const costPct = formatPercentDelta(
    cheapestA.totalMonthlyCost,
    cheapestB.totalMonthlyCost
  );

  const peakA = getPeakRps(recordA);
  const peakB = getPeakRps(recordB);
  const usersDelta = recordB.workload.users - recordA.workload.users;
  const peakDelta = peakB - peakA;

  const wasteA = recordA.estimate.elasticity.overProvisioningWastePercent;
  const wasteB = recordB.estimate.elasticity.overProvisioningWastePercent;
  const wasteDelta = Math.round((wasteB - wasteA) * 100) / 100;

  const breachA = recordA.estimate.elasticity.totalSlaBreachHours;
  const breachB = recordB.estimate.elasticity.totalSlaBreachHours;
  const breachDelta = breachB - breachA;

  const mixedA = recordA.estimate.mixedPlan.totalMonthlyCost;
  const mixedB = recordB.estimate.mixedPlan.totalMonthlyCost;
  const mixedDelta = mixedB - mixedA;
  const mixedPct = formatPercentDelta(mixedA, mixedB);

  const breakEvenA = recordA.estimate.breakEven.breakEvenMonth;
  const breakEvenB = recordB.estimate.breakEven.breakEvenMonth;

  const sameService =
    recordA.estimate.recommendation.serviceModel ===
    recordB.estimate.recommendation.serviceModel;
  const sameDeploy =
    recordA.estimate.recommendation.deploymentModel ===
    recordB.estimate.recommendation.deploymentModel;

  return (
    <div className="space-y-10">
      {/* Delta KPI Cards */}
      <Reveal>
        <section aria-labelledby="delta-overview-heading" className="space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#E7E4DE] pb-3">
            <div>
              <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#747783]">
                01 / VARIANCE MATRIX
              </span>
              <h2
                id="delta-overview-heading"
                className="mt-1 font-serif text-2xl tracking-tight text-[#202332]"
              >
                Key Comparison Deltas (B vs A)
              </h2>
            </div>
            <p className="font-mono text-[11px] text-[#747783]">
              Deltas express shift from Scenario A to Scenario B
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {/* 1. Cheapest Monthly Cost */}
            <div className="cw-card rounded-2xl p-5">
              <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#747783]">
                Cheapest Monthly Cost
              </p>
              <div className="mt-2.5 flex items-baseline justify-between gap-2 font-mono text-xs font-semibold tabular-nums">
                <span className="text-[#5F578A]">
                  A: {formatInr(cheapestA.totalMonthlyCost)}
                </span>
                <span className="text-[#B97A58]">
                  B: {formatInr(cheapestB.totalMonthlyCost)}
                </span>
              </div>
              <div className="mt-3">
                <DeltaBadge
                  delta={costDelta}
                  label={`${formatSignedInr(costDelta)} (${costPct})`}
                  lowerIsBetter={true}
                />
              </div>
            </div>

            {/* 2. Service & Deployment Models */}
            <div className="cw-card rounded-2xl p-5">
              <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#747783]">
                Service &amp; Deployment
              </p>
              <div className="mt-2.5 space-y-1 text-xs font-semibold">
                <p className="text-[#5F578A]">
                  A: {recordA.estimate.recommendation.serviceModel} /{" "}
                  {recordA.estimate.recommendation.deploymentModel}
                </p>
                <p className="text-[#B97A58]">
                  B: {recordB.estimate.recommendation.serviceModel} /{" "}
                  {recordB.estimate.recommendation.deploymentModel}
                </p>
              </div>
              <div className="mt-3">
                <span
                  className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold ${
                    sameService && sameDeploy
                      ? "border-[#E7E4DE] bg-[#EFECE4] text-[#747783]"
                      : "border-[#A39BC8]/60 bg-[#A39BC8]/15 text-[#202332]"
                  }`}
                >
                  {sameService && sameDeploy ? "Identical Stack" : "Model Shift"}
                </span>
              </div>
            </div>

            {/* 3. Users & Peak RPS */}
            <div className="cw-card rounded-2xl p-5">
              <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#747783]">
                Users &amp; Peak RPS
              </p>
              <div className="mt-2.5 space-y-1 font-mono text-xs text-[#202332] tabular-nums">
                <p>
                  <span className="font-semibold text-[#5F578A]">A:</span>{" "}
                  {recordA.workload.users.toLocaleString("en-IN")} · {peakA} req/s
                </p>
                <p>
                  <span className="font-semibold text-[#B97A58]">B:</span>{" "}
                  {recordB.workload.users.toLocaleString("en-IN")} · {peakB} req/s
                </p>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                <span className="inline-flex items-center rounded-full border border-[#E7E4DE] bg-[#F6F3ED] px-2 py-0.5 font-mono text-[10px] font-medium text-[#202332] tabular-nums">
                  {usersDelta >= 0 ? "+" : ""}
                  {usersDelta.toLocaleString("en-IN")} users
                </span>
                <span className="inline-flex items-center rounded-full border border-[#E7E4DE] bg-[#F6F3ED] px-2 py-0.5 font-mono text-[10px] font-medium text-[#202332] tabular-nums">
                  {peakDelta >= 0 ? "+" : ""}
                  {peakDelta} req/s
                </span>
              </div>
            </div>

            {/* 4. Over-Provisioning Waste % */}
            <div className="cw-card rounded-2xl p-5">
              <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#747783]">
                Over-Provisioning Waste
              </p>
              <div className="mt-2.5 flex items-baseline justify-between gap-2 font-mono text-xs font-semibold tabular-nums">
                <span className="text-[#5F578A]">A: {wasteA}%</span>
                <span className="text-[#B97A58]">B: {wasteB}%</span>
              </div>
              <div className="mt-3">
                <DeltaBadge
                  delta={wasteDelta}
                  label={`${wasteDelta > 0 ? "+" : ""}${wasteDelta} pp`}
                  lowerIsBetter={false}
                />
              </div>
            </div>

            {/* 5. Simulated Capacity-Related SLA Breach Hours */}
            <div className="cw-card rounded-2xl p-5">
              <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#747783]">
                Simulated Capacity-Related SLA Breach Hours
              </p>
              <div className="mt-2.5 flex items-baseline justify-between gap-2 font-mono text-xs font-semibold tabular-nums">
                <span className="text-[#5F578A]">A: {breachA} hr(s)</span>
                <span className="text-[#B97A58]">B: {breachB} hr(s)</span>
              </div>
              <div className="mt-3">
                <DeltaBadge
                  delta={breachDelta}
                  label={`${breachDelta > 0 ? "+" : ""}${breachDelta} hr(s)`}
                  lowerIsBetter={true}
                />
              </div>
            </div>

            {/* 6. Mixed Plan Total */}
            <div className="cw-card rounded-2xl p-5">
              <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#747783]">
                Mixed Plan Total
              </p>
              <div className="mt-2.5 flex items-baseline justify-between gap-2 font-mono text-xs font-semibold tabular-nums">
                <span className="text-[#5F578A]">A: {formatInr(mixedA)}</span>
                <span className="text-[#B97A58]">B: {formatInr(mixedB)}</span>
              </div>
              <div className="mt-3">
                <DeltaBadge
                  delta={mixedDelta}
                  label={`${formatSignedInr(mixedDelta)} (${mixedPct})`}
                  lowerIsBetter={true}
                />
              </div>
            </div>

            {/* 7. Break-Even Month */}
            <div className="cw-card rounded-2xl p-5 sm:col-span-2">
              <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#747783]">
                On-Premise Break-Even Month (48-Mo Horizon)
              </p>
              <div className="mt-2.5 grid gap-2.5 font-mono text-xs font-semibold sm:grid-cols-2">
                <div className="rounded-xl border border-[#A39BC8]/40 bg-[#A39BC8]/10 px-3.5 py-2.5 text-[#202332] tabular-nums">
                  A:{" "}
                  {breakEvenA !== null
                    ? `Month ${breakEvenA}`
                    : "Never (> 48 mo — Cloud cheaper)"}
                </div>
                <div className="rounded-xl border border-[#B97A58]/40 bg-[#B97A58]/10 px-3.5 py-2.5 text-[#202332] tabular-nums">
                  B:{" "}
                  {breakEvenB !== null
                    ? `Month ${breakEvenB}`
                    : "Never (> 48 mo — Cloud cheaper)"}
                </div>
              </div>
            </div>
          </div>
          <p className="rounded-xl border border-[#E7E4DE] bg-[#FBF9F5] px-4 py-2.5 text-[11px] leading-relaxed text-[#747783]">
            <strong className="text-[#202332]">
              SIMULATED CAPACITY-RELATED SLA BREACH:
            </strong>{" "}
            {SLA_BREACH_DISCLAIMER}
          </p>
        </section>
      </Reveal>

      {/* Side-by-Side Scenario Cards */}
      <Reveal delayMs={60}>
        <section className="grid gap-6 lg:grid-cols-2">
          {[
            { tag: "Scenario A", accent: "lavender", record: recordA },
            { tag: "Scenario B", accent: "copper", record: recordB },
          ].map(({ tag, accent, record }) => {
            const cheapest = findCheapestCost(record);
            const peak = getPeakRps(record);
            const borderTone =
              accent === "lavender"
                ? "border-t-2 border-t-[#A39BC8]"
                : "border-t-2 border-t-[#B97A58]";
            const badgeTone =
              accent === "lavender"
                ? "bg-[#A39BC8]/18 text-[#202332] border-[#A39BC8]/50"
                : "bg-[#B97A58]/14 text-[#202332] border-[#B97A58]/50";

            return (
              <article
                key={`${tag}-${record.id}`}
                className={`cw-card rounded-2xl p-6 ${borderTone}`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E7E4DE] pb-4">
                  <div>
                    <span
                      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider ${badgeTone}`}
                    >
                      {tag}
                    </span>
                    <h3 className="mt-2 font-serif text-2xl text-[#202332]">
                      {record.name}
                    </h3>
                    <p className="mt-0.5 font-mono text-[11px] text-[#747783]">
                      Saved {formatDate(record.createdAt)} · ID: {record.id}
                    </p>
                  </div>

                  <Link
                    href={`/scenario/${record.id}`}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#E7E4DE] bg-[#F6F3ED] px-3.5 py-1.5 text-xs font-semibold text-[#202332] transition-colors hover:border-[#202332] hover:bg-white"
                  >
                    Open Report
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>

                <dl className="mt-4 grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
                  <div className="rounded-xl border border-[#E7E4DE] bg-[#F6F3ED] p-3">
                    <dt className="font-mono text-[10px] uppercase text-[#747783]">
                      Recommended
                    </dt>
                    <dd className="mt-1 font-semibold text-[#202332]">
                      {record.estimate.recommendation.serviceModel} ·{" "}
                      {record.estimate.recommendation.deploymentModel}
                    </dd>
                  </div>
                  <div className="rounded-xl border border-[#E7E4DE] bg-[#F6F3ED] p-3">
                    <dt className="font-mono text-[10px] uppercase text-[#747783]">
                      Cheapest Plan
                    </dt>
                    <dd className="mt-1 font-mono font-semibold text-[#202332] tabular-nums">
                      {formatInr(cheapest.totalMonthlyCost)}/mo
                    </dd>
                  </div>
                  <div className="rounded-xl border border-[#E7E4DE] bg-[#F6F3ED] p-3">
                    <dt className="font-mono text-[10px] uppercase text-[#747783]">
                      Users / Peak RPS
                    </dt>
                    <dd className="mt-1 font-mono font-semibold text-[#202332] tabular-nums">
                      {record.workload.users.toLocaleString("en-IN")} / {peak}
                    </dd>
                  </div>
                  <div className="rounded-xl border border-[#E7E4DE] bg-[#F6F3ED] p-3">
                    <dt className="font-mono text-[10px] uppercase text-[#747783]">
                      Storage / Egress
                    </dt>
                    <dd className="mt-1 font-mono font-semibold text-[#202332] tabular-nums">
                      {record.workload.storageGb} GB /{" "}
                      {record.workload.dataOutGb} GB
                    </dd>
                  </div>
                  <div className="rounded-xl border border-[#E7E4DE] bg-[#F6F3ED] p-3">
                    <dt className="font-mono text-[10px] uppercase text-[#747783]">
                      VM Tier &amp; Buffer
                    </dt>
                    <dd className="mt-1 font-semibold capitalize text-[#202332]">
                      {record.workload.iaasSize}
                      {record.workload.proactiveBuffer ? " (+1 Standby)" : ""}
                    </dd>
                  </div>
                  <div className="rounded-xl border border-[#E7E4DE] bg-[#F6F3ED] p-3">
                    <dt className="font-mono text-[10px] uppercase text-[#747783]">
                      Constraints
                    </dt>
                    <dd className="mt-1 font-semibold text-[#202332]">
                      {record.workload.needsOsControl ? "OS Control" : "No OS"}{" "}
                      ·{" "}
                      {record.workload.dataMustStayOnCampus
                        ? "On-Campus"
                        : "Cloud OK"}
                    </dd>
                  </div>
                </dl>

                <div className="mt-4 rounded-xl border border-[#E7E4DE] bg-[#F6F3ED]/75 p-4 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#202332]">
                      Elasticity &amp; Mixed Plan
                    </span>
                    <span className="font-mono text-[11px] text-[#747783] tabular-nums">
                      {cheapest.label}
                    </span>
                  </div>
                  <div className="mt-2.5 grid gap-2 font-mono text-[11px] sm:grid-cols-2 tabular-nums">
                    <p className="text-[#747783]">
                      Dynamic vs Fixed:{" "}
                      <strong className="text-[#202332]">
                        {record.estimate.elasticity.totalDynamicInstanceHours}
                      </strong>{" "}
                      vs{" "}
                      <strong className="text-[#202332]">
                        {record.estimate.elasticity.totalFixedInstanceHours}
                      </strong>{" "}
                      hrs/day
                    </p>
                    <p className="text-[#747783]">
                      Simulated Capacity-Related SLA Breaches:{" "}
                      <strong className="text-[#202332]">
                        {record.estimate.elasticity.totalSlaBreachHours} hr(s)
                      </strong>
                      {record.estimate.elasticity.slaBreachHours.length > 0 && (
                        <span className="text-[#B97A58]">
                          {" "}
                          (Hr{" "}
                          {record.estimate.elasticity.slaBreachHours.join(", ")}
                          )
                        </span>
                      )}
                    </p>
                    <p className="text-[#747783]">
                      Mixed Plan:{" "}
                      <strong className="text-[#202332]">
                        {record.estimate.mixedPlan.reservedBaseCount} reserved
                      </strong>{" "}
                      + burst ={" "}
                      <strong className="text-[#202332]">
                        {formatInr(record.estimate.mixedPlan.totalMonthlyCost)}
                        /mo
                      </strong>
                    </p>
                    <p className="text-[#747783]">
                      Elasticity Savings:{" "}
                      <strong className="text-[#3D5A45]">
                        {formatInr(
                          record.estimate.elasticity.moneySavedPerMonth
                        )}
                        /mo
                      </strong>
                    </p>
                  </div>

                  <ul className="mt-3 space-y-1.5 border-t border-[#E7E4DE] pt-3 text-[#747783]">
                    {record.estimate.recommendation.reasons.map((r, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#91A697]" />
                        <span>{r}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </article>
            );
          })}
        </section>
      </Reveal>

      {/* Side-by-Side 30-Day Monthly Cost Table */}
      <Reveal delayMs={100}>
        <section className="cw-card overflow-hidden rounded-2xl">
          <div className="border-b border-[#E7E4DE] px-6 py-5">
            <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#747783]">
              02 / LINE-ITEM AUDIT
            </span>
            <h2 className="mt-1 font-serif text-2xl text-[#202332]">
              30-Day Monthly Cost Comparison
            </h2>
            <p className="mt-0.5 text-xs text-[#747783]">
              Side-by-side breakdown across all 7 ABES Cloud deployment options.
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-[#E7E4DE] text-left text-sm">
              <thead className="bg-[#EFECE4]/70 font-mono text-[11px] font-medium uppercase tracking-wider text-[#747783]">
                <tr>
                  <th scope="col" className="px-5 py-3.5">
                    Option
                  </th>
                  <th
                    scope="col"
                    className="px-5 py-3.5 text-right text-[#5F578A]"
                  >
                    Scenario A ({recordA.name})
                  </th>
                  <th
                    scope="col"
                    className="px-5 py-3.5 text-right text-[#B97A58]"
                  >
                    Scenario B ({recordB.name})
                  </th>
                  <th scope="col" className="px-5 py-3.5 text-right">
                    Diff (B − A)
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7E4DE]/70">
                {alignedCostRows.map(({ key, label, costA, costB }) => {
                  const isCheapestA =
                    costA.id === recordA.estimate.cheapestOptionId;
                  const isCheapestB =
                    costB?.id === recordB.estimate.cheapestOptionId;
                  const diff =
                    costB !== null
                      ? costB.totalMonthlyCost - costA.totalMonthlyCost
                      : null;

                  return (
                    <tr
                      key={key}
                      className="transition-colors hover:bg-[#F6F3ED]/70"
                    >
                      <td className="px-5 py-3.5 font-medium text-[#202332]">
                        {label}
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono text-xs tabular-nums">
                        <span className="font-semibold text-[#202332]">
                          {formatInr(costA.totalMonthlyCost)}
                        </span>
                        {isCheapestA && (
                          <span className="ml-2 inline-flex rounded border border-[#A39BC8]/60 bg-[#A39BC8]/18 px-1.5 py-0.5 text-[10px] font-semibold text-[#202332]">
                            Cheapest A
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono text-xs tabular-nums">
                        {costB ? (
                          <>
                            <span className="font-semibold text-[#202332]">
                              {formatInr(costB.totalMonthlyCost)}
                            </span>
                            {isCheapestB && (
                              <span className="ml-2 inline-flex rounded border border-[#91A697]/60 bg-[#91A697]/20 px-1.5 py-0.5 text-[10px] font-semibold text-[#2F4A36]">
                                Cheapest B
                              </span>
                            )}
                          </>
                        ) : (
                          <span className="text-[#747783]">—</span>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-right tabular-nums">
                        {diff !== null ? (
                          <DeltaBadge
                            delta={diff}
                            label={`${formatSignedInr(diff)} (${formatPercentDelta(
                              costA.totalMonthlyCost,
                              costB!.totalMonthlyCost
                            )})`}
                            lowerIsBetter={true}
                          />
                        ) : (
                          <span className="text-[#747783]">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </Reveal>
    </div>
  );
}
