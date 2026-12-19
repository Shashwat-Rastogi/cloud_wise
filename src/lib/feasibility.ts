import type {
  CostOptionBreakdown,
  EstimateResponse,
  WorkloadInput,
} from "@/lib/types";

export interface FeasibleOptionAssessment {
  option: CostOptionBreakdown;
  feasible: boolean;
  infeasibleReasons: string[];
}

export interface RecommendationVsCostComparison {
  recommendedArchitectureLabel: string;
  recommendedModelBenchmarkOption: CostOptionBreakdown;
  recommendedBenchmarkFeasible: boolean;
  lowestCostFeasibleOption: CostOptionBreakdown;
  diffInr: number;
  diffPercent: number;
  sameOption: boolean;
  whyRecommendedOverCheapest: string;
  functionalTradeOffs: string[];
  operationalDifferences: string[];
  assessedOptions: FeasibleOptionAssessment[];
}

export const SLA_BREACH_DISCLAIMER =
  "This simulation identifies hours when active instance capacity is below calculated required capacity. It represents a modelled capacity shortfall and does not independently establish actual response-time violations, failed requests, service downtime, or availability SLA violations.";

export const SCALE_MODEL_ASSUMPTIONS = [
  {
    label: "Scale-up (1-hr delay)",
    detail:
      "Newly requested instances become active in the next simulated hour; only scale-up incurs the 1-hour provisioning delay.",
  },
  {
    label: "Scale-down (immediate)",
    detail:
      "Active capacity can reduce immediately when calculated demand decreases, according to active(h) = min(needed(h), needed(h - 1)).",
  },
  {
    label: "Minimum capacity",
    detail: "At least 1 instance remains active at every hour.",
  },
  {
    label: "Target utilisation",
    detail: "70% effective capacity target per instance.",
  },
] as const;

export function assessOptionFeasibility(
  option: CostOptionBreakdown,
  workload: Required<WorkloadInput>
): FeasibleOptionAssessment {
  const reasons: string[] = [];

  if (workload.needsOsControl) {
    if (option.category === "PaaS" || option.category === "SaaS") {
      reasons.push(
        "Requires OS-level/root control (Rule S1); managed PaaS/SaaS restricts OS access."
      );
    }
  }

  if (workload.dataMustStayOnCampus) {
    if (option.category !== "On-Premise") {
      reasons.push(
        "Campus-only data residency (dataMustStayOnCampus = true) excludes pure external cloud hosting unless deployed as Private or Hybrid."
      );
    }
  }

  return {
    option,
    feasible: reasons.length === 0,
    infeasibleReasons: reasons,
  };
}

