"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronDown,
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
import {
  ANALYSING_OPTIONS,
  getAnalysingOptionSpec,
  normalizeWorkload,
  resolveDefaultAnalysingOption,
  runEstimate,
  simulateElasticity,
} from "@/lib/cloudwise-engine";
import {
  compareRecommendedVsLowestFeasible,
  SCALE_MODEL_ASSUMPTIONS,
  SLA_BREACH_DISCLAIMER,
} from "@/lib/feasibility";
import { exportScenarioPdf } from "@/lib/pdf-export";
import type {
  AnalysingOptionKey,
  EstimateResponse,
  OnPremSizingMode,
  WorkloadInput,
} from "@/lib/types";
import { AnimatedNumber, Reveal } from "@/components/MotionPrimitives";
import { InfoTooltip } from "@/components/InfoTooltip";
import { TrafficCurveXAxis } from "@/components/TrafficCurveXAxis";
import { loadActiveWorkload, saveActiveWorkload } from "@/lib/workload-sync";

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
  const [hasManualAnalysing, setHasManualAnalysing] = useState<boolean>(() =>
    Boolean(initialWorkload?.analysingOption)
  );

  useEffect(() => {
    if (scenarioId) {
      saveActiveWorkload(workload, scenarioId);
      return;
    }
    const stored = loadActiveWorkload();
    setWorkload(stored);
    if (stored.analysingOption) {
      setHasManualAnalysing(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scenarioId]);

  const activeAnalysingOption = useMemo<AnalysingOptionKey>(() => {
    if (hasManualAnalysing && workload.analysingOption) {
      return workload.analysingOption;
    }
    const probe = runEstimate({ ...workload, analysingOption: undefined });
    return resolveDefaultAnalysingOption(
      probe.recommendation,
      probe.costs,
      workload.iaasSize
    );
  }, [hasManualAnalysing, workload]);

  const activeOptionSpec = useMemo(
    () => getAnalysingOptionSpec(activeAnalysingOption),
    [activeAnalysingOption]
  );

  const activeOnPremMode: OnPremSizingMode =
    workload.onPremSizingMode ?? "match-selected";
  const activeOnPremCustom = workload.onPremCustomServers ?? 1;

  const estimate = useMemo<EstimateResponse>(() => {
    if (
      !hasEdited &&
      initialEstimate &&
      initialEstimate.analysingOption === activeAnalysingOption &&
      initialEstimate.breakEven.sizingMode === activeOnPremMode
    ) {
      return initialEstimate;
    }
    return runEstimate(
      {
        ...workload,
        analysingOption: activeAnalysingOption,
        onPremSizingMode: activeOnPremMode,
        onPremCustomServers: activeOnPremCustom,
      },
      {
        analysingOption: activeAnalysingOption,
        onPremSizingMode: activeOnPremMode,
        onPremCustomServers: activeOnPremCustom,
      }
    );
  }, [
    hasEdited,
    initialEstimate,
    workload,
    activeAnalysingOption,
    activeOnPremMode,
    activeOnPremCustom,
  ]);

  const handleSelectAnalysingOption = (nextOpt: AnalysingOptionKey) => {
    setHasManualAnalysing(true);
    const nextSpec = getAnalysingOptionSpec(nextOpt);
    updateWorkload((prev) => ({
      ...prev,
      analysingOption: nextOpt,
      ...(nextSpec.isPaas ? {} : { iaasSize: nextSpec.iaasSize }),
    }));
  };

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

  const [yScale, setYScale] = useState<YAxisScaleOption>("auto");
  const chartContainerRef = useRef<HTMLDivElement | null>(null);
  const isPaintingRef = useRef(false);
  const [showHourlyDetail, setShowHourlyDetail] = useState(false);
  const [focusedHour, setFocusedHour] = useState(0);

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
    setWorkload((prev) => {
      const next = updater(prev);
      saveActiveWorkload(next, scenarioId);
      return next;
    });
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

  const adjustHourRps = (hour: number, delta: number) => {
    updateWorkload((prev) => {
      const nextHourly = [...prev.hourlyRps];
      nextHourly[hour] = clampNumber(
        nextHourly[hour] + delta,
        LIMITS.minRps,
        LIMITS.maxRps
      );
      return { ...prev, hourlyRps: nextHourly };
    });
  };

  const handleBarKeyDown = (
    hour: number,
    e: React.KeyboardEvent<HTMLDivElement>
  ) => {
    const step = e.shiftKey ? 50 : 10;
    if (e.key === "ArrowUp") {
      e.preventDefault();
      adjustHourRps(hour, step);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      adjustHourRps(hour, -step);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      const nextH = (hour + 1) % 24;
      setFocusedHour(nextH);
      const nextEl = chartContainerRef.current?.querySelector<HTMLElement>(
        `[data-hour-bar="${nextH}"]`
      );
      nextEl?.focus();
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      const prevH = (hour + 23) % 24;
      setFocusedHour(prevH);
      const prevEl = chartContainerRef.current?.querySelector<HTMLElement>(
        `[data-hour-bar="${prevH}"]`
      );
      prevEl?.focus();
    } else if (e.key === "Home") {
      e.preventDefault();
      setFocusedHour(0);
      chartContainerRef.current
        ?.querySelector<HTMLElement>('[data-hour-bar="0"]')
        ?.focus();
    } else if (e.key === "End") {
      e.preventDefault();
      setFocusedHour(23);
      chartContainerRef.current
        ?.querySelector<HTMLElement>('[data-hour-bar="23"]')
        ?.focus();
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
          workload: {
            ...workload,
            analysingOption: activeAnalysingOption,
            onPremSizingMode: activeOnPremMode,
            onPremCustomServers: activeOnPremCustom,
          },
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
      saveActiveWorkload(workload, data.id);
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

  const feasibility = useMemo(
    () => compareRecommendedVsLowestFeasible(estimate),
    [estimate]
  );

  const maxTotalCost = useMemo(() => {
    const infraCosts = estimate.costs
      .filter((c) => c.category !== "SaaS")
      .map((c) => c.totalMonthlyCost);
    return Math.max(...infraCosts, 1);
  }, [estimate.costs]);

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
    <div className="space-y-8">
      {/* Saved Scenario Context Banner (when viewing /scenario/[id]) */}
      {scenarioId && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#A39BC8]/60 bg-[#FBF9F5] px-5 py-3.5 text-sm text-[#202332]">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="rounded-full bg-[#202332] px-3 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#F6F3ED]">
              Saved Scenario
            </span>
            <span className="font-serif text-lg tracking-tight">
              {scenarioName ?? workload.name}
            </span>
            <span className="font-mono text-xs text-[#747783]">
              ID: {scenarioId}
            </span>
            {createdAt && (
              <span className="font-mono text-xs text-[#747783]">
                ·{" "}
                {new Date(createdAt).toLocaleString("en-IN", {
                  dateStyle: "medium",
                  timeStyle: "short",
                  timeZone: "UTC",
                })}{" "}
                UTC
              </span>
            )}
          </div>
          <div className="flex items-center gap-3 text-xs font-semibold">
            <Link
              href="/compare"
              className="text-[#B97A58] underline-offset-4 transition-colors hover:text-[#202332] hover:underline"
            >
              Compare with another →
            </Link>
            <Link
              href="/"
              className="rounded-full border border-[#E7E4DE] bg-[#F6F3ED] px-3.5 py-1.5 text-[#202332] transition-colors hover:border-[#202332] hover:bg-white"
            >
              New Advisor Session
            </Link>
          </div>
        </div>
      )}

      {/* 1. AI Plain-English Autofill Box + Save & Export */}
      <Reveal>
        <div className="grid gap-5 lg:grid-cols-12">
          <form
            onSubmit={handleAiAutofill}
            className="cw-card rounded-2xl p-5 lg:col-span-8"
          >
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="ai-workload-prompt"
                className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#202332]"
              >
                <Sparkles
                  className="h-3.5 w-3.5 text-[#B97A58]"
                  aria-hidden="true"
                />
                AI Plain-English Workload Autofill
              </label>
              <span className="font-mono text-[10px] uppercase tracking-wider text-[#747783]">
                Hugging Face / deterministic fallback
              </span>
            </div>
            <div className="flex flex-col gap-2.5 sm:flex-row">
              <input
                id="ai-workload-prompt"
                type="text"
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                placeholder='e.g. "Exam portal for 2,500 students, peak 600 req/s 9am-1pm, 90 GB storage, 300 GB data-out, needs OS control"'
                maxLength={1000}
                className="w-full rounded-xl border border-[#E7E4DE] bg-[#F6F3ED] px-4 py-2.5 text-sm text-[#202332] placeholder:text-[#747783]/70 transition-colors focus:border-[#A39BC8] focus:bg-white focus:outline-none"
              />
              <button
                type="submit"
                disabled={aiLoading}
                className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-[#202332] px-5 py-2.5 text-xs font-semibold uppercase tracking-wider text-[#F6F3ED] transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#2d3247] disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Sparkles className="h-3.5 w-3.5 text-[#B97A58]" />
                {aiLoading ? "Parsing..." : "Autofill"}
              </button>
            </div>
            {aiError && (
              <p className="mt-2 font-mono text-xs text-[#B97A58]">{aiError}</p>
            )}
            {aiStatus && (
              <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs text-[#747783]">
                <span
                  className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold ${
                    aiStatus.source === "huggingface"
                      ? "border-[#91A697]/60 bg-[#91A697]/18 text-[#2F4A36]"
                      : "border-[#E7E4DE] bg-[#EFECE4] text-[#202332]"
                  }`}
                >
                  source: {aiStatus.source}
                </span>
                <span>{aiStatus.notes}</span>
              </div>
            )}
          </form>

          {/* Save & Export Card */}
          <div className="cw-card flex flex-col justify-between rounded-2xl p-5 lg:col-span-4">
            <div>
              <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#202332]">
                Save &amp; Export Scenario
              </p>
              <p className="mt-1 text-xs text-[#747783]">
                Persist a shareable link or download an A4 report.
              </p>
            </div>
            <div className="mt-4 flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={handleSaveScenario}
                disabled={saving}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#B97A58] px-4 py-2.5 text-xs font-semibold text-[#FBF9F5] transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#a66b4b] disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Save className="h-3.5 w-3.5" />
                {saving ? "Saving..." : "Save Scenario"}
              </button>
              <button
                type="button"
                onClick={() => exportScenarioPdf(estimate, activeScenarioId)}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#E7E4DE] bg-[#F6F3ED] px-4 py-2.5 text-xs font-semibold text-[#202332] transition-all duration-200 hover:border-[#202332] hover:bg-white"
              >
                <FileDown className="h-3.5 w-3.5 text-[#5F578A]" />
                Export PDF
              </button>
            </div>
            {saveError && (
              <p className="mt-2 font-mono text-xs text-[#B97A58]">
                {saveError}
              </p>
            )}
          </div>
        </div>
      </Reveal>

      {/* Saved Confirmation Banner */}
      {savedRecord && (
        <div className="cw-animate-fade-in flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#91A697]/60 bg-[#91A697]/14 px-5 py-3.5 text-sm text-[#202332]">
          <div className="flex flex-wrap items-center gap-2.5">
            <CheckCircle2 className="h-4 w-4 text-[#3D5A45]" />
            <span className="font-semibold">Scenario saved!</span>
            <Link
              href={savedRecord.url}
              className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-[#2F4A36] underline underline-offset-4 hover:text-[#202332]"
            >
              {savedRecord.url}
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <button
            type="button"
            onClick={handleCopySavedUrl}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#91A697]/60 bg-[#FBF9F5] px-3.5 py-1 text-xs font-semibold text-[#202332] transition-colors hover:bg-white"
          >
            {copiedUrl ? (
              <>
                <Check className="h-3.5 w-3.5 text-[#3D5A45]" />
                Copied URL
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5 text-[#747783]" />
                Copy URL
              </>
            )}
          </button>
        </div>
      )}

      {/* 2. Workload Form + 24-Hour Traffic Curve Editor */}
      <Reveal delayMs={40}>
        <section className="cw-card min-w-0 rounded-2xl p-4 sm:p-6">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-[#E7E4DE] pb-5">
            <div>
              <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#747783]">
                01 / PARAMETERS &amp; TRAFFIC CURVE
              </span>
              <h2 className="mt-1 font-serif text-2xl tracking-tight text-[#202332] sm:text-3xl">
                1. Workload Profile &amp; 24-Hour Traffic Curve
              </h2>
              <p className="mt-0.5 text-xs text-[#747783]">
                Recommendations, rupee costs, elasticity metrics, and break-even
                projections update deterministically as you edit.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[10px] uppercase tracking-wider text-[#747783]">
                Presets:
              </span>
              {Object.entries(TRAFFIC_TEMPLATES).map(([key, tpl]) => (
                <button
                  key={key}
                  type="button"
                  title={tpl.description}
                  onClick={() => applyTemplate(key)}
                  className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-all duration-200 ${
                    workload.name === tpl.name
                      ? "border-[#202332] bg-[#202332] text-[#F6F3ED]"
                      : "border-[#E7E4DE] bg-[#F6F3ED] text-[#202332] hover:border-[#A39BC8] hover:bg-white"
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
                className="mb-1.5 block font-mono text-[10px] font-semibold uppercase tracking-wider text-[#747783]"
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
                className="w-full rounded-xl border border-[#E7E4DE] bg-[#F6F3ED] px-3.5 py-2.5 text-sm font-medium text-[#202332] transition-colors focus:border-[#A39BC8] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="workload-users"
                className="mb-1.5 block font-mono text-[10px] font-semibold uppercase tracking-wider text-[#747783]"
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
                className="w-full rounded-xl border border-[#E7E4DE] bg-[#F6F3ED] px-3.5 py-2.5 font-mono text-sm tabular-nums text-[#202332] transition-colors focus:border-[#A39BC8] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="workload-storage"
                className="mb-1.5 block font-mono text-[10px] font-semibold uppercase tracking-wider text-[#747783]"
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
                className="w-full rounded-xl border border-[#E7E4DE] bg-[#F6F3ED] px-3.5 py-2.5 font-mono text-sm tabular-nums text-[#202332] transition-colors focus:border-[#A39BC8] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="workload-dataout"
                className="mb-1.5 block font-mono text-[10px] font-semibold uppercase tracking-wider text-[#747783]"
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
                className="w-full rounded-xl border border-[#E7E4DE] bg-[#F6F3ED] px-3.5 py-2.5 font-mono text-sm tabular-nums text-[#202332] transition-colors focus:border-[#A39BC8] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          {/* IaaS Size Selector + Boolean Toggles */}
          <div className="mt-6 grid gap-5 lg:grid-cols-2">
            <div>
              <p className="mb-2.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#747783]">
                IaaS VM Size (used for Reserved, Elasticity &amp; Mixed Plan)
              </p>
              <div className="grid gap-2.5 sm:grid-cols-3">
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
                      className={`rounded-xl border p-3.5 text-left transition-all duration-200 ${
                        selected
                          ? "border-[#202332] bg-[#202332] text-[#F6F3ED]"
                          : "border-[#E7E4DE] bg-[#F6F3ED] text-[#202332] hover:border-[#A39BC8] hover:bg-white"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold">{vm.shortLabel}</span>
                        <span
                          className={`font-mono text-xs font-semibold ${
                            selected ? "text-[#B97A58]" : "text-[#B97A58]"
                          }`}
                        >
                          ₹{vm.pricePerHour}/hr
                        </span>
                      </div>
                      <p
                        className={`mt-1.5 font-mono text-[11px] ${
                          selected ? "text-[#F6F3ED]/75" : "text-[#747783]"
                        }`}
                      >
                        {vm.vcpu} vCPU · {vm.ramGb} GB
                      </p>
                      <p
                        className={`font-mono text-[10px] ${
                          selected ? "text-[#A39BC8]" : "text-[#747783]"
                        }`}
                      >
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
              <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[#E7E4DE] bg-[#F6F3ED] px-4 py-3 transition-colors hover:border-[#A39BC8] hover:bg-white">
                <div>
                  <p className="text-xs font-semibold text-[#202332]">
                    Needs OS-Level Control
                  </p>
                  <p className="text-[11px] text-[#747783]">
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
                  className="h-4 w-4 rounded border-[#E7E4DE] accent-[#202332]"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[#E7E4DE] bg-[#F6F3ED] px-4 py-3 transition-colors hover:border-[#A39BC8] hover:bg-white">
                <div>
                  <p className="text-xs font-semibold text-[#202332]">
                    Data Must Stay On-Campus
                  </p>
                  <p className="text-[11px] text-[#747783]">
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
                  className="h-4 w-4 rounded border-[#E7E4DE] accent-[#202332]"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[#91A697]/60 bg-[#91A697]/12 px-4 py-3 transition-colors hover:border-[#91A697] hover:bg-[#91A697]/18">
                <div>
                  <p className="text-xs font-semibold text-[#202332]">
                    Proactive +1 Standby Buffer
                  </p>
                  <p className="text-[11px] text-[#747783]">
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
                  className="h-4 w-4 rounded border-[#91A697] accent-[#3D5A45]"
                />
              </label>
            </div>
          </div>

          {/* Interactive 24-Hour Traffic Curve Editor */}
          <div className="mt-6 rounded-2xl border border-[#E7E4DE] bg-[#F6F3ED]/80 p-3 sm:p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-[#202332]">
                  24-Hour Traffic Curve Editor (req/s)
                </h3>
                <p className="text-xs text-[#747783]">
                  Click or drag smoothly across the bars to paint hourly RPS, or
                  edit exact numbers below. Peak:{" "}
                  <strong className="font-mono tabular-nums text-[#202332]">
                    {peakRps} req/s
                  </strong>
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
                <span className="text-[#747783]">Scale:</span>
                {(["auto", 300, 700, 1200] as YAxisScaleOption[]).map((opt) => (
                  <button
                    key={String(opt)}
                    type="button"
                    onClick={() => setYScale(opt)}
                    className={`rounded-full px-2.5 py-1 font-medium transition-colors ${
                      yScale === opt
                        ? "bg-[#202332] text-[#F6F3ED]"
                        : "border border-[#E7E4DE] bg-[#FBF9F5] text-[#747783] hover:border-[#A39BC8] hover:text-[#202332]"
                    }`}
                  >
                    {opt === "auto" ? `Auto (${yMax})` : `${opt} req/s`}
                  </button>
                ))}
              </div>
            </div>

            {/* Paintable Bar Container */}
            <div className="flex min-w-0 gap-2 sm:gap-2.5">
              <div className="flex h-44 shrink-0 flex-col justify-between py-1 text-right font-mono text-[10px] tabular-nums text-[#747783]">
                <span>{yMax}</span>
                <span>{Math.round(yMax * 0.5)}</span>
                <span>0</span>
              </div>

              <div className="min-w-0 flex-1">
                <div
                  ref={chartContainerRef}
                  role="group"
                  aria-label="24-hour traffic curve interactive painter"
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                  className="relative flex h-44 min-w-0 cursor-crosshair touch-none select-none items-end gap-0.5 rounded-xl border border-[#E7E4DE] bg-[#FBF9F5] p-1.5 sm:gap-1 sm:p-2.5"
                >
                  <div className="pointer-events-none absolute inset-x-1.5 top-1/2 border-t border-dashed border-[#E7E4DE] sm:inset-x-2.5" />
                  {workload.hourlyRps.map((rps, hour) => {
                    const heightPct = Math.min(100, Math.max(0, (rps / yMax) * 100));
                    const isBreach =
                      estimate.elasticity.slaBreachHours.includes(hour);
                    return (
                      <div
                        key={hour}
                        data-hour-bar={hour}
                        role="spinbutton"
                        tabIndex={hour === focusedHour ? 0 : -1}
                        aria-valuemin={LIMITS.minRps}
                        aria-valuemax={LIMITS.maxRps}
                        aria-valuenow={rps}
                        aria-label={`Hour ${hour}, ${rps} requests per second`}
                        onFocus={() => setFocusedHour(hour)}
                        onKeyDown={(e) => handleBarKeyDown(hour, e)}
                        className="flex h-full min-w-0 flex-1 flex-col items-center justify-end rounded-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-[#A39BC8]"
                      >
                        <div
                          style={{ height: `${heightPct}%` }}
                          className={`pointer-events-none w-full rounded-t-xs transition-all duration-75 ${
                            isBreach
                              ? "bg-[#B97A58]"
                              : rps > 0
                                ? "bg-[#202332]"
                                : "bg-[#E7E4DE]"
                          }`}
                        />
                      </div>
                    );
                  })}
                </div>

                <TrafficCurveXAxis
                  containerRef={chartContainerRef}
                  breachHours={estimate.elasticity.slaBreachHours}
                />
              </div>
            </div>

            {/* 24 Synchronized Numeric Inputs */}
            <div className="mt-3.5 grid grid-cols-4 gap-1.5 sm:grid-cols-6 md:grid-cols-8 lg:grid-cols-12">
              {workload.hourlyRps.map((rps, hour) => (
                <label
                  key={hour}
                  className="flex flex-col rounded-lg border border-[#E7E4DE] bg-[#FBF9F5] px-2 py-1.5 transition-colors focus-within:border-[#A39BC8]"
                >
                  <span className="font-mono text-[9px] uppercase text-[#747783]">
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
                    className="w-full bg-transparent font-mono text-xs font-semibold tabular-nums text-[#202332] focus:outline-none"
                  />
                </label>
              ))}
            </div>
          </div>
        </section>
      </Reveal>

      {/* 3. Editorial Midnight Ink Recommendation Banner */}
      <Reveal delayMs={60}>
        <section className="rounded-2xl border border-[#202332] bg-[#202332] p-6 text-[#F6F3ED] shadow-[0_18px_40px_-24px_rgba(32,35,50,0.45)] sm:p-7">
          <div className="flex flex-wrap items-start justify-between gap-5">
            <div className="flex-1 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#F6F3ED]/15 bg-[#F6F3ED]/[0.06] px-3 py-1 font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-[#A39BC8]">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  CloudWise Recommendation
                </span>
                <span className="rounded-full bg-[#A39BC8] px-3 py-0.5 font-mono text-[11px] font-semibold text-[#202332]">
                  {estimate.recommendation.serviceModel}
                </span>
                <span className="rounded-full bg-[#91A697] px-3 py-0.5 font-mono text-[11px] font-semibold text-[#202332]">
                  {estimate.recommendation.deploymentModel} Cloud
                </span>
              </div>

              <div className="flex flex-wrap items-baseline justify-between gap-4">
                <h2 className="font-serif text-3xl leading-snug tracking-tight text-[#F6F3ED] sm:text-4xl">
                  Recommended: {estimate.recommendation.serviceModel} on{" "}
                  {estimate.recommendation.deploymentModel} Cloud
                </h2>
                <div className="text-left sm:text-right">
                  <p className="font-serif text-3xl leading-none tracking-tight text-[#91A697] sm:text-4xl tabular-nums">
                    <AnimatedNumber
                      value={
                        feasibility.recommendedModelBenchmarkOption
                          .totalMonthlyCost
                      }
                      formatter={(v) => formatInr(Math.round(v))}
                    />
                    <span className="text-lg text-[#F6F3ED]/75">/mo</span>
                  </p>
                  <p className="mt-1 font-mono text-[10.5px] text-[#F6F3ED]/70">
                    {feasibility.recommendedModelBenchmarkOption.label}
                  </p>
                </div>
              </div>

              {!feasibility.sameOption &&
                (() => {
                  const lowOpt = feasibility.lowestCostFeasibleOption;
                  const lowAnalyseKey: AnalysingOptionKey | null =
                    lowOpt.id === "iaas-ondemand-small"
                      ? "iaas-small"
                      : lowOpt.id === "iaas-ondemand-medium"
                        ? "iaas-medium"
                        : lowOpt.id === "iaas-ondemand-large"
                          ? "iaas-large"
                          : lowOpt.id === "paas"
                            ? "paas"
                            : null;
                  const absDiff = Math.abs(feasibility.diffInr);
                  const absPct = Math.abs(feasibility.diffPercent);
                  return (
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#F6F3ED]/15 bg-[#191C29] px-4 py-3 text-xs">
                        <div>
                          <span className="font-mono text-[10px] uppercase tracking-wider text-[#91A697]">
                            Lowest-Cost Alternative:{" "}
                          </span>
                          <span className="font-semibold text-[#F6F3ED]">
                            {lowOpt.label}, {formatInr(lowOpt.totalMonthlyCost)}/mo
                          </span>
                          <span className="ml-1.5 font-mono text-[11px] text-[#91A697]">
                            ({formatInr(absDiff)}{" "}
                            {feasibility.diffInr >= 0 ? "cheaper" : "more"},{" "}
                            {absPct}%)
                          </span>
                        </div>
                        {lowAnalyseKey && (
                          <button
                            type="button"
                            onClick={() =>
                              handleSelectAnalysingOption(lowAnalyseKey)
                            }
                            className="shrink-0 rounded-full border border-[#91A697]/60 bg-[#91A697]/15 px-3 py-1 font-mono text-[10.5px] font-semibold text-[#91A697] transition-colors hover:bg-[#91A697] hover:text-[#191C29]"
                          >
                            Analyse this instead
                          </button>
                        )}
                      </div>

                      <div className="rounded-xl border border-[#B97A58]/40 bg-[#B97A58]/10 px-3.5 py-2.5 text-xs text-[#F6F3ED]/90">
                        <strong className="font-mono text-[10px] uppercase tracking-wider text-[#B97A58]">
                          Why Recommended ≠ Lowest Cost:{" "}
                        </strong>
                        {feasibility.whyRecommendedOverCheapest}
                      </div>
                    </div>
                  );
                })()}

              <ul className="space-y-1.5 pt-1 text-sm text-[#F6F3ED]/80">
                {estimate.recommendation.reasons.map((reason, idx) => (
                  <li key={idx} className="flex items-start gap-2.5">
                    <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#B97A58]" />
                    <span>{reason}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="flex flex-wrap gap-2">
              <Link
                href={activeScenarioId ? `/verdict?scenario=${activeScenarioId}` : "/verdict"}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#B97A58] px-4 py-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#FBF9F5] transition-all duration-200 hover:bg-[#c58563]"
              >
                <span>Engineering Verdict</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
              <Link
                href="/how-we-decide"
                className="group inline-flex shrink-0 items-center gap-2 rounded-full border border-[#F6F3ED]/20 bg-[#F6F3ED]/[0.06] px-4 py-2 font-mono text-[11px] font-medium uppercase tracking-wider text-[#F6F3ED] transition-all duration-200 hover:border-[#A39BC8] hover:bg-[#F6F3ED]/[0.12]"
              >
                <Info className="h-3.5 w-3.5" aria-hidden="true" />
                <span>How We Decide</span>
                <ArrowUpRight className="h-3.5 w-3.5 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
              </Link>
            </div>
          </div>
        </section>
      </Reveal>

      <div className="lg:sticky lg:top-16 lg:z-20">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E7E4DE] bg-[#FBF9F5]/95 px-4 py-3 shadow-xs backdrop-blur-xs sm:px-5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#747783]">
              Analysing:
            </span>
            <span className="rounded-full bg-[#202332] px-3 py-1 font-mono text-[11px] font-semibold text-[#F6F3ED]">
              {activeOptionSpec.chipLabel}
            </span>
            <span className="text-xs text-[#747783]">
              Applies across Elasticity, Mixed Plan, and Break-Even
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Select hosting option to analyse">
            {ANALYSING_OPTIONS.map((optKey) => {
              const spec = getAnalysingOptionSpec(optKey);
              const selected = activeAnalysingOption === optKey;
              return (
                <button
                  key={optKey}
                  type="button"
                  onClick={() => handleSelectAnalysingOption(optKey)}
                  aria-pressed={selected}
                  className={`rounded-full border px-3 py-1.5 font-mono text-[11px] font-medium transition-colors ${
                    selected
                      ? "border-[#202332] bg-[#202332] text-[#F6F3ED]"
                      : "border-[#E7E4DE] bg-[#F6F3ED] text-[#202332] hover:border-[#A39BC8] hover:bg-white"
                  }`}
                >
                  {spec.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 4. 30-Day Monthly Cost Comparison Table & Stacked SVG Bar Chart */}
      <Reveal delayMs={80}>
        <section className="cw-card rounded-2xl p-6">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-3 border-b border-[#E7E4DE] pb-4">
            <div>
              <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#747783]">
                02 / COST MATRIX
              </span>
              <h2 className="mt-1 flex items-center gap-2 font-serif text-2xl tracking-tight text-[#202332] sm:text-3xl">
                <Layers
                  className="h-5 w-5 text-[#A39BC8]"
                  aria-hidden="true"
                />
                2. 30-Day Monthly Cost Comparison (7 Options)
              </h2>
              <p className="mt-1 text-xs font-medium text-[#202332]">
                Cheapest feasible is{" "}
                {feasibility.lowestCostFeasibleOption.label} at{" "}
                {formatInr(
                  feasibility.lowestCostFeasibleOption.totalMonthlyCost
                )}
                /mo
                {!feasibility.sameOption
                  ? `. ${feasibility.recommendedModelBenchmarkOption.label} costs ${Math.abs(feasibility.diffPercent)}% ${feasibility.diffInr >= 0 ? "more" : "less"} while matching your architecture requirements.`
                  : " (aligns with recommended option)."}
              </p>
              <p className="mt-0.5 text-xs text-[#747783]">
                Compute, Storage (₹{ABES_RATE_CARD.storagePerGbMonth}/GB-mo), and
                Transfer (₹{ABES_RATE_CARD.dataTransferPerGb}/GB) calculated
                across 720 hrs/month.
              </p>
            </div>
            <div className="flex items-center gap-4 font-mono text-[11px] text-[#747783]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-[#202332]" />
                Compute
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-[#A39BC8]" />
                Storage
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-[#B97A58]" />
                Transfer
              </span>
            </div>
          </div>

          {/* Stacked Horizontal SVG Bar Chart */}
          <div className="mb-6 overflow-x-auto rounded-xl border border-[#E7E4DE] bg-[#F6F3ED]/75 p-4">
            <svg
              viewBox="0 0 760 250"
              className="h-auto w-full min-w-[560px]"
              role="img"
              aria-label="30-day monthly cost stacked bar chart comparing compute, storage, and transfer"
            >
              {estimate.costs.map((item, idx) => {
                const rowY = 14 + idx * 33;
                const barStartX = 250;
                const barMaxW = 365;
                const isSaasOutlier =
                  item.category === "SaaS" &&
                  item.totalMonthlyCost > maxTotalCost;
                const computeW = isSaasOutlier
                  ? barMaxW
                  : (item.computeCost / maxTotalCost) * barMaxW;
                const storageW = isSaasOutlier
                  ? 0
                  : (item.storageCost / maxTotalCost) * barMaxW;
                const transferW = isSaasOutlier
                  ? 0
                  : (item.transferCost / maxTotalCost) * barMaxW;
                const barEndX =
                  barStartX +
                  Math.min(barMaxW, computeW + storageW + transferW);
                const isCheapest = item.id === estimate.cheapestOptionId;
                const breakX = barStartX + barMaxW - 22;

                return (
                  <g key={item.id}>
                    <text
                      x={barStartX - 10}
                      y={rowY + 14}
                      textAnchor="end"
                      fontSize="11"
                      fontWeight={isCheapest ? "700" : "500"}
                      fill={isCheapest ? "#2F4A36" : "#202332"}
                    >
                      {item.label}
                    </text>
                    <rect
                      x={barStartX}
                      y={rowY + 2}
                      width={barMaxW}
                      height={18}
                      rx={4}
                      fill="#E7E4DE"
                      opacity={0.7}
                    />
                    <rect
                      x={barStartX}
                      y={rowY + 2}
                      width={Math.max(0, computeW)}
                      height={18}
                      rx={storageW + transferW === 0 ? 4 : 0}
                      fill={isSaasOutlier ? "#747783" : "#202332"}
                    >
                      <title>{`Compute: ${formatInr(item.computeCost)}`}</title>
                    </rect>
                    <rect
                      x={barStartX + computeW}
                      y={rowY + 2}
                      width={Math.max(0, storageW)}
                      height={18}
                      fill="#A39BC8"
                    >
                      <title>{`Storage: ${formatInr(item.storageCost)}`}</title>
                    </rect>
                    <rect
                      x={barStartX + computeW + storageW}
                      y={rowY + 2}
                      width={Math.max(0, transferW)}
                      height={18}
                      fill="#B97A58"
                    >
                      <title>{`Transfer: ${formatInr(item.transferCost)}`}</title>
                    </rect>
                    {isSaasOutlier && (
                      <g aria-hidden="true">
                        <rect
                          x={breakX}
                          y={rowY + 1}
                          width={9}
                          height={20}
                          fill="#F6F3ED"
                        />
                        <line
                          x1={breakX - 1}
                          y1={rowY + 21}
                          x2={breakX + 4}
                          y2={rowY + 1}
                          stroke="#202332"
                          strokeWidth={1.6}
                        />
                        <line
                          x1={breakX + 5}
                          y1={rowY + 21}
                          x2={breakX + 10}
                          y2={rowY + 1}
                          stroke="#202332"
                          strokeWidth={1.6}
                        />
                      </g>
                    )}
                    <text
                      x={barEndX + 10}
                      y={rowY + 15}
                      fontSize="11"
                      fontFamily="monospace"
                      fontWeight={isCheapest ? "700" : "600"}
                      fill={isCheapest ? "#2F4A36" : "#202332"}
                    >
                      {formatInr(item.totalMonthlyCost)}
                      {isSaasOutlier ? " (break)" : isCheapest ? " ★" : ""}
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
                <tr className="border-b border-[#E7E4DE] bg-[#EFECE4]/70 font-mono text-[11px] font-medium uppercase tracking-wider text-[#747783]">
                  <th className="px-4 py-3">Hosting Option</th>
                  <th className="px-4 py-3 text-right">Compute (₹)</th>
                  <th className="px-4 py-3 text-right">Storage (₹)</th>
                  <th className="px-4 py-3 text-right">Transfer (₹)</th>
                  <th className="px-4 py-3 text-right">Total / Mo</th>
                  <th className="px-4 py-3">Notes</th>
                </tr>
              </thead>
              {(() => {
                const renderCostRow = ({
                  option: row,
                  feasible,
                  infeasibleReasons,
                }: (typeof feasibility.assessedOptions)[number]) => {
                  const isLowestFeasible =
                    row.id === feasibility.lowestCostFeasibleOption.id;
                  const isRawCheapest = row.id === estimate.cheapestOptionId;
                  return (
                    <tr
                      key={row.id}
                      className={
                        isLowestFeasible
                          ? "bg-[#91A697]/15 font-medium text-[#202332]"
                          : !feasible
                            ? "bg-[#EFECE4]/40 text-[#747783]"
                            : row.category === "SaaS"
                              ? "bg-[#F6F3ED]/60"
                              : "transition-colors hover:bg-[#F6F3ED]/75"
                      }
                    >
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`font-semibold ${
                              feasible ? "text-[#202332]" : "text-[#747783]"
                            }`}
                          >
                            {row.label}
                          </span>
                          {isLowestFeasible && (
                            <span className="rounded-full border border-[#91A697]/60 bg-[#91A697] px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-[#202332]">
                              Lowest Feasible
                            </span>
                          )}
                          {!isLowestFeasible && isRawCheapest && (
                            <span className="rounded-full border border-[#E7E4DE] bg-[#EFECE4] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-[#747783]">
                              Raw Lowest
                            </span>
                          )}
                          {!feasible && (
                            <span
                              title={infeasibleReasons.join(" ")}
                              className="rounded-full border border-[#B97A58]/50 bg-[#B97A58]/12 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-[#8E5132]"
                            >
                              Constraint Excluded
                            </span>
                          )}
                        </div>
                        {!feasible && infeasibleReasons[0] && (
                          <p className="mt-0.5 text-[10.5px] text-[#8E5132]">
                            {infeasibleReasons[0]}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                        {formatInr(row.computeCost)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                        {formatInr(row.storageCost)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                        {formatInr(row.transferCost)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-sm font-semibold tabular-nums text-[#202332]">
                        {formatInr(row.totalMonthlyCost)}
                      </td>
                      <td className="px-4 py-3 text-xs text-[#747783]">
                        {row.notes}
                      </td>
                    </tr>
                  );
                };
                return (
                  <>
                    <tbody className="divide-y divide-[#E7E4DE]/70">
                      {feasibility.assessedOptions
                        .filter(({ option }) => option.category !== "SaaS")
                        .map(renderCostRow)}
                    </tbody>
                    <tbody className="divide-y divide-[#E7E4DE]/70 border-t-2 border-[#E7E4DE]">
                      <tr className="bg-[#EFECE4]/85">
                        <td
                          colSpan={6}
                          className="px-4 py-2 font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[#747783]"
                        >
                          Not directly comparable — SaaS is priced per user, not per workload
                        </td>
                      </tr>
                      {feasibility.assessedOptions
                        .filter(({ option }) => option.category === "SaaS")
                        .map(renderCostRow)}
                    </tbody>
                  </>
                );
              })()}
            </table>
          </div>
        </section>
      </Reveal>

      {/* 5. Elasticity Simulator + Mixed Plan Optimizer */}
      <Reveal delayMs={100}>
        <div className="grid gap-6 lg:grid-cols-3">
          {/* Elasticity Simulator */}
          <section className="cw-card min-w-0 rounded-2xl p-4 sm:p-6 lg:col-span-2">
            <div className="mb-4 flex flex-wrap items-start justify-between gap-2 border-b border-[#E7E4DE] pb-4">
              <div>
                <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#747783]">
                  03 / SCALING DYNAMICS
                </span>
                <h2 className="mt-1 flex items-center gap-2 font-serif text-2xl tracking-tight text-[#202332]">
                  <Activity
                    className="h-5 w-5 text-[#B97A58]"
                    aria-hidden="true"
                  />
                  3. 24-Hour Elasticity &amp; SLA Simulator
                </h2>
                <p className="mt-1 text-xs font-medium text-[#202332]">
                  {estimate.elasticity.moneySavedPerMonth >= 0
                    ? `Autoscaling saves ${formatInr(estimate.elasticity.moneySavedPerMonth)}/mo versus running peak capacity 24×7.`
                    : `Proactive +1 standby buffer adds ${formatInr(Math.abs(estimate.elasticity.moneySavedPerMonth))}/mo for extra headroom.`}
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <span className="rounded-full border border-[#A39BC8]/60 bg-[#A39BC8]/15 px-2.5 py-0.5 font-mono text-[10.5px] font-semibold text-[#202332]">
                    Analysing: {activeOptionSpec.chipLabel}
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[#747783]">
                    Effective 70%:{" "}
                    {estimate.elasticity.effectiveCapacityPerInstance} req/s
                    <InfoTooltip
                      label="Effective 70% capacity"
                      explanation="Usable per-instance request capacity after reserving a 30% CPU safety margin for smooth burst absorption."
                    />
                    · ₹{activeOptionSpec.pricePerHour}/hr · 1-hr scale-up delay
                    <InfoTooltip
                      label="Scale-up delay"
                      explanation="Newly requested instances require 1 simulated hour to provision before serving traffic; scale-down reduces capacity immediately when demand drops."
                    />
                    {workload.proactiveBuffer ? " + Proactive +1 Buffer" : ""}
                  </span>
                </div>
              </div>
            </div>

            {/* Summary KPI Strip */}
            <div className="mb-5 grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-[#E7E4DE] bg-[#F6F3ED] p-3.5">
                <p className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-[#747783]">
                  <span>
                    {estimate.elasticity.overProvisioningWastePercent >= 0
                      ? "Over-Provisioning Waste"
                      : "Standby Buffer Overhead"}
                  </span>
                  <InfoTooltip
                    label="Over-provisioning waste"
                    explanation="Percentage of daily fixed-peak instance hours eliminated by scaling dynamically to hourly demand rather than running peak 24x7."
                  />
                </p>
                <p
                  className={`mt-1 font-serif text-3xl leading-none tabular-nums ${
                    estimate.elasticity.overProvisioningWastePercent >= 0
                      ? "text-[#202332]"
                      : "text-[#B97A58]"
                  }`}
                >
                  <AnimatedNumber
                    value={estimate.elasticity.overProvisioningWastePercent}
                    formatter={(v) => `${v.toFixed(2).replace(/\.00$/, "")}%`}
                  />
                </p>
                <p className="mt-1.5 font-mono text-[10px] text-[#747783]">
                  {estimate.elasticity.totalDynamicInstanceHours} dynamic vs{" "}
                  {estimate.elasticity.totalFixedInstanceHours} fixed hrs/day
                </p>
              </div>

              <div className="rounded-xl border border-[#E7E4DE] bg-[#F6F3ED] p-3.5">
                <p className="font-mono text-[10px] uppercase tracking-wider text-[#747783]">
                  {estimate.elasticity.moneySavedPerMonth >= 0
                    ? "Monthly Elasticity Savings"
                    : "Net Standby Cost"}
                </p>
                <p
                  className={`mt-1 font-serif text-3xl leading-none tabular-nums ${
                    estimate.elasticity.moneySavedPerMonth >= 0
                      ? "text-[#3D5A45]"
                      : "text-[#B97A58]"
                  }`}
                >
                  <AnimatedNumber
                    value={Math.abs(estimate.elasticity.moneySavedPerMonth)}
                    formatter={(v) => `${formatInr(Math.round(v))}/mo`}
                  />
                </p>
                <p className="mt-1.5 font-mono text-[10px] text-[#747783]">
                  {estimate.elasticity.moneySavedPerMonth >= 0
                    ? "Saved vs running fixed peak 24×7"
                    : `(${formatInr(estimate.elasticity.moneySavedPerMonth)}/mo) for +1 buffer`}
                </p>
              </div>

              <div className="rounded-xl border border-[#E7E4DE] bg-[#F6F3ED] p-3.5">
                <p className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-[#747783]">
                  <span>Simulated Capacity-Related SLA Breach Hours</span>
                  <InfoTooltip
                    label="Simulated capacity-related SLA breach"
                    explanation="Hours where active capacity falls below calculated required demand due to provisioning lag; a modelled shortfall, not real latency or downtime."
                  />
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {estimate.elasticity.slaBreachHours.length === 0 ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#91A697]/60 bg-[#91A697]/20 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#2F4A36]">
                      <CheckCircle2 className="h-3.5 w-3.5" />0 Breach Hours
                    </span>
                  ) : (
                    estimate.elasticity.slaBreachHours.map((h) => (
                      <span
                        key={h}
                        className="inline-flex items-center gap-1 rounded-full border border-[#B97A58]/50 bg-[#B97A58]/15 px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-[#8E5132]"
                      >
                        <AlertTriangle className="h-3 w-3" />
                        {String(h).padStart(2, "0")}:00
                      </span>
                    ))
                  )}
                </div>
              </div>
            </div>

            {(() => {
              const breachRows = estimate.elasticity.hourly.filter(
                (r) => r.slaBreach
              );
              const worstRow = breachRows.reduce<(typeof breachRows)[number] | null>(
                (worst, cur) => {
                  const curPct = cur.rps > 0 ? cur.unservedRps / cur.rps : 0;
                  const worstPct =
                    worst && worst.rps > 0 ? worst.unservedRps / worst.rps : -1;
                  return curPct > worstPct ? cur : worst;
                },
                null
              );
              const worstPct =
                worstRow && worstRow.rps > 0
                  ? Math.round((worstRow.unservedRps / worstRow.rps) * 100)
                  : 0;
              const withBufferCount = simulateElasticity(
                { ...workload, proactiveBuffer: true },
                activeAnalysingOption
              ).totalSlaBreachHours;
              const hoursLabel = estimate.elasticity.slaBreachHours
                .map((h) => `${String(h).padStart(2, "0")}:00`)
                .join(", ");

              return (
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E7E4DE] bg-[#F6F3ED] px-4 py-3 text-xs">
                  <p className="font-medium text-[#202332]">
                    {breachRows.length > 0 && worstRow ? (
                      <>
                        Capacity falls short in{" "}
                        <strong>{breachRows.length} of 24 hours</strong> (
                        {hoursLabel}). Worst gap:{" "}
                        <strong className="text-[#8E5132]">
                          {worstPct}% at{" "}
                          {String(worstRow.hour).padStart(2, "0")}:00
                        </strong>
                        .
                      </>
                    ) : (
                      "Active capacity meets calculated demand across all 24 hours."
                    )}
                  </p>
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-[#91A697]/60 bg-[#FBF9F5] px-3 py-1 font-mono text-[10.5px] font-medium text-[#202332]">
                    <input
                      type="checkbox"
                      checked={workload.proactiveBuffer}
                      onChange={(e) =>
                        updateWorkload((prev) => ({
                          ...prev,
                          proactiveBuffer: e.target.checked,
                        }))
                      }
                      className="h-3.5 w-3.5 rounded border-[#91A697] accent-[#3D5A45]"
                    />
                    <span>Add +1 standby buffer</span>
                    <span className="rounded-full bg-[#91A697]/20 px-2 py-0.5 text-[#2F4A36]">
                      With buffer: {withBufferCount} of 24 hours
                    </span>
                  </label>
                </div>
              );
            })()}

            <div className="overflow-x-auto rounded-xl border border-[#E7E4DE] bg-[#F6F3ED]/75 p-4">
              <div className="mb-2.5 flex flex-wrap items-center gap-4 font-mono text-[11px] text-[#747783]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-0.5 w-4 bg-[#A39BC8]" />
                  Needed Instances
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-0.5 w-4 bg-[#91A697]" />
                  Active Instances (
                  {workload.proactiveBuffer ? "+1 buffer" : "1-hr delay"})
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-0.5 w-4 border-t-2 border-dashed border-[#747783]" />
                  Fixed Peak ({estimate.elasticity.fixedPeakInstances})
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-3 w-3 rounded-xs bg-[#B97A58]/30" />
                  Simulated Capacity-Related SLA Breach Hour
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
                    {/* Breach hour copper column highlights */}
                    {estimate.elasticity.hourly.map((row) =>
                      row.slaBreach ? (
                        <rect
                          key={`breach-${row.hour}`}
                          x={padL + row.hour * colW}
                          y={padT}
                          width={colW}
                          height={plotH}
                          fill="#B97A58"
                          opacity={0.22}
                        />
                      ) : null
                    )}

                    {/* Y-axis ticks */}
                    {[
                      0,
                      Math.ceil(maxElasticityInstances / 2),
                      maxElasticityInstances,
                    ].map((tick) => (
                      <g key={`ytick-${tick}`}>
                        <line
                          x1={padL}
                          y1={toY(tick)}
                          x2={w - padR}
                          y2={toY(tick)}
                          stroke="#E7E4DE"
                          strokeWidth={1}
                        />
                        <text
                          x={padL - 6}
                          y={toY(tick) + 3}
                          textAnchor="end"
                          fontSize="10"
                          fontFamily="monospace"
                          fill="#747783"
                        >
                          {tick}
                        </text>
                      </g>
                    ))}

                    {/* Fixed Peak dashed line */}
                    <line
                      x1={padL}
                      y1={fixedY}
                      x2={w - padR}
                      y2={fixedY}
                      stroke="#747783"
                      strokeWidth={1.5}
                      strokeDasharray="5 4"
                    />

                    {/* Needed Instances Line */}
                    <polyline
                      fill="none"
                      stroke="#5F578A"
                      strokeWidth={2.25}
                      points={neededPts}
                    />

                    {/* Active Instances Line */}
                    <polyline
                      fill="none"
                      stroke="#91A697"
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
                          fill={row.slaBreach ? "#B97A58" : "#5F578A"}
                        >
                          <title>{`Hour ${row.hour}: Req ${row.neededInstances}, Active ${row.activeInstances}, Pending ${Math.max(0, row.neededInstances - row.activeInstances)}, Eff Cap ${Math.round(row.activeInstances * estimate.elasticity.effectiveCapacityPerInstance)} req/s, Req RPS ${row.rps}${row.slaBreach ? ` (SIMULATED CAPACITY-RELATED SLA BREACH: -${row.unservedRps} req/s / ${row.rps > 0 ? Math.round((row.unservedRps / row.rps) * 100) : 0}% deficit)` : ""}`}</title>
                        </circle>
                        <circle
                          cx={toX(row.hour)}
                          cy={toY(row.activeInstances)}
                          r={2.5}
                          fill="#3D5A45"
                        />
                        <text
                          x={toX(row.hour)}
                          y={h - 8}
                          textAnchor="middle"
                          fontSize="9"
                          fontFamily="monospace"
                          fontWeight={row.slaBreach ? "700" : "400"}
                          fill={row.slaBreach ? "#B97A58" : "#747783"}
                        >
                          {String(row.hour).padStart(2, "0")}
                        </text>
                      </g>
                    ))}
                  </svg>
                );
              })()}
            </div>

            <div className="mt-4">
              <button
                type="button"
                onClick={() => setShowHourlyDetail((v) => !v)}
                aria-expanded={showHourlyDetail}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#E7E4DE] bg-[#F6F3ED] px-3.5 py-1.5 font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[#202332] transition-colors hover:border-[#A39BC8] hover:bg-white"
              >
                <span>
                  {showHourlyDetail ? "Hide hourly detail" : "Show hourly detail"}
                </span>
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform duration-200 ${
                    showHourlyDetail ? "rotate-180" : ""
                  }`}
                  aria-hidden="true"
                />
              </button>
              {showHourlyDetail && (
                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 md:grid-cols-6">
                  {estimate.elasticity.hourly.map((row) => {
                    const pending = Math.max(
                      0,
                      row.neededInstances - row.activeInstances
                    );
                    const effCap = Math.round(
                      row.activeInstances *
                        estimate.elasticity.effectiveCapacityPerInstance
                    );
                    const deficitPct =
                      row.rps > 0
                        ? Math.round((row.unservedRps / row.rps) * 100)
                        : 0;
                    return (
                      <div
                        key={row.hour}
                        className={`rounded-lg border px-2.5 py-2 font-mono text-[10px] tabular-nums transition-colors ${
                          row.slaBreach
                            ? "border-[#B97A58]/70 bg-[#B97A58]/12 text-[#202332]"
                            : "border-[#E7E4DE] bg-[#F6F3ED]/80 text-[#202332]"
                        }`}
                      >
                        <div className="flex items-center justify-between font-semibold">
                          <span>{String(row.hour).padStart(2, "0")}:00</span>
                          <span>
                            {row.activeInstances}/{row.neededInstances}
                          </span>
                        </div>
                        <div className="text-[9.5px] text-[#747783]">
                          {row.rps} / {effCap} req/s
                        </div>
                        {row.slaBreach ? (
                          <div className="mt-1 flex items-start gap-1 text-[9.5px] font-semibold text-[#8E5132]">
                            <AlertTriangle
                              className="mt-0.5 h-3 w-3 shrink-0"
                              aria-hidden="true"
                            />
                            <span>
                              {pending}{" "}
                              {pending === 1 ? "instance" : "instances"} starting
                              {" · "}
                              {deficitPct}% short
                            </span>
                          </div>
                        ) : (
                          <div className="mt-1 flex items-center gap-1 text-[9.5px] text-[#3D5A45]">
                            <CheckCircle2
                              className="h-3 w-3 shrink-0"
                              aria-hidden="true"
                            />
                            <span>Meets demand</span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="mt-3 space-y-2 rounded-lg border border-[#E7E4DE] bg-[#F6F3ED] px-3 py-2.5 text-[11px] leading-relaxed text-[#747783]">
              <p>
                <strong className="text-[#202332]">
                  SIMULATED CAPACITY-RELATED SLA BREACH:
                </strong>{" "}
                {SLA_BREACH_DISCLAIMER}
              </p>
              <p className="border-t border-[#E7E4DE] pt-1.5 text-[10.5px]">
                <strong className="text-[#202332]">
                  Scale-Up vs. Scale-Down Model:
                </strong>{" "}
                {SCALE_MODEL_ASSUMPTIONS.map(
                  (a) => `${a.label}: ${a.detail}`
                ).join(" ")}
              </p>
            </div>
          </section>

          {/* Mixed Plan Optimizer Card */}
          <section className="cw-card min-w-0 flex flex-col justify-between rounded-2xl p-4 sm:p-6">
            <div>
              <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#747783]">
                04 / HYBRID COMMITMENT
              </span>
              <h2 className="mt-1 flex items-center gap-2 font-serif text-2xl tracking-tight text-[#202332]">
                <Cpu
                  className="h-5 w-5 text-[#A39BC8]"
                  aria-hidden="true"
                />
                4. Mixed Plan Optimizer
              </h2>
              <p className="mt-1 text-xs font-medium text-[#202332]">
                {estimate.mixedPlan.available === false
                  ? `PaaS bills pay-as-you-go (${formatInr(estimate.mixedPlan.totalMonthlyCost)}/mo) with no reserved pricing option.`
                  : `Reserving ${estimate.mixedPlan.reservedBaseCount} ${estimate.mixedPlan.reservedBaseCount === 1 ? "instance" : "instances"} and bursting on-demand saves ${formatInr(estimate.mixedPlan.savingsVsPureOnDemand)}/mo versus pure on-demand.`}
              </p>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <span className="rounded-full border border-[#A39BC8]/60 bg-[#A39BC8]/15 px-2.5 py-0.5 font-mono text-[10.5px] font-semibold text-[#202332]">
                  Analysing: {activeOptionSpec.chipLabel}
                </span>
              </div>
              {estimate.mixedPlan.available === false ? (
                <div className="mt-4 space-y-4">
                  <div className="rounded-xl border border-[#B97A58]/45 bg-[#B97A58]/10 p-4 text-[#202332]">
                    <p className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[#8E5132]">
                      Not Applicable for PaaS
                    </p>
                    <p className="mt-1.5 text-sm font-semibold">
                      {estimate.mixedPlan.unavailableReason ??
                        "Reserved pricing not available for PaaS"}
                    </p>
                    <p className="mt-1 text-xs text-[#747783]">
                      PaaS scales pay-as-you-go at ₹{ABES_RATE_CARD.paas.pricePerHour}/hr
                      per 150 req/s instance without a 40% reserved commitment tier.
                      Select an IaaS VM option above to evaluate reserved + burst splits.
                    </p>
                  </div>
                  <dl className="space-y-2.5 text-xs">
                    <div className="flex items-center justify-between border-b border-[#E7E4DE] pb-2">
                      <dt className="text-[#747783]">Elastic PaaS Compute</dt>
                      <dd className="font-mono font-semibold tabular-nums text-[#202332]">
                        {formatInr(estimate.mixedPlan.onDemandBurstMonthlyCost)}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between border-b border-[#E7E4DE] pb-2">
                      <dt className="text-[#747783]">Storage + Transfer</dt>
                      <dd className="font-mono font-semibold tabular-nums text-[#202332]">
                        {formatInr(
                          estimate.mixedPlan.storageCost +
                            estimate.mixedPlan.transferCost
                        )}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between pt-1">
                      <dt className="font-semibold text-[#202332]">Total PaaS Monthly</dt>
                      <dd className="font-mono text-sm font-bold tabular-nums text-[#B97A58]">
                        {formatInr(estimate.mixedPlan.totalMonthlyCost)}/mo
                      </dd>
                    </div>
                  </dl>
                </div>
              ) : (
                <>
                  <p className="mt-1.5 text-xs text-[#747783]">
                    Optimal split of 40%-off Reserved base + On-Demand burst for{" "}
                    {activeOptionSpec.label}.
                  </p>

                  <div className="mt-4 rounded-xl border border-[#202332] bg-[#202332] p-4 text-[#F6F3ED]">
                    <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#A39BC8]">
                      Recommended Base Reservation
                    </p>
                    <p className="mt-1.5 font-serif text-3xl leading-none tabular-nums">
                      {estimate.mixedPlan.reservedBaseCount} Reserved Instance
                      {estimate.mixedPlan.reservedBaseCount === 1 ? "" : "s"}
                    </p>
                    <p className="mt-2 font-mono text-xs text-[#F6F3ED]/80">
                      Total Mixed Cost:{" "}
                      <strong className="text-[#91A697] tabular-nums">
                        {formatInr(estimate.mixedPlan.totalMonthlyCost)}/mo
                      </strong>
                    </p>
                  </div>

                  <dl className="mt-5 space-y-2.5 text-xs">
                    <div className="flex items-center justify-between border-b border-[#E7E4DE] pb-2">
                      <dt className="text-[#747783]">Reserved Base Compute</dt>
                      <dd className="font-mono font-semibold tabular-nums text-[#202332]">
                        {formatInr(estimate.mixedPlan.reservedMonthlyCost)}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between border-b border-[#E7E4DE] pb-2">
                      <dt className="text-[#747783]">On-Demand Burst Compute</dt>
                      <dd className="font-mono font-semibold tabular-nums text-[#202332]">
                        {formatInr(estimate.mixedPlan.onDemandBurstMonthlyCost)}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between border-b border-[#E7E4DE] pb-2">
                      <dt className="text-[#747783]">Storage + Transfer</dt>
                      <dd className="font-mono font-semibold tabular-nums text-[#202332]">
                        {formatInr(
                          estimate.mixedPlan.storageCost +
                            estimate.mixedPlan.transferCost
                        )}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between pt-1">
                      <dt className="font-semibold text-[#202332]">
                        Mixed Plan Total
                      </dt>
                      <dd className="font-mono text-sm font-bold tabular-nums text-[#B97A58]">
                        {formatInr(estimate.mixedPlan.totalMonthlyCost)}/mo
                      </dd>
                    </div>
                  </dl>
                </>
              )}
            </div>

            {estimate.mixedPlan.available !== false && (
              <div className="mt-5 space-y-2 rounded-xl border border-[#91A697]/60 bg-[#91A697]/14 p-3.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-[#202332]">
                    Savings vs Pure On-Demand
                  </span>
                  <span className="font-mono font-bold tabular-nums text-[#2F4A36]">
                    {formatInr(estimate.mixedPlan.savingsVsPureOnDemand)}/mo
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-medium text-[#202332]">
                    Savings vs Pure Reserved
                  </span>
                  <span className="font-mono font-bold tabular-nums text-[#2F4A36]">
                    {formatInr(estimate.mixedPlan.savingsVsPureReserved)}/mo
                  </span>
                </div>
              </div>
            )}
          </section>
        </div>
      </Reveal>

      {/* 6. 1–48 Month Break-Even Chart */}
      <Reveal delayMs={120}>
        <section className="cw-card rounded-2xl p-6">
          <div className="mb-5 flex flex-wrap items-start justify-between gap-3 border-b border-[#E7E4DE] pb-4">
            <div>
              <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#747783]">
                05 / LONG-TERM HORIZON
              </span>
              <h2 className="mt-1 flex items-center gap-2 font-serif text-2xl tracking-tight text-[#202332] sm:text-3xl">
                <TrendingDown
                  className="h-5 w-5 text-[#B97A58]"
                  aria-hidden="true"
                />
                5. 1–48 Month Cloud vs On-Premise Break-Even Analysis
              </h2>
              <p className="mt-1 text-xs font-medium text-[#202332]">
                {estimate.breakEven.breakEvenMonth !== null
                  ? `On-prem breaks even at month ${estimate.breakEven.breakEvenMonth} for this workload.`
                  : "Cloud stays cheaper over 48 months for this workload."}
              </p>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <span className="rounded-full border border-[#A39BC8]/60 bg-[#A39BC8]/15 px-2.5 py-0.5 font-mono text-[10.5px] font-semibold text-[#202332]">
                  Analysing: {activeOptionSpec.chipLabel}
                </span>
                <span className="text-xs text-[#747783]">
                  Cumulative TCO comparing {estimate.breakEven.cloudOptionLabel}{" "}
                  against On-Premise CapEx (₹2,40,000/server + ₹3,000/mo upkeep).
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div
                className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 font-mono text-xs font-semibold ${
                  estimate.breakEven.breakEvenMonth !== null
                    ? "border-[#B97A58]/50 bg-[#B97A58]/14 text-[#8E5132]"
                    : "border-[#91A697]/60 bg-[#91A697]/16 text-[#2F4A36]"
                }`}
              >
                <Server className="h-4 w-4" />
                {estimate.breakEven.breakEvenMonth !== null
                  ? `Break-Even at Month ${estimate.breakEven.breakEvenMonth}`
                  : `Cloud stays cheaper for all ${estimate.breakEven.horizonMonths} months (${estimate.breakEven.serversUsed ?? 1} on-prem server${(estimate.breakEven.serversUsed ?? 1) === 1 ? "" : "s"})`}
              </div>
            </div>
          </div>

          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E7E4DE] bg-[#F6F3ED] px-4 py-3 text-xs">
            <div className="space-y-0.5">
              <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#747783]">
                On-Premise Baseline Assumption
              </p>
              <p className="font-medium text-[#202332]">
                {estimate.breakEven.sizingAssumptionText}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[10px] uppercase tracking-wider text-[#747783]">
                On-prem sizing:
              </span>
              {(
                [
                  { id: "match-selected", label: "Match selected option" },
                  { id: "match-peak", label: "Match peak demand" },
                  { id: "custom", label: "Custom server count" },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() =>
                    updateWorkload((prev) => ({
                      ...prev,
                      onPremSizingMode: m.id,
                    }))
                  }
                  aria-pressed={activeOnPremMode === m.id}
                  className={`rounded-full border px-3 py-1 font-mono text-[10.5px] font-medium transition-colors ${
                    activeOnPremMode === m.id
                      ? "border-[#202332] bg-[#202332] text-[#F6F3ED]"
                      : "border-[#E7E4DE] bg-[#FBF9F5] text-[#202332] hover:border-[#A39BC8]"
                  }`}
                >
                  {m.label}
                </button>
              ))}
              {activeOnPremMode === "custom" && (
                <label className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[#202332]">
                  <span>Servers:</span>
                  <input
                    type="number"
                    min={1}
                    max={1000}
                    value={activeOnPremCustom}
                    onChange={(e) =>
                      updateWorkload((prev) => ({
                        ...prev,
                        onPremCustomServers: clampNumber(
                          Number(e.target.value),
                          1,
                          1000
                        ),
                      }))
                    }
                    className="w-16 rounded-lg border border-[#E7E4DE] bg-white px-2 py-1 text-center font-mono text-xs tabular-nums"
                  />
                </label>
              )}
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-[#E7E4DE] bg-[#F6F3ED]/75 p-4">
            <div className="mb-2.5 flex flex-wrap items-center gap-4 font-mono text-[11px] text-[#747783]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-0.5 w-4 bg-[#202332]" />
                Cloud Cumulative ({estimate.breakEven.cloudOptionLabel})
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-0.5 w-4 bg-[#B97A58]" />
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
                          stroke="#E7E4DE"
                          strokeWidth={1}
                        />
                        <text
                          x={padL - 8}
                          y={yPos + 3}
                          textAnchor="end"
                          fontSize="10"
                          fontFamily="monospace"
                          fill="#747783"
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
                        stroke="#EFECE4"
                        strokeWidth={1}
                      />
                      <text
                        x={toX(m)}
                        y={h - 8}
                        textAnchor="middle"
                        fontSize="10"
                        fontFamily="monospace"
                        fill="#747783"
                      >
                        Mo {m}
                      </text>
                    </g>
                  ))}

                  {/* Cloud Cumulative Line */}
                  <polyline
                    fill="none"
                    stroke="#202332"
                    strokeWidth={2.5}
                    points={cloudPts}
                  />

                  {/* On-Premise Cumulative Line */}
                  <polyline
                    fill="none"
                    stroke="#B97A58"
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
                        stroke="#91A697"
                        strokeWidth={1.75}
                        strokeDasharray="4 3"
                      />
                      <circle
                        cx={toX(bePoint.month)}
                        cy={toY(bePoint.onPremiseCumulative)}
                        r={5}
                        fill="#91A697"
                        stroke="#202332"
                        strokeWidth={1.5}
                      />
                      <rect
                        x={Math.min(
                          w - 150,
                          Math.max(padL, toX(bePoint.month) - 55)
                        )}
                        y={padT + 2}
                        width={122}
                        height={20}
                        rx={4}
                        fill="#202332"
                      />
                      <text
                        x={Math.min(
                          w - 89,
                          Math.max(padL + 61, toX(bePoint.month) + 6)
                        )}
                        y={padT + 15}
                        textAnchor="middle"
                        fontSize="10"
                        fontFamily="monospace"
                        fontWeight="600"
                        fill="#F6F3ED"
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
                  className="rounded-xl border border-[#E7E4DE] bg-[#F6F3ED] p-3.5 text-xs"
                >
                  <div className="flex items-center justify-between font-mono font-semibold text-[#202332]">
                    <span>Month {month}</span>
                    <span
                      className={
                        cloudCheaper ? "text-[#3D5A45]" : "text-[#B97A58]"
                      }
                    >
                      {cloudCheaper ? "Cloud cheaper" : "On-Prem cheaper"}
                    </span>
                  </div>
                  <div className="mt-2 space-y-1 font-mono text-[11px] tabular-nums text-[#747783]">
                    <div className="flex justify-between">
                      <span>Cloud:</span>
                      <span className="font-semibold text-[#202332]">
                        {formatInr(pt.cloudCumulative)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>On-Premise:</span>
                      <span className="font-semibold text-[#202332]">
                        {formatInr(pt.onPremiseCumulative)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {estimate.breakEven.sensitivity && (
            <div className="mt-4 rounded-xl border border-[#E7E4DE] bg-[#F6F3ED]/75 p-3.5">
              <p className="mb-2 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#747783]">
                Break-Even Traffic Sensitivity (Selected Baseline &amp; Sizing)
              </p>
              <div className="grid gap-2.5 sm:grid-cols-3">
                {estimate.breakEven.sensitivity.map((s) => (
                  <div
                    key={s.multiplier}
                    className="flex items-center justify-between rounded-lg border border-[#E7E4DE] bg-[#FBF9F5] px-3 py-2 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-[#202332]">{s.label}</p>
                      <p className="font-mono text-[10px] text-[#747783]">
                        {s.peakRps} req/s peak · {s.serversUsed} on-prem{" "}
                        {s.serversUsed === 1 ? "server" : "servers"}
                      </p>
                    </div>
                    <span
                      className={`font-mono text-[11px] font-semibold ${
                        s.breakEvenMonth !== null
                          ? "text-[#8E5132]"
                          : "text-[#2F4A36]"
                      }`}
                    >
                      {s.breakEvenMonth !== null
                        ? `Month ${s.breakEvenMonth}`
                        : "Cloud cheaper (48 mo)"}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </Reveal>

      {/* Footer Rate-Card Hint */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E7E4DE] bg-[#FBF9F5] px-4 py-3 font-mono text-[11px] text-[#747783]">
        <span className="inline-flex items-center gap-2">
          <HardDrive className="h-3.5 w-3.5 text-[#A39BC8]" />
          Target Utilisation: {SYSTEM_PARAMS.targetUtilisation * 100}% · Min
          Instances: {SYSTEM_PARAMS.minimumInstances} · Scale-Up Delay:{" "}
          {SYSTEM_PARAMS.scaleUpDelayHours} hr
        </span>
        <span>All monetary figures in simulated ABES Cloud INR (₹).</span>
      </div>
    </div>
  );
}
