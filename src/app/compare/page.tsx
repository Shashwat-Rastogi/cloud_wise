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
    ? "border-slate-200 bg-slate-100 text-slate-700"
    : isGood
      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
      : isBad
        ? "border-rose-200 bg-rose-50 text-rose-800"
        : "border-slate-200 bg-slate-100 text-slate-700";

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold tabular-nums ${tone}`}
    >
      {!isZero && delta < 0 && (
        <TrendingDown className="h-3.5 w-3.5" aria-hidden="true" />
      )}
      {!isZero && delta > 0 && (
        <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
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
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6 lg:px-8">
      {/* Page Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
            Side-by-Side Scenario Diff
          </p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-900">
            Compare Scenarios
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-slate-600">
            Select any two saved workloads to compare recommended cloud models,
            cheapest monthly cost, elasticity waste, SLA breach hours, mixed
            plans, and 48-month break-even points.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {storageMode && (
            <span className="inline-flex items-center rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-600">
              Storage:{" "}
              <span className="ml-1 font-semibold text-slate-800">
                {storageMode === "postgres" ? "Neon Postgres" : "Local Fallback"}
              </span>
            </span>
          )}
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow-xs transition-colors hover:bg-slate-50"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Advisor
          </Link>
        </div>
      </div>

      {/* Loading State */}
      {listLoading && (
        <div className="flex items-center justify-center gap-3 rounded-2xl border border-slate-200 bg-white p-12 text-sm font-medium text-slate-600 shadow-xs">
          <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
          Loading saved scenarios...
        </div>
      )}

      {/* List Error */}
      {!listLoading && listError && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-900">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
            <div>
              <h2 className="text-sm font-bold">
                Could not load saved scenarios
              </h2>
              <p className="mt-1 text-xs text-rose-800">{listError}</p>
              <Link
                href="/"
                className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-800"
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
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center shadow-xs">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
            <Scale className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="mt-4 text-lg font-bold text-slate-900">
            {scenarios.length === 0
              ? "No saved scenarios yet"
              : "Save one more scenario to compare"}
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
            {scenarios.length === 0
              ? "You need at least 2 saved scenarios to run a side-by-side comparison. Head to the Advisor, tune or pick a preset, and click Save Scenario."
              : `Currently only "${scenarios[0].name}" is saved. Create and save one additional scenario in the Advisor to unlock side-by-side comparison.`}
          </p>
          <div className="mt-6">
            <Link
              href="/"
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-indigo-700"
            >
              Open CloudWise Advisor
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      )}

      {/* Dropdown Pickers */}
      {!listLoading && !listError && scenarios.length >= 2 && (
        <>
          <section className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs md:grid-cols-2">
            <div>
              <label
                htmlFor="scenario-a-select"
                className="block text-xs font-bold uppercase tracking-wide text-indigo-700"
              >
                Scenario A (Baseline)
              </label>
              <select
                id="scenario-a-select"
                value={scenarioAId}
                onChange={(e) => setScenarioAId(e.target.value)}
                className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-slate-900 shadow-xs focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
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
                className="block text-xs font-bold uppercase tracking-wide text-emerald-700"
              >
                Scenario B (Comparison)
              </label>
              <select
                id="scenario-b-select"
                value={scenarioBId}
                onChange={(e) => setScenarioBId(e.target.value)}
                className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-slate-900 shadow-xs focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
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
            <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white p-8 text-sm text-slate-600">
              <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
              Fetching scenario details...
            </div>
          )}

          {detailError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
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
    <div className="space-y-8">
      {/* Delta KPI Cards */}
      <section aria-labelledby="delta-overview-heading" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2
            id="delta-overview-heading"
            className="text-lg font-bold text-slate-900"
          >
            Key Comparison Deltas (B vs A)
          </h2>
          <p className="text-xs text-slate-500">
            Positive/negative badges show change from Scenario A to Scenario B.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {/* 1. Cheapest Monthly Cost */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Cheapest Monthly Cost
            </p>
            <div className="mt-2 flex items-baseline justify-between gap-2">
              <span className="text-sm font-semibold text-indigo-700 tabular-nums">
                A: {formatInr(cheapestA.totalMonthlyCost)}
              </span>
              <span className="text-sm font-semibold text-emerald-700 tabular-nums">
                B: {formatInr(cheapestB.totalMonthlyCost)}
              </span>
            </div>
            <div className="mt-2.5">
              <DeltaBadge
                delta={costDelta}
                label={`${formatSignedInr(costDelta)} (${costPct})`}
                lowerIsBetter={true}
              />
            </div>
          </div>

          {/* 2. Service & Deployment Models */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Service &amp; Deployment
            </p>
            <div className="mt-2 space-y-1 text-sm font-semibold">
              <p className="text-indigo-700">
                A: {recordA.estimate.recommendation.serviceModel} /{" "}
                {recordA.estimate.recommendation.deploymentModel}
              </p>
              <p className="text-emerald-700">
                B: {recordB.estimate.recommendation.serviceModel} /{" "}
                {recordB.estimate.recommendation.deploymentModel}
              </p>
            </div>
            <div className="mt-2">
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                  sameService && sameDeploy
                    ? "border-slate-200 bg-slate-100 text-slate-700"
                    : "border-indigo-200 bg-indigo-50 text-indigo-800"
                }`}
              >
                {sameService && sameDeploy ? "Identical Stack" : "Model Shift"}
              </span>
            </div>
          </div>

          {/* 3. Users & Peak RPS */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Users &amp; Peak RPS
            </p>
            <div className="mt-2 space-y-1 text-xs text-slate-700 tabular-nums">
              <p>
                <span className="font-semibold text-indigo-700">A:</span>{" "}
                {recordA.workload.users.toLocaleString("en-IN")} users ·{" "}
                {peakA} req/s
              </p>
              <p>
                <span className="font-semibold text-emerald-700">B:</span>{" "}
                {recordB.workload.users.toLocaleString("en-IN")} users ·{" "}
                {peakB} req/s
              </p>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-700 tabular-nums">
                {usersDelta >= 0 ? "+" : ""}
                {usersDelta.toLocaleString("en-IN")} users
              </span>
              <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-700 tabular-nums">
                {peakDelta >= 0 ? "+" : ""}
                {peakDelta} req/s
              </span>
            </div>
          </div>

          {/* 4. Over-Provisioning Waste % */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Over-Provisioning Waste %
            </p>
            <div className="mt-2 flex items-baseline justify-between gap-2 text-sm font-semibold tabular-nums">
              <span className="text-indigo-700">A: {wasteA}%</span>
              <span className="text-emerald-700">B: {wasteB}%</span>
            </div>
            <div className="mt-2.5">
              <DeltaBadge
                delta={wasteDelta}
                label={`${wasteDelta > 0 ? "+" : ""}${wasteDelta} pp`}
                lowerIsBetter={false}
              />
            </div>
          </div>

          {/* 5. SLA Breach Hours */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              SLA Breach Hours
            </p>
            <div className="mt-2 flex items-baseline justify-between gap-2 text-sm font-semibold tabular-nums">
              <span className="text-indigo-700">A: {breachA} hr(s)</span>
              <span className="text-emerald-700">B: {breachB} hr(s)</span>
            </div>
            <div className="mt-2.5">
              <DeltaBadge
                delta={breachDelta}
                label={`${breachDelta > 0 ? "+" : ""}${breachDelta} hr(s)`}
                lowerIsBetter={true}
              />
            </div>
          </div>

          {/* 6. Mixed Plan Total */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Mixed Plan Total
            </p>
            <div className="mt-2 flex items-baseline justify-between gap-2 text-sm font-semibold tabular-nums">
              <span className="text-indigo-700">A: {formatInr(mixedA)}</span>
              <span className="text-emerald-700">B: {formatInr(mixedB)}</span>
            </div>
            <div className="mt-2.5">
              <DeltaBadge
                delta={mixedDelta}
                label={`${formatSignedInr(mixedDelta)} (${mixedPct})`}
                lowerIsBetter={true}
              />
            </div>
          </div>

          {/* 7. Break-Even Month */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:col-span-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              On-Premise Break-Even Month (48-Mo Horizon)
            </p>
            <div className="mt-2 grid gap-2 text-sm font-semibold sm:grid-cols-2">
              <div className="rounded-lg bg-indigo-50/60 px-3 py-2 text-indigo-900 tabular-nums">
                A:{" "}
                {breakEvenA !== null
                  ? `Month ${breakEvenA}`
                  : "Never (> 48 mo — Cloud cheaper)"}
              </div>
              <div className="rounded-lg bg-emerald-50/60 px-3 py-2 text-emerald-900 tabular-nums">
                B:{" "}
                {breakEvenB !== null
                  ? `Month ${breakEvenB}`
                  : "Never (> 48 mo — Cloud cheaper)"}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Side-by-Side Scenario Cards */}
      <section className="grid gap-6 lg:grid-cols-2">
        {[
          { tag: "Scenario A", accent: "indigo", record: recordA },
          { tag: "Scenario B", accent: "emerald", record: recordB },
        ].map(({ tag, accent, record }) => {
          const cheapest = findCheapestCost(record);
          const peak = getPeakRps(record);
          const borderTone =
            accent === "indigo" ? "border-indigo-200" : "border-emerald-200";
          const badgeTone =
            accent === "indigo"
              ? "bg-indigo-50 text-indigo-700 border-indigo-200"
              : "bg-emerald-50 text-emerald-700 border-emerald-200";

          return (
            <article
              key={`${tag}-${record.id}`}
              className={`rounded-2xl border ${borderTone} bg-white p-6 shadow-xs`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <span
                    className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-bold ${badgeTone}`}
                  >
                    {tag}
                  </span>
                  <h3 className="mt-2 text-xl font-bold text-slate-900">
                    {record.name}
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Saved {formatDate(record.createdAt)} · ID:{" "}
                    <code className="font-mono">{record.id}</code>
                  </p>
                </div>

                <Link
                  href={`/scenario/${record.id}`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
                >
                  Open Full Report
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>

              <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
                <div className="rounded-lg bg-slate-50 p-3">
                  <dt className="text-xs font-medium text-slate-500">
                    Recommended
                  </dt>
                  <dd className="mt-0.5 font-bold text-slate-900">
                    {record.estimate.recommendation.serviceModel} ·{" "}
                    {record.estimate.recommendation.deploymentModel}
                  </dd>
                </div>
                <div className="rounded-lg bg-slate-50 p-3">
                  <dt className="text-xs font-medium text-slate-500">
                    Cheapest Plan
                  </dt>
                  <dd className="mt-0.5 font-bold text-slate-900 tabular-nums">
                    {formatInr(cheapest.totalMonthlyCost)}/mo
                  </dd>
                </div>
                <div className="rounded-lg bg-slate-50 p-3">
                  <dt className="text-xs font-medium text-slate-500">
                    Users / Peak RPS
                  </dt>
                  <dd className="mt-0.5 font-bold text-slate-900 tabular-nums">
                    {record.workload.users.toLocaleString("en-IN")} / {peak}
                  </dd>
                </div>
                <div className="rounded-lg bg-slate-50 p-3">
                  <dt className="text-xs font-medium text-slate-500">
                    Storage / Egress
                  </dt>
                  <dd className="mt-0.5 font-semibold text-slate-800 tabular-nums">
                    {record.workload.storageGb} GB / {record.workload.dataOutGb}{" "}
                    GB
                  </dd>
                </div>
                <div className="rounded-lg bg-slate-50 p-3">
                  <dt className="text-xs font-medium text-slate-500">
                    VM Tier &amp; Buffer
                  </dt>
                  <dd className="mt-0.5 font-semibold capitalize text-slate-800">
                    {record.workload.iaasSize}
                    {record.workload.proactiveBuffer ? " (+1 Standby)" : ""}
                  </dd>
                </div>
                <div className="rounded-lg bg-slate-50 p-3">
                  <dt className="text-xs font-medium text-slate-500">
                    Constraints
                  </dt>
                  <dd className="mt-0.5 text-xs font-semibold text-slate-800">
                    {record.workload.needsOsControl ? "OS Control" : "No OS"} ·{" "}
                    {record.workload.dataMustStayOnCampus
                      ? "On-Campus"
                      : "Cloud OK"}
                  </dd>
                </div>
              </dl>

              <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-slate-800">
                    Elasticity &amp; Mixed Plan
                  </span>
                  <span className="font-semibold text-slate-600 tabular-nums">
                    Cheapest Option: {cheapest.label}
                  </span>
                </div>
                <div className="mt-2 grid gap-2 sm:grid-cols-2 tabular-nums">
                  <p className="text-slate-700">
                    Dynamic vs Fixed:{" "}
                    <strong>
                      {record.estimate.elasticity.totalDynamicInstanceHours}
                    </strong>{" "}
                    vs{" "}
                    <strong>
                      {record.estimate.elasticity.totalFixedInstanceHours}
                    </strong>{" "}
                    inst-hrs/day
                  </p>
                  <p className="text-slate-700">
                    SLA Breaches:{" "}
                    <strong>
                      {record.estimate.elasticity.totalSlaBreachHours} hr(s)
                    </strong>
                    {record.estimate.elasticity.slaBreachHours.length > 0 && (
                      <span className="text-rose-700">
                        {" "}
                        (Hr{" "}
                        {record.estimate.elasticity.slaBreachHours.join(", ")})
                      </span>
                    )}
                  </p>
                  <p className="text-slate-700">
                    Mixed Plan:{" "}
                    <strong>
                      {record.estimate.mixedPlan.reservedBaseCount} reserved
                    </strong>{" "}
                    + burst ={" "}
                    <strong>
                      {formatInr(record.estimate.mixedPlan.totalMonthlyCost)}/mo
                    </strong>
                  </p>
                  <p className="text-slate-700">
                    Elasticity Savings:{" "}
                    <strong>
                      {formatInr(
                        record.estimate.elasticity.moneySavedPerMonth
                      )}
                      /mo
                    </strong>
                  </p>
                </div>

                <ul className="mt-3 space-y-1 border-t border-slate-200 pt-2.5 text-slate-600">
                  {record.estimate.recommendation.reasons.map((r, idx) => (
                    <li key={idx} className="flex items-start gap-1.5">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      <span>{r}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </article>
          );
        })}
      </section>

      {/* Side-by-Side 30-Day Monthly Cost Table */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="border-b border-slate-200 px-6 py-4">
          <h2 className="text-lg font-bold text-slate-900">
            30-Day Monthly Cost Comparison
          </h2>
          <p className="mt-0.5 text-xs text-slate-600">
            Side-by-side breakdown across all 7 ABES Cloud deployment options.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
              <tr>
                <th scope="col" className="px-4 py-3">
                  Option
                </th>
                <th scope="col" className="px-4 py-3 text-right text-indigo-700">
                  Scenario A ({recordA.name})
                </th>
                <th
                  scope="col"
                  className="px-4 py-3 text-right text-emerald-700"
                >
                  Scenario B ({recordB.name})
                </th>
                <th scope="col" className="px-4 py-3 text-right">
                  Diff (B − A)
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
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
                  <tr key={key} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-medium text-slate-900">
                      {label}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      <span className="font-semibold text-slate-900">
                        {formatInr(costA.totalMonthlyCost)}
                      </span>
                      {isCheapestA && (
                        <span className="ml-2 inline-flex rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-bold text-indigo-800">
                          Cheapest A
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {costB ? (
                        <>
                          <span className="font-semibold text-slate-900">
                            {formatInr(costB.totalMonthlyCost)}
                          </span>
                          {isCheapestB && (
                            <span className="ml-2 inline-flex rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                              Cheapest B
                            </span>
                          )}
                        </>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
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
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