export function compareRecommendedVsLowestFeasible(
  estimate: EstimateResponse
): RecommendationVsCostComparison {
  const { workload, recommendation, costs } = estimate;
  const assessedOptions = costs.map((opt) =>
    assessOptionFeasibility(opt, workload)
  );

  const feasibleOnly = assessedOptions.filter((a) => a.feasible);
  const lowestCostFeasible =
    feasibleOnly.length > 0
      ? feasibleOnly.reduce((min, cur) =>
          cur.option.totalMonthlyCost < min.option.totalMonthlyCost ? cur : min
        )
      : assessedOptions[0];

  // Pick the rate-card option matching the recommended architecture
  let targetId = `iaas-ondemand-${workload.iaasSize}`;
  if (recommendation.deploymentModel === "Private") {
    targetId = "on-premise";
  } else if (recommendation.serviceModel === "PaaS") {
    targetId = "paas";
  } else if (recommendation.serviceModel === "SaaS") {
    targetId = "saas";
  }

  const benchmarkAssessment =
    assessedOptions.find((a) => a.option.id === targetId) ??
    lowestCostFeasible;
  const recOption = benchmarkAssessment.option;
  const lowOption = lowestCostFeasible.option;

  const diffInr =
    Math.round((recOption.totalMonthlyCost - lowOption.totalMonthlyCost) * 100) /
    100;
  const diffPercent =
    lowOption.totalMonthlyCost > 0
      ? Math.round((diffInr / lowOption.totalMonthlyCost) * 1000) / 10
      : 0;
  const sameOption = recOption.id === lowOption.id;

  let whyRecommendedOverCheapest = "";
  if (sameOption) {
    whyRecommendedOverCheapest = `${recommendation.serviceModel} on ${recommendation.deploymentModel} Cloud aligns directly with the lowest-cost feasible rate-card option (${lowOption.label} at ₹${lowOption.totalMonthlyCost.toLocaleString("en-IN")}/mo).`;
  } else if (recommendation.serviceModel === "PaaS" && lowOption.category === "IaaS On-Demand") {
    whyRecommendedOverCheapest = `CloudWise recommends PaaS + ${recommendation.deploymentModel} Cloud even though ${lowOption.label} costs ₹${Math.abs(diffInr).toLocaleString("en-IN")}/mo (${Math.abs(diffPercent)}%) less: no OS-level control was requested (Rule S3), so managed PaaS removes OS patching, load-balancer wiring, and VM administration overhead.`;
  } else if (recommendation.deploymentModel === "Hybrid") {
    whyRecommendedOverCheapest = `Campus residency requires keeping authoritative storage inside private infrastructure (Rule D1), whereas external public tiers alone violate dataMustStayOnCampus. On-Premise (${lowOption.label}) satisfies hard residency, while Hybrid pairs campus data locality with cloud burst elasticity.`;
  } else {
    whyRecommendedOverCheapest = `Recommended architecture (${recommendation.serviceModel} + ${recommendation.deploymentModel}) prioritizes architectural constraints (${recommendation.reasons[0] ?? "rule policy"}), resulting in a ₹${diffInr.toLocaleString("en-IN")}/mo (${diffPercent >= 0 ? "+" : ""}${diffPercent}%) variance versus ${lowOption.label}.`;
  }

  const functionalTradeOffs = [
    sameOption
      ? "Single clear winner: optimal on both architectural policy and monthly rupee spend."
      : `${recOption.label} costs ₹${Math.abs(diffInr).toLocaleString("en-IN")}/mo ${diffInr >= 0 ? "more" : "less"} than ${lowOption.label} (${diffPercent >= 0 ? "+" : ""}${diffPercent}%).`,
    recommendation.serviceModel === "PaaS"
      ? "PaaS trades raw root OS access for managed runtime auto-scaling (150 req/s per ₹6/hr instance)."
      : recommendation.serviceModel === "IaaS"
        ? `IaaS preserves root OS/kernel control (Rule S1) while requiring tenant-side OS patching & monitoring.`
        : "SaaS trades deployment customization for turnkey per-user billing (₹150/user/month).",
  ];

  const operationalDifferences = [
    workload.needsOsControl
      ? "OS control required → PaaS & SaaS are excluded as infeasible; only IaaS / On-Premise qualify."
      : "No OS control needed → Team avoids managing Linux security updates when choosing PaaS/SaaS over IaaS.",
    workload.dataMustStayOnCampus
      ? "Campus residency active → Pure external cloud options are non-compliant; Private/Hybrid campus anchor is required."
      : "Unrestricted data residency → Public/Community cloud pools remain fully eligible.",
  ];

  return {
    recommendedArchitectureLabel: `${recommendation.serviceModel} + ${recommendation.deploymentModel} Cloud`,
    recommendedModelBenchmarkOption: recOption,
    recommendedBenchmarkFeasible: benchmarkAssessment.feasible,
    lowestCostFeasibleOption: lowOption,
    diffInr,
    diffPercent,
    sameOption,
    whyRecommendedOverCheapest,
    functionalTradeOffs,
    operationalDifferences,
    assessedOptions,
  };
}
