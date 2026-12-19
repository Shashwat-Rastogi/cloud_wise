"use client";

import React, { useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  FileDown,
  HardDrive,
  Info,
  Layers,
  Save,
  Server,
  ShieldCheck,
  Sparkles,
  TrendingDown,
} from "lucide-react";
import {
  ABES_RATE_CARD,
  SYSTEM_PARAMS,
  TRAFFIC_TEMPLATES,
  type IaasSizeKey,
} from "@/config/cloudwise";
import { normalizeWorkload, runEstimate } from "@/lib/cloudwise-engine";
import { exportScenarioPdf } from "@/lib/pdf-export";
import type { EstimateResponse, WorkloadInput } from "@/lib/types";

export interface CloudWiseDashboardProps {
  initialWorkload?: WorkloadInput;
  initialEstimate?: EstimateResponse;
  scenarioId?: string;
  scenarioName?: string;
  createdAt?: string;
}

const LIMITS = {
  minUsers: 1,
  maxUsers: 10_000_000,
  minRps: 0,
  maxRps: 1_000_000,
  minStorageGb: 0,
  maxStorageGb: 10_000_000,
  minDataOutGb: 0,
  maxDataOutGb: 10_000_000,
} as const;

type YAxisScaleOption = "auto" | 300 | 700 | 1200;

function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.round(value)));
}

