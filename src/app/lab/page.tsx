"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { BlastLabPanel } from "@/components/labs/BlastLabPanel";
import { CampusPulsePanel } from "@/components/labs/CampusPulsePanel";
import { WhatIfExplorerPanel } from "@/components/labs/WhatIfExplorerPanel";
import { normalizeWorkload } from "@/lib/cloudwise-engine";
import type { WorkloadInput } from "@/lib/types";
import {
  getDefaultCloudWiseWorkload,
  loadActiveWorkload,
  saveActiveWorkload,
} from "@/lib/workload-sync";

type LabTab = "blast" | "pulse" | "whatif";

function EngineeringLabInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawTab = searchParams.get("tab");
  const initialHourParam = searchParams.get("hour");
  const parsedHour =
    initialHourParam !== null && !Number.isNaN(Number(initialHourParam))
      ? Number(initialHourParam)
      : null;

  const activeTab: LabTab =
    rawTab === "pulse" || rawTab === "whatif" ? rawTab : "blast";

  const [workload, setWorkload] = useState<Required<WorkloadInput>>(() =>
    getDefaultCloudWiseWorkload()
  );

  useEffect(() => {
    setWorkload(loadActiveWorkload());
  }, []);

  const setTab = (tab: LabTab) => {
    router.replace(`/lab?tab=${tab}`, { scroll: false });
  };

  const handleApplyCurveToAdvisor = (hourlyRps: number[], name: string) => {
    const next = normalizeWorkload({
      ...workload,
      name,
      hourlyRps,
    });
    setWorkload(next);
    saveActiveWorkload(next, "");
    router.push("/");
  };

  const handleSelectCampusProfile = (
    w: WorkloadInput,
    target: "advisor" | "blast" | "verdict"
  ) => {
    const next = normalizeWorkload(w);
    setWorkload(next);
    saveActiveWorkload(next, "");
    if (target === "advisor") router.push("/");
    else if (target === "blast") setTab("blast");
    else router.push("/verdict");
  };

  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-10 sm:px-6 lg:px-8">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E7E4DE] pb-6">
        <div>
          <p className="font-mono text-[11px] font-medium uppercase tracking-[0.18em] text-[#B97A58]">
            CLOUDWISE 2.0 · ENGINEERING LAB
          </p>
          <h1 className="mt-1.5 font-serif text-4xl leading-none tracking-tight text-[#202332] sm:text-5xl">
            Capacity, Workload &amp; Sensitivity Lab
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-[#747783]">
            Stress-test traffic surges in Blast Lab, explore synthetic Campus
            Pulse signatures, and analyze single-variable spend sensitivity.
          </p>
        </div>

        {/* Sub-navigation tabs */}
        <div
          role="tablist"
          aria-label="Engineering Lab modules"
          className="inline-flex flex-wrap gap-1.5 rounded-full border border-[#E7E4DE] bg-[#FBF9F5] p-1"
        >
          {[
            { id: "blast" as const, label: "Blast Lab" },
            { id: "pulse" as const, label: "Campus Pulse" },
            { id: "whatif" as const, label: "What-If Explorer" },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => setTab(tab.id)}
              className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-colors ${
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

      {activeTab === "blast" && (
        <BlastLabPanel
          baseWorkload={workload}
          initialHour={parsedHour}
          onApplyCurveToAdvisor={handleApplyCurveToAdvisor}
        />
      )}
      {activeTab === "pulse" && (
        <CampusPulsePanel onSelectWorkload={handleSelectCampusProfile} />
      )}
      {activeTab === "whatif" && <WhatIfExplorerPanel baseWorkload={workload} />}
    </div>
  );
}

export default function EngineeringLabPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl px-4 py-12 font-mono text-xs text-[#747783]">
          Loading Engineering Lab...
        </div>
      }
    >
      <EngineeringLabInner />
    </Suspense>
  );
}
