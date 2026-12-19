"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArchitectureBlueprintPanel } from "@/components/intelligence/ArchitectureBlueprintPanel";
import { DecisionDnaPanel } from "@/components/intelligence/DecisionDnaPanel";
import { FinOpsPanel } from "@/components/intelligence/FinOpsPanel";
import { SecuritySentinelPanel } from "@/components/intelligence/SecuritySentinelPanel";
import type { SecurityEvidenceInput } from "@/lib/intelligence-types";
import { DEFAULT_SECURITY_EVIDENCE } from "@/lib/security-sentinel";
import type { WorkloadInput } from "@/lib/types";
import {
  getDefaultCloudWiseWorkload,
  loadActiveSecurityEvidence,
  loadActiveWorkload,
  saveActiveSecurityEvidence,
} from "@/lib/workload-sync";

type IntelligenceTab = "dna" | "finops" | "security" | "blueprint";

function IntelligenceInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawTab = searchParams.get("tab");
  const activeTab: IntelligenceTab =
    rawTab === "finops" || rawTab === "security" || rawTab === "blueprint"
      ? rawTab
      : "dna";

  const [workload, setWorkload] = useState<Required<WorkloadInput>>(() =>
    getDefaultCloudWiseWorkload()
  );
  const [evidence, setEvidence] = useState<SecurityEvidenceInput>(() => ({
    ...DEFAULT_SECURITY_EVIDENCE,
  }));

  useEffect(() => {
    setWorkload(loadActiveWorkload());
    setEvidence(loadActiveSecurityEvidence());
  }, []);

  const handleEvidenceChange = (next: SecurityEvidenceInput) => {
    setEvidence(next);
    saveActiveSecurityEvidence(next);
  };

  const setTab = (tab: IntelligenceTab) => {
    router.replace(`/intelligence?tab=${tab}`, { scroll: false });
  };

  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-10 sm:px-6 lg:px-8">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E7E4DE] pb-6">
        <div>
          <p className="font-mono text-[11px] font-medium uppercase tracking-[0.18em] text-[#B97A58]">
            CLOUDWISE 2.0 · INTELLIGENCE SUITE
          </p>
          <h1 className="mt-1.5 font-serif text-4xl leading-none tracking-tight text-[#202332] sm:text-5xl">
            Architecture, FinOps &amp; Security Intelligence
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-[#747783]">
            Auditing active workload{" "}
            <strong className="font-semibold text-[#202332]">
              {workload.name}
            </strong>{" "}
            across Decision DNA, FinOps unit economics, Security Sentinel, and
            dynamic Infrastructure Blueprints.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Intelligence modules"
          className="inline-flex flex-wrap gap-1.5 rounded-full border border-[#E7E4DE] bg-[#FBF9F5] p-1"
        >
          {[
            { id: "dna" as const, label: "Decision DNA" },
            { id: "finops" as const, label: "FinOps Intelligence" },
            { id: "security" as const, label: "Security Sentinel" },
            { id: "blueprint" as const, label: "Architecture Blueprint" },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => setTab(tab.id)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                activeTab === tab.id
                  ? "bg-[#202332] text-[#F6F3ED]"
                  : "text-[#747783] hover:text-[#202332]"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </header>

      {activeTab === "dna" && <DecisionDnaPanel baseWorkload={workload} />}
      {activeTab === "finops" && <FinOpsPanel baseWorkload={workload} />}
      {activeTab === "security" && (
        <SecuritySentinelPanel
          baseWorkload={workload}
          evidence={evidence}
          onChangeEvidence={handleEvidenceChange}
        />
      )}
      {activeTab === "blueprint" && (
        <ArchitectureBlueprintPanel
          baseWorkload={workload}
          securityEvidence={evidence}
        />
      )}
    </div>
  );
}

export default function IntelligencePage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl px-4 py-12 font-mono text-xs text-[#747783]">
          Loading Intelligence Suite...
        </div>
      }
    >
      <IntelligenceInner />
    </Suspense>
  );
}
