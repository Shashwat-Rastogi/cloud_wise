"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { EngineeringVerdictPanel } from "@/components/verdict/EngineeringVerdictPanel";
import { buildEngineeringVerdict } from "@/lib/engineering-verdict";
import type {
  EngineeringVerdictReport,
  SecurityEvidenceInput,
} from "@/lib/intelligence-types";
import { DEFAULT_SECURITY_EVIDENCE } from "@/lib/security-sentinel";
import type { WorkloadInput } from "@/lib/types";
import {
  getDefaultCloudWiseWorkload,
  loadActiveScenarioId,
  loadActiveSecurityEvidence,
  loadActiveWorkload,
  saveActiveWorkload,
} from "@/lib/workload-sync";

interface ScenarioSummaryOption {
  id: string;
  name: string;
  serviceModel: string;
  deploymentModel: string;
}

function VerdictPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const scenarioParam = searchParams.get("scenario");

  const [workload, setWorkload] = useState<Required<WorkloadInput>>(() =>
    getDefaultCloudWiseWorkload()
  );
  const [evidence, setEvidence] = useState<SecurityEvidenceInput>(() => ({
    ...DEFAULT_SECURITY_EVIDENCE,
  }));
  const [scenarioId, setScenarioId] = useState<string | undefined>(undefined);
  const [persistedVerdict, setPersistedVerdict] =
    useState<EngineeringVerdictReport | null>(null);
  const [isOutdated, setIsOutdated] = useState(false);
  const [loadingPersisted, setLoadingPersisted] = useState(false);
  const [scenariosList, setScenariosList] = useState<ScenarioSummaryOption[]>(
    []
  );
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/scenarios")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { scenarios?: ScenarioSummaryOption[] } | null) => {
        if (data?.scenarios) setScenariosList(data.scenarios);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const activeW = loadActiveWorkload();
    const activeEv = loadActiveSecurityEvidence();
    const activeId = scenarioParam || loadActiveScenarioId();
    setWorkload(activeW);
    setEvidence(activeEv);

    if (!scenarioParam) {
      setPersistedVerdict(null);
      setScenarioId(activeId);
      setIsOutdated(false);
      return;
    }

    setLoadingPersisted(true);
    fetch(`/api/scenario/${encodeURIComponent(scenarioParam)}/verdict`)
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as {
          scenarioId: string;
          verdict: EngineeringVerdictReport;
          outdated: boolean;
        };
      })
      .then((data) => {
        if (data?.verdict) {
          setPersistedVerdict(data.verdict);
          setScenarioId(data.scenarioId);
          setIsOutdated(Boolean(data.outdated));
        }
      })
      .catch(() => {})
      .finally(() => setLoadingPersisted(false));
  }, [scenarioParam]);

  const liveVerdict = useMemo(
    () =>
      buildEngineeringVerdict(workload, {
        scenarioId,
        securityEvidence: evidence,
      }),
    [workload, scenarioId, evidence]
  );

  const displayedVerdict = persistedVerdict ?? liveVerdict;
  const activeSavedId = loadActiveScenarioId();
  const effectiveOutdated =
    isOutdated ||
    Boolean(
      persistedVerdict &&
        scenarioParam &&
        activeSavedId === scenarioParam &&
        persistedVerdict.workloadFingerprint !== liveVerdict.workloadFingerprint
    );

  const handleSaveSnapshot = async () => {
    setSaving(true);
    setSaveMessage(null);
    try {
      const res = await fetch("/api/scenarios", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: workload.name,
          workload,
          securityEvidence: evidence,
        }),
      });
      const data = (await res.json()) as { id?: string; error?: string };
      if (res.ok && data.id) {
        saveActiveWorkload(workload, data.id);
        setScenarioId(data.id);
        setPersistedVerdict(null);
        setSaveMessage(`Saved reproducible verdict snapshot (ID: ${data.id}).`);
        router.replace(`/verdict?scenario=${data.id}`, { scroll: false });
      } else {
        setSaveMessage(data.error ?? "Failed to save scenario verdict.");
      }
    } catch {
      setSaveMessage("Network error while saving scenario.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-10 sm:px-6 lg:px-8">
      {/* Top Scenario Switcher Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E7E4DE] pb-4">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-mono text-[10.5px] uppercase tracking-wider text-[#747783]">
            Source:
          </span>
          <button
            type="button"
            onClick={() => router.push("/verdict")}
            className={`rounded-full border px-3 py-1 font-semibold transition-colors ${
              !scenarioParam
                ? "border-[#202332] bg-[#202332] text-[#F6F3ED]"
                : "border-[#E7E4DE] bg-[#FBF9F5] text-[#202332]"
            }`}
          >
            Live Active Workload ({workload.name})
          </button>
          {scenariosList.length > 0 && (
            <select
              aria-label="Load saved scenario verdict"
              value={scenarioParam ?? ""}
              onChange={(e) => {
                if (e.target.value) {
                  router.push(`/verdict?scenario=${e.target.value}`);
                } else {
                  router.push("/verdict");
                }
              }}
              className="rounded-full border border-[#E7E4DE] bg-[#FBF9F5] px-3.5 py-1 text-xs font-medium text-[#202332]"
            >
              <option value="">Select saved scenario...</option>
              {scenariosList.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.serviceModel}/{s.deploymentModel})
                </option>
              ))}
            </select>
          )}
        </div>

        <Link
          href="/compare"
          className="font-mono text-[11px] font-semibold text-[#B97A58] hover:underline"
        >
          Compare Saved Scenarios →
        </Link>
      </div>

      {saveMessage && (
        <div className="rounded-xl border border-[#91A697]/60 bg-[#91A697]/15 px-4 py-2.5 font-mono text-xs text-[#2F4A36]">
          {saveMessage}
        </div>
      )}

      {loadingPersisted ? (
        <div className="cw-card flex items-center justify-center gap-2 rounded-2xl p-12 text-sm text-[#747783]">
          <Loader2 className="h-4 w-4 animate-spin text-[#B97A58]" />
          Loading reproducible Engineering Verdict...
        </div>
      ) : (
        <EngineeringVerdictPanel
          verdict={displayedVerdict}
          isOutdated={effectiveOutdated}
          onSaveSnapshot={handleSaveSnapshot}
          savingSnapshot={saving}
        />
      )}
    </div>
  );
}

export default function VerdictPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl px-4 py-12 font-mono text-xs text-[#747783]">
          Generating Engineering Verdict...
        </div>
      }
    >
      <VerdictPageInner />
    </Suspense>
  );
}