function formatInr(amount: number): string {
  const abs = Math.abs(amount);
  const formatted = abs.toLocaleString("en-IN", {
    minimumFractionDigits: abs % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return amount < 0 ? `-₹${formatted}` : `₹${formatted}`;
}

function formatCompactInr(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? "-" : "";
  if (abs >= 100_000) {
    return `${sign}₹${(abs / 100_000).toFixed(1)}L`;
  }
  if (abs >= 1000) {
    return `${sign}₹${(abs / 1000).toFixed(1)}k`;
  }
  return `${sign}₹${Math.round(abs)}`;
}

function buildDefaultWorkload(): Required<WorkloadInput> {
  const preset = TRAFFIC_TEMPLATES["food-delivery"];
  return normalizeWorkload({
    name: preset.name,
    users: preset.users,
    hourlyRps: [...preset.hourlyRps],
    storageGb: preset.storageGb,
    dataOutGb: preset.dataOutGb,
    needsOsControl: preset.needsOsControl,
    dataMustStayOnCampus: preset.dataMustStayOnCampus,
    iaasSize: "medium",
    proactiveBuffer: false,
  });
}

export default function CloudWiseDashboard({
  initialWorkload,
  initialEstimate,
  scenarioId,
  scenarioName,
  createdAt,
}: CloudWiseDashboardProps) {
  const [workload, setWorkload] = useState<Required<WorkloadInput>>(() => {
    if (initialWorkload) {
      return normalizeWorkload({
        ...initialWorkload,
        name: scenarioName ?? initialWorkload.name,
      });
    }
    return buildDefaultWorkload();
  });

  const [hasEdited, setHasEdited] = useState(false);

  const estimate = useMemo<EstimateResponse>(() => {
    if (!hasEdited && initialEstimate) {
      return initialEstimate;
    }
    return runEstimate(workload);
  }, [hasEdited, initialEstimate, workload]);

  // AI Autofill state
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiStatus, setAiStatus] = useState<{
    source: "huggingface" | "fallback";
    notes: string;
  } | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  // Save Scenario state
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedRecord, setSavedRecord] = useState<{
    id: string;
    url: string;
    name: string;
  } | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);

  // 24-hour curve painter state
  const [yScale, setYScale] = useState<YAxisScaleOption>("auto");
  const chartContainerRef = useRef<HTMLDivElement | null>(null);
  const isPaintingRef = useRef(false);

  const peakRps = useMemo(
    () => Math.max(...workload.hourlyRps, 0),
    [workload.hourlyRps]
  );

  const yMax = useMemo(() => {
    if (yScale !== "auto") return yScale;
    const headroom = Math.max(100, Math.ceil((peakRps * 1.15) / 50) * 50);
    return Math.min(LIMITS.maxRps, headroom);
  }, [peakRps, yScale]);

  const updateWorkload = (
    updater: (prev: Required<WorkloadInput>) => Required<WorkloadInput>
  ) => {
    setHasEdited(true);
    setWorkload((prev) => updater(prev));
  };

  const applyTemplate = (templateKey: string) => {
    const tpl = TRAFFIC_TEMPLATES[templateKey];
    if (!tpl) return;
    updateWorkload((prev) =>
      normalizeWorkload({
        ...prev,
        name: tpl.name,
        users: tpl.users,
        storageGb: tpl.storageGb,
        dataOutGb: tpl.dataOutGb,
        needsOsControl: tpl.needsOsControl,
        dataMustStayOnCampus: tpl.dataMustStayOnCampus,
        hourlyRps: [...tpl.hourlyRps],
      })
    );
  };

  const paintAtPointer = (clientX: number, clientY: number) => {
    const el = chartContainerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const relX = (clientX - rect.left) / rect.width;
    const relY = 1 - (clientY - rect.top) / rect.height;

    const hour = Math.min(23, Math.max(0, Math.floor(relX * 24)));
    const clampedRatio = Math.min(1, Math.max(0, relY));
    const rps = clampNumber(
      Math.round(clampedRatio * yMax),
      LIMITS.minRps,
      LIMITS.maxRps
    );

    updateWorkload((prev) => {
      if (prev.hourlyRps[hour] === rps) return prev;
      const nextHourly = [...prev.hourlyRps];
      nextHourly[hour] = rps;
      return { ...prev, hourlyRps: nextHourly };
    });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    isPaintingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    paintAtPointer(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isPaintingRef.current) return;
    paintAtPointer(e.clientX, e.clientY);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isPaintingRef.current) {
      isPaintingRef.current = false;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    }
  };

  const handleAiAutofill = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = aiPrompt.trim();
    if (trimmed.length < 3) {
      setAiError("Please describe your workload in at least 3 characters.");
      return;
    }

    setAiLoading(true);
    setAiError(null);
    setAiStatus(null);

    try {
      const res = await fetch("/api/ai-parse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: trimmed }),
      });
      const data = (await res.json()) as {
        workload?: WorkloadInput;
        source?: "huggingface" | "fallback";
        notes?: string;
        error?: string;
      };

      if (!res.ok || !data.workload) {
        setAiError(data.error ?? "Failed to parse workload description.");
        return;
      }

      const parsed = data.workload;
      updateWorkload(() =>
        normalizeWorkload({
          ...parsed,
          users: clampNumber(parsed.users, LIMITS.minUsers, LIMITS.maxUsers),
          storageGb: clampNumber(
            parsed.storageGb,
            LIMITS.minStorageGb,
            LIMITS.maxStorageGb
          ),
          dataOutGb: clampNumber(
            parsed.dataOutGb,
            LIMITS.minDataOutGb,
            LIMITS.maxDataOutGb
          ),
          hourlyRps: parsed.hourlyRps.map((v) =>
            clampNumber(v, LIMITS.minRps, LIMITS.maxRps)
          ),
        })
      );

      setAiStatus({
        source: data.source ?? "fallback",
        notes: data.notes ?? "Workload autofilled.",
      });
    } catch {
      setAiError("Network error while calling AI parser.");
    } finally {
      setAiLoading(false);
    }
  };

  const handleSaveScenario = async () => {
    setSaving(true);
    setSaveError(null);
    setCopiedUrl(false);

    try {
      const res = await fetch("/api/scenarios", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: workload.name,
          workload,
        }),
      });
      const data = (await res.json()) as {
        id?: string;
        url?: string;
        name?: string;
        error?: string;
        details?: string[];
      };

      if (!res.ok || !data.id) {
        setSaveError(
          data.details?.join(" ") ||
            data.error ||
            "Could not save scenario right now."
        );
        return;
      }

      setSavedRecord({
        id: data.id,
        url: data.url ?? `/scenario/${data.id}`,
        name: data.name ?? workload.name,
      });
    } catch {
      setSaveError("Network error while saving scenario.");
    } finally {
      setSaving(false);
    }
  };

  const handleCopySavedUrl = async () => {
    if (!savedRecord) return;
    const fullUrl =
      typeof window !== "undefined"
        ? `${window.location.origin}${savedRecord.url}`
        : savedRecord.url;
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2500);
    } catch {
      setCopiedUrl(false);
    }
  };

  const cheapestOption = useMemo(
    () =>
      estimate.costs.find((c) => c.id === estimate.cheapestOptionId) ??
      estimate.costs[0],
    [estimate]
  );

  // Stacked Cost Bar Chart geometry
  const maxTotalCost = useMemo(
    () => Math.max(...estimate.costs.map((c) => c.totalMonthlyCost), 1),
    [estimate.costs]
  );

  // Elasticity SVG geometry
  const maxElasticityInstances = useMemo(() => {
    const maxNeeded = Math.max(
      ...estimate.elasticity.hourly.map((r) =>
        Math.max(r.neededInstances, r.activeInstances, r.fixedPeakInstances)
      ),
      1
    );
    return maxNeeded;
  }, [estimate.elasticity.hourly]);

  // Break-Even SVG geometry
  const maxBreakEvenCost = useMemo(() => {
    const vals = estimate.breakEven.series.flatMap((p) => [
      p.cloudCumulative,
      p.onPremiseCumulative,
    ]);
    return Math.max(...vals, 1);
  }, [estimate.breakEven.series]);

  const activeScenarioId = savedRecord?.id ?? scenarioId;

  return (
    <div className="space-y-6">
      {/* Saved Scenario Context Banner (when viewing /scenario/[id]) */}
      {scenarioId && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-200 bg-indigo-50/70 px-4 py-3 text-sm text-indigo-950">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md bg-indigo-600 px-2 py-0.5 text-xs font-semibold text-white">
              Saved Scenario
            </span>
            <span className="font-semibold">{scenarioName ?? workload.name}</span>
            <span className="font-mono text-xs text-indigo-700">
              ID: {scenarioId}
            </span>
            {createdAt && (
              <span className="text-xs text-indigo-700">
                · Saved{" "}
                {new Date(createdAt).toLocaleString("en-IN", {
                  dateStyle: "medium",
                  timeStyle: "short",
                  timeZone: "UTC",
                })}{" "}
                UTC
              </span>
            )}
          </div>
          <div className="flex items-center gap-3 text-xs font-medium">
            <Link
              href="/compare"
              className="text-indigo-700 underline-offset-2 hover:underline"
            >
              Compare with another →
            </Link>
            <Link
              href="/"
              className="rounded-lg border border-indigo-300 bg-white px-2.5 py-1 text-indigo-700 hover:bg-indigo-50"
            >
              New Advisor Session
            </Link>
          </div>
        </div>
      )}

      {/* 1. AI Plain-English Autofill Box + Action Bar */}
      <div className="grid gap-4 lg:grid-cols-3">
        <form
          onSubmit={handleAiAutofill}
          className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:col-span-2"
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <label
              htmlFor="ai-workload-prompt"
              className="flex items-center gap-2 text-sm font-semibold text-slate-900"
            >
              <Sparkles className="h-4 w-4 text-indigo-600" />
              AI Plain-English Workload Autofill
            </label>
            <span className="text-xs text-slate-500">
              Hugging Face / deterministic fallback
            </span>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id="ai-workload-prompt"
              type="text"
              value={aiPrompt}
              onChange={(e) => setAiPrompt(e.target.value)}
              placeholder='e.g. "Exam portal for 2,500 students, peak 600 req/s 9am-1pm, 90 GB storage, 300 GB data-out, needs OS control"'
              maxLength={1000}
              className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
            <button
              type="submit"
              disabled={aiLoading}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Sparkles className="h-4 w-4" />
              {aiLoading ? "Parsing..." : "Autofill"}
            </button>
          </div>
          {aiError && (
            <p className="mt-2 text-xs font-medium text-rose-600">{aiError}</p>
          )}
          {aiStatus && (
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-600">
              <span
                className={`rounded-full px-2 py-0.5 font-semibold ${
                  aiStatus.source === "huggingface"
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-slate-100 text-slate-700"
                }`}
              >
                source: {aiStatus.source}
              </span>
              <span>{aiStatus.notes}</span>
            </div>
          )}
        </form>

        {/* Action Bar */}
        <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div>
            <p className="text-sm font-semibold text-slate-900">
              Save &amp; Export Scenario
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              Persist a shareable link or download an A4 report.
            </p>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleSaveScenario}
              disabled={saving}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              {saving ? "Saving..." : "Save Scenario"}
            </button>
            <button
              type="button"
              onClick={() => exportScenarioPdf(estimate, activeScenarioId)}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-800 transition hover:bg-slate-50"
            >
              <FileDown className="h-4 w-4 text-indigo-600" />
              Export PDF
            </button>
          </div>
          {saveError && (
            <p className="mt-2 text-xs font-medium text-rose-600">{saveError}</p>
          )}
        </div>
      </div>

      {/* Saved Confirmation Banner */}
      {savedRecord && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-950">
          <div className="flex flex-wrap items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            <span className="font-semibold">Scenario saved!</span>
            <Link
              href={savedRecord.url}
              className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-emerald-800 underline underline-offset-2 hover:text-emerald-950"
            >
              {savedRecord.url}
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <button
            type="button"
            onClick={handleCopySavedUrl}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
          >
            {copiedUrl ? (
              <>
                <Check className="h-3.5 w-3.5" />
                Copied URL
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                Copy URL
              </>
            )}
          </button>
        </div>
      )}

      {/* 2. Workload Form + 24-Hour Traffic Curve Editor */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              1. Workload Profile &amp; 24-Hour Traffic Curve
            </h2>
            <p className="text-xs text-slate-500">
              All recommendations, costs, elasticity metrics, and charts update
              live as you edit.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-500">Presets:</span>
            {Object.entries(TRAFFIC_TEMPLATES).map(([key, tpl]) => (
              <button
                key={key}
                type="button"
                title={tpl.description}
                onClick={() => applyTemplate(key)}
                className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                  workload.name === tpl.name
                    ? "border-indigo-500 bg-indigo-50 text-indigo-700"
                    : "border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 hover:bg-slate-100"
                }`}
              >
                {tpl.name}
              </button>
            ))}
          </div>
        </div>

        {/* Inputs Grid */}
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <div>
            <label
              htmlFor="workload-name"
              className="mb-1 block text-xs font-semibold text-slate-700"
            >
              Scenario Name
            </label>
            <input
              id="workload-name"
              type="text"
              maxLength={120}
              value={workload.name}
              onChange={(e) =>
                updateWorkload((prev) => ({ ...prev, name: e.target.value }))
              }
              onBlur={() =>
                updateWorkload((prev) => ({
                  ...prev,
                  name: prev.name.trim() || "Untitled Workload",
                }))
              }
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          <div>
            <label
              htmlFor="workload-users"
              className="mb-1 block text-xs font-semibold text-slate-700"
            >
              Users (1 – 10,000,000)
            </label>
            <input
              id="workload-users"
              type="number"
              min={LIMITS.minUsers}
              max={LIMITS.maxUsers}
              value={workload.users}
              onChange={(e) =>
                updateWorkload((prev) => ({
                  ...prev,
                  users: clampNumber(
                    Number(e.target.value),
                    LIMITS.minUsers,
                    LIMITS.maxUsers
                  ),
                }))
              }
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          <div>
            <label
              htmlFor="workload-storage"
              className="mb-1 block text-xs font-semibold text-slate-700"
            >
              Storage (GB) · ₹{ABES_RATE_CARD.storagePerGbMonth}/GB-mo
            </label>
            <input
              id="workload-storage"
              type="number"
              min={LIMITS.minStorageGb}
              max={LIMITS.maxStorageGb}
              value={workload.storageGb}
              onChange={(e) =>
                updateWorkload((prev) => ({
                  ...prev,
                  storageGb: clampNumber(
                    Number(e.target.value),
                    LIMITS.minStorageGb,
                    LIMITS.maxStorageGb
                  ),
                }))
              }
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          <div>
            <label
              htmlFor="workload-dataout"
              className="mb-1 block text-xs font-semibold text-slate-700"
            >
              Data-Out / Egress (GB) · ₹{ABES_RATE_CARD.dataTransferPerGb}/GB
            </label>
            <input
              id="workload-dataout"
              type="number"
              min={LIMITS.minDataOutGb}
              max={LIMITS.maxDataOutGb}
              value={workload.dataOutGb}
              onChange={(e) =>
                updateWorkload((prev) => ({
                  ...prev,
                  dataOutGb: clampNumber(
                    Number(e.target.value),
                    LIMITS.minDataOutGb,
                    LIMITS.maxDataOutGb
                  ),
                }))
              }
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>
        </div>

        {/* IaaS Size Selector + Boolean Toggles */}
        <div className="mt-5 grid gap-4 lg:grid-cols-2">
          <div>
            <p className="mb-2 text-xs font-semibold text-slate-700">
              IaaS VM Size (used for Reserved, Elasticity &amp; Mixed Plan)
            </p>
            <div className="grid gap-2 sm:grid-cols-3">
              {(["small", "medium", "large"] as IaasSizeKey[]).map((key) => {
                const vm = ABES_RATE_CARD.iaas[key];
                const selected = workload.iaasSize === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() =>
                      updateWorkload((prev) => ({ ...prev, iaasSize: key }))
                    }
                    className={`rounded-xl border p-3 text-left transition ${
                      selected
                        ? "border-indigo-600 bg-indigo-50/70 ring-1 ring-indigo-600"
                        : "border-slate-200 bg-white hover:border-slate-300"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-900">
                        {vm.shortLabel}
                      </span>
                      <span className="text-xs font-semibold text-indigo-700">
                        ₹{vm.pricePerHour}/hr
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-600">
                      {vm.vcpu} vCPU · {vm.ramGb} GB RAM
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {vm.capacityRps} req/s (
                      {Math.round(
                        vm.capacityRps * SYSTEM_PARAMS.targetUtilisation
                      )}{" "}
                      @ 70%)
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col justify-center gap-2.5">
            <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 hover:bg-slate-50">
              <div>
                <p className="text-xs font-semibold text-slate-900">
                  Needs OS-Level Control
                </p>
                <p className="text-[11px] text-slate-500">
                  Root access, custom kernel modules, or low-level runtime
                </p>
              </div>
              <input
                type="checkbox"
                checked={workload.needsOsControl}
                onChange={(e) =>
                  updateWorkload((prev) => ({
                    ...prev,
                    needsOsControl: e.target.checked,
                  }))
                }
                className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 hover:bg-slate-50">
              <div>
                <p className="text-xs font-semibold text-slate-900">
                  Data Must Stay On-Campus
                </p>
                <p className="text-[11px] text-slate-500">
                  ABES campus data residency constraint (Private / Hybrid)
                </p>
              </div>
              <input
                type="checkbox"
                checked={workload.dataMustStayOnCampus}
                onChange={(e) =>
                  updateWorkload((prev) => ({
                    ...prev,
                    dataMustStayOnCampus: e.target.checked,
                  }))
                }
                className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between rounded-xl border border-indigo-200 bg-indigo-50/40 px-3.5 py-2.5 hover:bg-indigo-50/70">
              <div>
                <p className="text-xs font-semibold text-slate-900">
                  Proactive +1 Standby Buffer
                </p>
                <p className="text-[11px] text-slate-600">
                  Adds 1 warm standby instance to absorb 1-hour scale-up delay
                </p>
              </div>
              <input
                type="checkbox"
                checked={workload.proactiveBuffer}
                onChange={(e) =>
                  updateWorkload((prev) => ({
                    ...prev,
                    proactiveBuffer: e.target.checked,
                  }))
                }
                className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
            </label>
          </div>
        </div>

        {/* Interactive 24-Hour Traffic Curve Editor */}
        <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                24-Hour Traffic Curve Editor (req/s)
              </h3>
              <p className="text-xs text-slate-500">
                Click or drag smoothly across the bars to paint hourly RPS, or
                edit exact numbers below. Peak:{" "}
                <strong className="tabular-nums text-slate-800">
                  {peakRps} req/s
                </strong>
              </p>
            </div>
            <div className="flex items-center gap-1.5 text-xs">
              <span className="font-medium text-slate-600">Y-Axis Scale:</span>
              {(["auto", 300, 700, 1200] as YAxisScaleOption[]).map((opt) => (
                <button
                  key={String(opt)}
                  type="button"
                  onClick={() => setYScale(opt)}
                  className={`rounded-md px-2 py-1 font-semibold transition ${
                    yScale === opt
                      ? "bg-slate-900 text-white"
                      : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  {opt === "auto" ? `Auto (${yMax})` : `${opt} req/s`}
                </button>
              ))}
            </div>
          </div>

          {/* Paintable Bar Container */}
          <div className="flex gap-2">
            <div className="flex h-44 flex-col justify-between py-1 text-right text-[10px] font-medium tabular-nums text-slate-500">
              <span>{yMax}</span>
              <span>{Math.round(yMax * 0.5)}</span>
              <span>0</span>
            </div>

            <div
              ref={chartContainerRef}
              role="slider"
              aria-label="24-hour traffic curve interactive painter"
              aria-valuemin={0}
              aria-valuemax={yMax}
              aria-valuenow={peakRps}
              tabIndex={0}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className="relative flex h-44 flex-1 cursor-crosshair touch-none select-none items-end gap-1 rounded-lg border border-slate-200 bg-white p-2"
            >
              {/* Subtle horizontal guide lines */}
              <div className="pointer-events-none absolute inset-x-2 top-1/2 border-t border-dashed border-slate-200" />
              {workload.hourlyRps.map((rps, hour) => {
                const heightPct = Math.min(100, Math.max(0, (rps / yMax) * 100));
                const isBreach =
                  estimate.elasticity.slaBreachHours.includes(hour);
                return (
                  <div
                    key={hour}
                    className="pointer-events-none flex h-full flex-1 flex-col items-center justify-end"
                  >
                    <div
                      style={{ height: `${heightPct}%` }}
                      className={`w-full rounded-t transition-all duration-75 ${
                        isBreach
                          ? "bg-rose-500"
                          : rps > 0
                            ? "bg-indigo-500"
                            : "bg-slate-200"
                      }`}
                    />
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mt-1.5 flex pl-8 text-center text-[10px] font-medium tabular-nums text-slate-500">
            {workload.hourlyRps.map((_, hour) => (
              <span key={hour} className="flex-1">
                {String(hour).padStart(2, "0")}
              </span>
            ))}
          </div>

          {/* 24 Synchronized Numeric Inputs */}
          <div className="mt-3 grid grid-cols-4 gap-1.5 sm:grid-cols-6 md:grid-cols-8 lg:grid-cols-12">
            {workload.hourlyRps.map((rps, hour) => (
              <label
                key={hour}
                className="flex flex-col rounded-lg border border-slate-200 bg-white px-2 py-1"
              >
                <span className="text-[10px] font-semibold text-slate-500">
                  Hr {String(hour).padStart(2, "0")}
                </span>
                <input
                  type="number"
                  min={LIMITS.minRps}
                  max={LIMITS.maxRps}
                  value={rps}
                  aria-label={`Hour ${hour} requests per second`}
                  onChange={(e) => {
                    const nextVal = clampNumber(
                      Number(e.target.value),
                      LIMITS.minRps,
                      LIMITS.maxRps
                    );
                    updateWorkload((prev) => {
                      const nextHourly = [...prev.hourlyRps];
                      nextHourly[hour] = nextVal;
                      return { ...prev, hourlyRps: nextHourly };
                    });
                  }}
                  className="w-full bg-transparent text-xs font-semibold tabular-nums text-slate-900 focus:outline-none"
                />
              </label>
            ))}
          </div>
        </div>
      </section>

      {/* 3. Recommendation Banner */}
      <section className="rounded-2xl border border-indigo-200 bg-gradient-to-br from-indigo-950 via-slate-900 to-slate-900 p-5 text-white shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-indigo-500/20 px-3 py-1 text-xs font-semibold text-indigo-200 ring-1 ring-indigo-400/30">
                <ShieldCheck className="h-3.5 w-3.5" />
                CloudWise Recommendation
              </span>
              <span className="rounded-full bg-indigo-600 px-3 py-1 text-xs font-bold text-white">
                {estimate.recommendation.serviceModel}
              </span>
              <span className="rounded-full bg-emerald-600 px-3 py-1 text-xs font-bold text-white">
                {estimate.recommendation.deploymentModel} Cloud
              </span>
            </div>
            <h2 className="text-xl font-bold tracking-tight">
              {estimate.recommendation.serviceModel} on{" "}
              {estimate.recommendation.deploymentModel} Cloud · Cheapest Option:{" "}
              <span className="text-emerald-300">
                {cheapestOption.label} ({formatInr(cheapestOption.totalMonthlyCost)}
                /mo)
              </span>
            </h2>
            <ul className="space-y-1 text-sm text-slate-200">
              {estimate.recommendation.reasons.map((reason, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
                  <span>{reason}</span>
                </li>
              ))}
            </ul>
          </div>

          <Link
            href="/how-we-decide"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-white/10 px-3.5 py-2 text-xs font-semibold text-white ring-1 ring-white/20 transition hover:bg-white/20"
          >
            <Info className="h-4 w-4" />
            How We Decide
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </section>

      {/* 4. 30-Day Monthly Cost Comparison Table & Stacked SVG Bar Chart */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
              <Layers className="h-5 w-5 text-indigo-600" />
              2. 30-Day Monthly Cost Comparison (7 Options)
            </h2>
            <p className="text-xs text-slate-500">
              Compute, Storage (₹{ABES_RATE_CARD.storagePerGbMonth}/GB-mo), and
              Transfer (₹{ABES_RATE_CARD.dataTransferPerGb}/GB) calculated across
              720 hrs/month.
            </p>
          </div>
          <div className="flex items-center gap-3 text-xs font-medium text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-sm bg-indigo-600" />
              Compute
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-sm bg-sky-500" />
              Storage
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-sm bg-amber-500" />
              Transfer
            </span>
          </div>
        </div>

        {/* Stacked Horizontal SVG Bar Chart */}
        <div className="mb-6 overflow-x-auto rounded-xl border border-slate-100 bg-slate-50/70 p-3">
          <svg
            viewBox="0 0 760 250"
            className="h-auto w-full min-w-[560px]"
            role="img"
            aria-label="30-day monthly cost stacked bar chart comparing compute, storage, and transfer"
          >
            {estimate.costs.map((item, idx) => {
              const rowY = 14 + idx * 33;
              const barStartX = 250;
              const barMaxW = 405;
              const computeW = (item.computeCost / maxTotalCost) * barMaxW;
              const storageW = (item.storageCost / maxTotalCost) * barMaxW;
              const transferW = (item.transferCost / maxTotalCost) * barMaxW;
              const isCheapest = item.id === estimate.cheapestOptionId;

              return (
                <g key={item.id}>
                  <text
                    x={barStartX - 8}
                    y={rowY + 14}
                    textAnchor="end"
                    fontSize="11"
                    fontWeight={isCheapest ? "700" : "500"}
                    fill={isCheapest ? "#047857" : "#334155"}
                  >
                    {item.label}
                  </text>
                  <rect
                    x={barStartX}
                    y={rowY + 2}
                    width={barMaxW}
                    height={18}
                    rx={4}
                    fill="#e2e8f0"
                    opacity={0.45}
                  />
                  <rect
                    x={barStartX}
                    y={rowY + 2}
                    width={Math.max(0, computeW)}
                    height={18}
                    rx={storageW + transferW === 0 ? 4 : 0}
                    fill="#4f46e5"
                  >
                    <title>{`Compute: ${formatInr(item.computeCost)}`}</title>
                  </rect>
                  <rect
                    x={barStartX + computeW}
                    y={rowY + 2}
                    width={Math.max(0, storageW)}
                    height={18}
                    fill="#0ea5e9"
                  >
                    <title>{`Storage: ${formatInr(item.storageCost)}`}</title>
                  </rect>
                  <rect
                    x={barStartX + computeW + storageW}
                    y={rowY + 2}
                    width={Math.max(0, transferW)}
                    height={18}
                    fill="#f59e0b"
                  >
                    <title>{`Transfer: ${formatInr(item.transferCost)}`}</title>
                  </rect>
                  <text
                    x={barStartX + computeW + storageW + transferW + 8}
                    y={rowY + 15}
                    fontSize="11"
                    fontWeight={isCheapest ? "700" : "600"}
                    fill={isCheapest ? "#047857" : "#0f172a"}
                  >
                    {formatInr(item.totalMonthlyCost)}
                    {isCheapest ? " ★" : ""}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        {/* Detailed Cost Breakdown Table */}
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
                <th className="px-3 py-2.5">Hosting Option</th>
                <th className="px-3 py-2.5 text-right">Compute (₹)</th>
                <th className="px-3 py-2.5 text-right">Storage (₹)</th>
                <th className="px-3 py-2.5 text-right">Transfer (₹)</th>
                <th className="px-3 py-2.5 text-right">Total / Mo</th>
                <th className="px-3 py-2.5">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {estimate.costs.map((row) => {
                const isCheapest = row.id === estimate.cheapestOptionId;
                return (
                  <tr
                    key={row.id}
                    className={
                      isCheapest
                        ? "bg-emerald-50/80 font-medium text-emerald-950"
                        : "hover:bg-slate-50/80"
                    }
                  >
                    <td className="px-3 py-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-slate-900">
                          {row.label}
                        </span>
                        {isCheapest && (
                          <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold uppercase text-white">
                            Cheapest
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      {formatInr(row.computeCost)}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      {formatInr(row.storageCost)}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      {formatInr(row.transferCost)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-bold tabular-nums">
                      {formatInr(row.totalMonthlyCost)}
                    </td>
                    <td className="px-3 py-2.5 text-xs text-slate-600">
                      {row.notes}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* 5. Elasticity Simulator + Mixed Plan Optimizer */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Elasticity Simulator */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-2">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
                <Activity className="h-5 w-5 text-indigo-600" />
                3. 24-Hour Elasticity &amp; SLA Simulator
              </h2>
              <p className="text-xs text-slate-500">
                {estimate.elasticity.instanceLabel} · Effective 70% capacity:{" "}
                {estimate.elasticity.effectiveCapacityPerInstance} req/s · 1-hr
                scale-up delay
                {workload.proactiveBuffer ? " + Proactive +1 Buffer" : ""}
              </p>
            </div>
          </div>

          {/* Summary KPI Strip */}
          <div className="mb-4 grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <p className="text-xs font-medium text-slate-500">
                {estimate.elasticity.overProvisioningWastePercent >= 0
                  ? "Over-Provisioning Waste"
                  : "Standby Buffer Overhead"}
              </p>
              <p
                className={`mt-1 text-xl font-bold tabular-nums ${
                  estimate.elasticity.overProvisioningWastePercent >= 0
                    ? "text-slate-900"
                    : "text-amber-700"
                }`}
              >
                {estimate.elasticity.overProvisioningWastePercent}%
              </p>
              <p className="text-[11px] text-slate-500">
                {estimate.elasticity.totalDynamicInstanceHours} dynamic vs{" "}
                {estimate.elasticity.totalFixedInstanceHours} fixed inst-hrs/day
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <p className="text-xs font-medium text-slate-500">
                {estimate.elasticity.moneySavedPerMonth >= 0
                  ? "Monthly Elasticity Savings"
                  : "Net Standby Cost"}
              </p>
              <p
                className={`mt-1 text-xl font-bold tabular-nums ${
                  estimate.elasticity.moneySavedPerMonth >= 0
                    ? "text-emerald-700"
                    : "text-amber-700"
                }`}
              >
                {estimate.elasticity.moneySavedPerMonth >= 0
                  ? `${formatInr(estimate.elasticity.moneySavedPerMonth)}/mo`
                  : `${formatInr(Math.abs(estimate.elasticity.moneySavedPerMonth))}/mo`}
              </p>
              <p className="text-[11px] text-slate-500">
                {estimate.elasticity.moneySavedPerMonth >= 0
                  ? "Saved vs running fixed peak 24×7"
                  : `(${formatInr(estimate.elasticity.moneySavedPerMonth)}/mo) for +1 buffer safety`}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <p className="text-xs font-medium text-slate-500">
                SLA Breach Hours
              </p>
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                {estimate.elasticity.slaBreachHours.length === 0 ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
                    <CheckCircle2 className="h-3.5 w-3.5" />0 Breach Hours
                  </span>
                ) : (
                  estimate.elasticity.slaBreachHours.map((h) => (
                    <span
                      key={h}
                      className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-xs font-bold tabular-nums text-rose-800"
                    >
                      <AlertTriangle className="h-3 w-3" />
                      {String(h).padStart(2, "0")}:00
                    </span>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Elasticity SVG Chart */}
          <div className="overflow-x-auto rounded-xl border border-slate-100 bg-slate-50/70 p-3">
            <div className="mb-2 flex flex-wrap items-center gap-4 text-xs font-medium text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-0.5 w-4 bg-indigo-600" />
                Needed Instances
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-0.5 w-4 bg-emerald-600" />
                Active Instances ({workload.proactiveBuffer ? "+1 buffer" : "1-hr delay"})
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-0.5 w-4 border-t-2 border-dashed border-slate-500" />
                Fixed Peak ({estimate.elasticity.fixedPeakInstances})
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-sm bg-rose-200" />
                SLA Breach Hour
              </span>
            </div>

            {(() => {
              const w = 680;
              const h = 210;
              const padL = 36;
              const padR = 14;
              const padT = 14;
              const padB = 26;
              const plotW = w - padL - padR;
              const plotH = h - padT - padB;
              const colW = plotW / 24;
              const toX = (hr: number) => padL + hr * colW + colW / 2;
              const toY = (inst: number) =>
                padT + plotH - (inst / maxElasticityInstances) * plotH;

              const neededPts = estimate.elasticity.hourly
                .map((r) => `${toX(r.hour)},${toY(r.neededInstances)}`)
                .join(" ");
              const activePts = estimate.elasticity.hourly
                .map((r) => `${toX(r.hour)},${toY(r.activeInstances)}`)
                .join(" ");
              const fixedY = toY(estimate.elasticity.fixedPeakInstances);

              return (
                <svg
                  viewBox={`0 0 ${w} ${h}`}
                  className="h-auto w-full min-w-[520px]"
                  role="img"
                  aria-label="24-hour elasticity instance comparison chart"
                >
                  {/* Breach hour red column highlights */}
                  {estimate.elasticity.hourly.map((row) =>
                    row.slaBreach ? (
                      <rect
                        key={`breach-${row.hour}`}
                        x={padL + row.hour * colW}
                        y={padT}
                        width={colW}
                        height={plotH}
                        fill="#fecdd3"
                        opacity={0.65}
                      />
                    ) : null
                  )}

                  {/* Y-axis ticks */}
                  {[0, Math.ceil(maxElasticityInstances / 2), maxElasticityInstances].map(
                    (tick) => (
                      <g key={`ytick-${tick}`}>
                        <line
                          x1={padL}
                          y1={toY(tick)}
                          x2={w - padR}
                          y2={toY(tick)}
                          stroke="#e2e8f0"
                          strokeWidth={1}
                        />
                        <text
                          x={padL - 6}
                          y={toY(tick) + 3}
                          textAnchor="end"
                          fontSize="10"
                          fill="#64748b"
                        >
                          {tick}
                        </text>
                      </g>
                    )
                  )}

                  {/* Fixed Peak dashed line */}
                  <line
                    x1={padL}
                    y1={fixedY}
                    x2={w - padR}
                    y2={fixedY}
                    stroke="#64748b"
                    strokeWidth={1.75}
                    strokeDasharray="5 4"
                  />

                  {/* Needed Instances Line */}
                  <polyline
                    fill="none"
                    stroke="#4f46e5"
                    strokeWidth={2.25}
                    points={neededPts}
                  />

                  {/* Active Instances Line */}
                  <polyline
                    fill="none"
                    stroke="#059669"
                    strokeWidth={2.25}
                    points={activePts}
                  />

                  {/* Data points & X-axis labels */}
                  {estimate.elasticity.hourly.map((row) => (
                    <g key={`pt-${row.hour}`}>
                      <circle
                        cx={toX(row.hour)}
                        cy={toY(row.neededInstances)}
                        r={row.slaBreach ? 4 : 2.5}
                        fill={row.slaBreach ? "#e11d48" : "#4f46e5"}
                      >
                        <title>{`Hour ${row.hour}: Needed ${row.neededInstances}, Active ${row.activeInstances}, RPS ${row.rps}${row.slaBreach ? ` (SLA Breach: ${row.unservedRps} unserved req/s)` : ""}`}</title>
                      </circle>
                      <circle
                        cx={toX(row.hour)}
                        cy={toY(row.activeInstances)}
                        r={2.5}
                        fill="#059669"
                      />
                      <text
                        x={toX(row.hour)}
                        y={h - 8}
                        textAnchor="middle"
                        fontSize="9"
                        fontWeight={row.slaBreach ? "700" : "400"}
                        fill={row.slaBreach ? "#be123c" : "#64748b"}
                      >
                        {String(row.hour).padStart(2, "0")}
                      </text>
                    </g>
                  ))}
                </svg>
              );
            })()}
          </div>

          {/* Compact Hourly Detail Strip (highlighting unservedRps on breach hours) */}
          <div className="mt-4">
            <p className="mb-2 text-xs font-semibold text-slate-700">
              Hourly Simulation Detail (Breach &amp; Unserved RPS Strip)
            </p>
            <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-6 md:grid-cols-8">
              {estimate.elasticity.hourly.map((row) => (
                <div
                  key={row.hour}
                  className={`rounded-lg border px-2 py-1.5 text-[11px] tabular-nums ${
                    row.slaBreach
                      ? "border-rose-300 bg-rose-50 text-rose-900"
                      : "border-slate-200 bg-slate-50/70 text-slate-700"
                  }`}
                >
                  <div className="flex items-center justify-between font-bold">
                    <span>{String(row.hour).padStart(2, "0")}:00</span>
                    <span>
                      {row.activeInstances}/{row.neededInstances}
                    </span>
                  </div>
                  <div className="text-[10px] text-slate-500">
                    {row.rps} req/s
                  </div>
                  {row.slaBreach ? (
                    <div className="mt-0.5 font-semibold text-rose-700">
                      -{row.unservedRps} req/s
                    </div>
                  ) : (
                    <div className="mt-0.5 text-[10px] text-emerald-700">
                      SLA OK
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Mixed Plan Optimizer Card */}
        <section className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
              <Cpu className="h-5 w-5 text-indigo-600" />
              4. Mixed Plan Optimizer
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Optimal split of 40%-off Reserved base + On-Demand burst for{" "}
              {ABES_RATE_CARD.iaas[estimate.mixedPlan.iaasSize].label}.
            </p>

            <div className="mt-4 rounded-xl border border-indigo-200 bg-indigo-50/60 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-indigo-700">
                Recommended Base Reservation
              </p>
              <p className="mt-1 text-2xl font-extrabold tabular-nums text-indigo-950">
                {estimate.mixedPlan.reservedBaseCount} Reserved Instance
                {estimate.mixedPlan.reservedBaseCount === 1 ? "" : "s"}
              </p>
              <p className="mt-1 text-xs text-indigo-800">
                Total Mixed Monthly Cost:{" "}
                <strong className="tabular-nums">
                  {formatInr(estimate.mixedPlan.totalMonthlyCost)}/mo
                </strong>
              </p>
            </div>

            <dl className="mt-4 space-y-2.5 text-sm">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <dt className="text-slate-600">Reserved Base Compute</dt>
                <dd className="font-semibold tabular-nums text-slate-900">
                  {formatInr(estimate.mixedPlan.reservedMonthlyCost)}
                </dd>
              </div>
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <dt className="text-slate-600">On-Demand Burst Compute</dt>
                <dd className="font-semibold tabular-nums text-slate-900">
                  {formatInr(estimate.mixedPlan.onDemandBurstMonthlyCost)}
                </dd>
              </div>
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <dt className="text-slate-600">Storage + Transfer</dt>
                <dd className="font-semibold tabular-nums text-slate-900">
                  {formatInr(
                    estimate.mixedPlan.storageCost +
                      estimate.mixedPlan.transferCost
                  )}
                </dd>
              </div>
              <div className="flex items-center justify-between pt-1">
                <dt className="font-semibold text-slate-900">
                  Mixed Plan Total
                </dt>
                <dd className="text-base font-bold tabular-nums text-indigo-700">
                  {formatInr(estimate.mixedPlan.totalMonthlyCost)}/mo
                </dd>
              </div>
            </dl>
          </div>

          <div className="mt-5 space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-medium text-emerald-900">
                Savings vs Pure On-Demand
              </span>
              <span className="font-bold tabular-nums text-emerald-700">
                {formatInr(estimate.mixedPlan.savingsVsPureOnDemand)}/mo
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-medium text-emerald-900">
                Savings vs Pure Reserved
              </span>
              <span className="font-bold tabular-nums text-emerald-700">
                {formatInr(estimate.mixedPlan.savingsVsPureReserved)}/mo
              </span>
            </div>
          </div>
        </section>
      </div>

      {/* 6. 1–48 Month Break-Even Chart */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
              <TrendingDown className="h-5 w-5 text-indigo-600" />
              5. 1–48 Month Cloud vs On-Premise Break-Even Analysis
            </h2>
            <p className="text-xs text-slate-500">
              Cumulative TCO comparing {estimate.breakEven.cloudOptionLabel}{" "}
              against On-Premise CapEx (₹2,40,000/server + ₹3,000/mo upkeep).
            </p>
          </div>

          <div
            className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold ${
              estimate.breakEven.breakEvenMonth !== null
                ? "border-amber-300 bg-amber-50 text-amber-900"
                : "border-emerald-300 bg-emerald-50 text-emerald-900"
            }`}
          >
            <Server className="h-4 w-4" />
            {estimate.breakEven.breakEvenMonth !== null
              ? `Break-Even at Month ${estimate.breakEven.breakEvenMonth}`
              : `Cloud stays cheaper for all ${estimate.breakEven.horizonMonths} months`}
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-100 bg-slate-50/70 p-3">
          <div className="mb-2 flex flex-wrap items-center gap-4 text-xs font-medium text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-4 bg-indigo-600" />
              Cloud Cumulative ({estimate.breakEven.cloudOptionLabel})
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-4 bg-rose-600" />
              On-Premise Cumulative
            </span>
          </div>

          {(() => {
            const w = 740;
            const h = 230;
            const padL = 62;
            const padR = 24;
            const padT = 18;
            const padB = 28;
            const plotW = w - padL - padR;
            const plotH = h - padT - padB;
            const horizon = estimate.breakEven.horizonMonths;

            const toX = (month: number) =>
              padL + ((month - 1) / Math.max(1, horizon - 1)) * plotW;
            const toY = (cost: number) =>
              padT + plotH - (cost / maxBreakEvenCost) * plotH;

            const cloudPts = estimate.breakEven.series
              .map((p) => `${toX(p.month)},${toY(p.cloudCumulative)}`)
              .join(" ");
            const onPremPts = estimate.breakEven.series
              .map((p) => `${toX(p.month)},${toY(p.onPremiseCumulative)}`)
              .join(" ");

            const bePoint =
              estimate.breakEven.breakEvenMonth !== null
                ? estimate.breakEven.series.find(
                    (p) => p.month === estimate.breakEven.breakEvenMonth
                  ) ?? null
                : null;

            return (
              <svg
                viewBox={`0 0 ${w} ${h}`}
                className="h-auto w-full min-w-[540px]"
                role="img"
                aria-label="1 to 48 month cumulative cloud versus on-premise break-even chart"
              >
                {/* Y-axis gridlines */}
                {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
                  const val = maxBreakEvenCost * frac;
                  const yPos = toY(val);
                  return (
                    <g key={frac}>
                      <line
                        x1={padL}
                        y1={yPos}
                        x2={w - padR}
                        y2={yPos}
                        stroke="#e2e8f0"
                        strokeWidth={1}
                      />
                      <text
                        x={padL - 8}
                        y={yPos + 3}
                        textAnchor="end"
                        fontSize="10"
                        fill="#64748b"
                      >
                        {formatCompactInr(val)}
                      </text>
                    </g>
                  );
                })}

                {/* X-axis month markers */}
                {[1, 12, 24, 36, 48].map((m) => (
                  <g key={m}>
                    <line
                      x1={toX(m)}
                      y1={padT}
                      x2={toX(m)}
                      y2={padT + plotH}
                      stroke="#f1f5f9"
                      strokeWidth={1}
                    />
                    <text
                      x={toX(m)}
                      y={h - 8}
                      textAnchor="middle"
                      fontSize="10"
                      fill="#64748b"
                    >
                      Mo {m}
                    </text>
                  </g>
                ))}

                {/* Cloud Cumulative Line */}
                <polyline
                  fill="none"
                  stroke="#4f46e5"
                  strokeWidth={2.5}
                  points={cloudPts}
                />

                {/* On-Premise Cumulative Line */}
                <polyline
                  fill="none"
                  stroke="#e11d48"
                  strokeWidth={2.5}
                  points={onPremPts}
                />

                {/* Break-Even Vertical Marker & Dot */}
                {bePoint && (
                  <g>
                    <line
                      x1={toX(bePoint.month)}
                      y1={padT}
                      x2={toX(bePoint.month)}
                      y2={padT + plotH}
                      stroke="#d97706"
                      strokeWidth={1.5}
                      strokeDasharray="4 3"
                    />
                    <circle
                      cx={toX(bePoint.month)}
                      cy={toY(bePoint.onPremiseCumulative)}
                      r={5}
                      fill="#d97706"
                      stroke="#ffffff"
                      strokeWidth={1.5}
                    />
                    <rect
                      x={Math.min(w - 150, Math.max(padL, toX(bePoint.month) - 55))}
                      y={padT + 2}
                      width={116}
                      height={20}
                      rx={4}
                      fill="#fef3c7"
                      stroke="#f59e0b"
                    />
                    <text
                      x={Math.min(w - 92, Math.max(padL + 58, toX(bePoint.month) + 3))}
                      y={padT + 15}
                      textAnchor="middle"
                      fontSize="10"
                      fontWeight="700"
                      fill="#92400e"
                    >
                      Break-Even: Mo {bePoint.month}
                    </text>
                  </g>
                )}
              </svg>
            );
          })()}
        </div>

        {/* Milestone TCO Summary Strip */}
        <div className="mt-4 grid gap-3 sm:grid-cols-4">
          {[1, 12, 24, 48].map((month) => {
            const pt = estimate.breakEven.series.find(
              (p) => p.month === month
            );
            if (!pt) return null;
            const cloudCheaper = pt.cloudCumulative < pt.onPremiseCumulative;
            return (
              <div
                key={month}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs"
              >
                <div className="flex items-center justify-between font-bold text-slate-800">
                  <span>Month {month}</span>
                  <span
                    className={
                      cloudCheaper ? "text-indigo-700" : "text-rose-700"
                    }
                  >
                    {cloudCheaper ? "Cloud cheaper" : "On-Prem cheaper"}
                  </span>
                </div>
                <div className="mt-1.5 space-y-0.5 tabular-nums text-slate-600">
                  <div className="flex justify-between">
                    <span>Cloud:</span>
                    <span className="font-semibold text-slate-900">
                      {formatInr(pt.cloudCumulative)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>On-Premise:</span>
                    <span className="font-semibold text-slate-900">
                      {formatInr(pt.onPremiseCumulative)}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Footer Rate-Card Hint */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs text-slate-500">
        <span className="inline-flex items-center gap-1.5">
          <HardDrive className="h-3.5 w-3.5 text-slate-400" />
          Target Utilisation: {SYSTEM_PARAMS.targetUtilisation * 100}% · Min
          Instances: {SYSTEM_PARAMS.minimumInstances} · Scale-Up Delay:{" "}
          {SYSTEM_PARAMS.scaleUpDelayHours} hr
        </span>
        <span>All monetary figures in simulated ABES Cloud INR (₹).</span>
      </div>
    </div>
  );
}
