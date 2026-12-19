import { runEstimate } from "@/lib/cloudwise-engine";
import type {
  CounterfactualResult,
  CounterfactualScenarioInput,
  DecisionAlternativeAnalysis,
  DecisionDnaTrace,
} from "@/lib/intelligence-types";
import type { EstimateResponse, WorkloadInput } from "@/lib/types";

export const COUNTERFACTUAL_PRESETS: CounterfactualScenarioInput[] = [
  {
    id: "remove-campus-residency",
    label: "Remove Campus-Only Residency",
    description: "Allow workload & database storage in public cloud regions.",
    patch: { dataMustStayOnCampus: false },
  },
  {
    id: "enforce-campus-residency",
    label: "Enforce Campus-Only Residency",
    description: "Require data residency inside ABES on-campus infrastructure.",
    patch: { dataMustStayOnCampus: true },
  },
  {
    id: "remove-os-control",
    label: "Remove OS-Level Control",
    description: "Refactor custom runtime dependencies for managed PaaS.",
    patch: { needsOsControl: false },
  },
  {
    id: "require-os-control",
    label: "Require OS-Level Control",
    description: "Introduce kernel/root dependencies needing VM access.",
    patch: { needsOsControl: true },
  },
  {
    id: "scale-100-small-users",
    label: "Shrink to Small Team (80 users, ≤40 req/s)",
    description: "Test threshold where turnkey SaaS becomes recommended.",
    patch: {
      users: 80,
      needsOsControl: false,
      hourlyRps: Array(24).fill(25),
    },
  },
  {
    id: "burst-over-280",
    label: "Push Peak Over 280 req/s (420 peak)",
    description: "Exceed single-server 70% threshold to test Hybrid vs Private shift.",
    patch: {
      hourlyRps: Array.from({ length: 24 }, (_, h) =>
        h >= 10 && h <= 13 ? 420 : 60
      ),
    },
  },
];

export function buildDecisionDna(estimate: EstimateResponse): DecisionDnaTrace {
  const { workload, recommendation } = estimate;
  const peakRps = Math.max(...workload.hourlyRps, 0);
  const avgRps =
    Math.round(
      (workload.hourlyRps.reduce((s, v) => s + v, 0) / 24) * 100
    ) / 100;

  const triggeredRules = recommendation.rulesEvaluated.filter((r) => r.matched);

  const serviceAlternatives: DecisionAlternativeAnalysis[] = [
    {
      kind: "service",
      option: "IaaS",
      selected: recommendation.serviceModel === "IaaS",
      reason:
        recommendation.serviceModel === "IaaS"
          ? "Selected by Rule S1 because needsOsControl == true requires root/VM access."
          : "Rejected: needsOsControl == false, so managing raw VM operating systems adds avoidable ops burden.",
    },
    {
      kind: "service",
      option: "SaaS",
      selected: recommendation.serviceModel === "SaaS",
      reason:
        recommendation.serviceModel === "SaaS"
          ? "Selected by Rule S2 because users ≤ 100 and peakRps ≤ 50 with no OS control need."
          : `Rejected: users (${workload.users.toLocaleString("en-IN")}) or peak traffic (${peakRps} req/s) or OS requirement exceeds Rule S2 (users ≤ 100 AND peakRps ≤ 50 AND needsOsControl == false).`,
    },
    {
      kind: "service",
      option: "PaaS",
      selected: recommendation.serviceModel === "PaaS",
      reason:
        recommendation.serviceModel === "PaaS"
          ? "Selected by Rule S3 because no OS control is needed and scale/elasticity suits managed runtime auto-scaling."
          : recommendation.serviceModel === "IaaS"
            ? "Rejected: Rule S1 requires OS-level control which PaaS restricts."
            : "Rejected: Rule S2 matched small turnkey SaaS threshold first.",
    },
  ];

  const deploymentAlternatives: DecisionAlternativeAnalysis[] = [
    {
      kind: "deployment",
      option: "Hybrid",
      selected: recommendation.deploymentModel === "Hybrid",
      reason:
        recommendation.deploymentModel === "Hybrid"
          ? `Selected by Rule D1: campus residency is true and peak (${peakRps} req/s) > 280 req/s burst threshold.`
          : !workload.dataMustStayOnCampus
            ? "Rejected: dataMustStayOnCampus == false removes the hybrid residency trigger."
            : `Rejected: peak traffic (${peakRps} req/s) ≤ 280 req/s fits inside a single on-campus server.`,
    },
    {
      kind: "deployment",
      option: "Private",
      selected: recommendation.deploymentModel === "Private",
      reason:
        recommendation.deploymentModel === "Private"
          ? `Selected by Rule D2: campus residency is true and peak (${peakRps} req/s) ≤ 280 req/s.`
          : !workload.dataMustStayOnCampus
            ? "Rejected: dataMustStayOnCampus == false, so private campus hardware isn't mandated."
            : `Rejected: peak traffic (${peakRps} req/s) exceeds 280 req/s single-server threshold (triggers Hybrid Rule D1).`,
    },
    {
      kind: "deployment",
      option: "Community",
      selected: recommendation.deploymentModel === "Community",
      reason:
        recommendation.deploymentModel === "Community"
          ? `Selected by Rule D3: campus lock-in is off and users (${workload.users.toLocaleString("en-IN")}) ≥ 1,000.`
          : workload.dataMustStayOnCampus
            ? "Rejected: campus residency rule forces Private or Hybrid first."
            : `Rejected: user count (${workload.users.toLocaleString("en-IN")}) is below 1,000 institutional Community threshold.`,
    },
    {
      kind: "deployment",
      option: "Public",
      selected: recommendation.deploymentModel === "Public",
      reason:
        recommendation.deploymentModel === "Public"
          ? "Selected by Rule D4: no campus residency lock and < 1,000 users."
          : workload.dataMustStayOnCampus
            ? "Rejected: dataMustStayOnCampus == true prohibits pure Public deployment."
            : "Rejected: users ≥ 1,000 triggered institutional Community Cloud Rule D3.",
    },
  ];

  const influentialInputs: string[] = [
    `needsOsControl (${workload.needsOsControl}) directly toggles between IaaS (S1) and PaaS/SaaS (S2/S3).`,
    `dataMustStayOnCampus (${workload.dataMustStayOnCampus}) gates Private/Hybrid (D1–D2) vs Community/Public (D3–D4).`,
    `peakRps (${peakRps} req/s) crosses SaaS (≤50) and Hybrid (>280) decision boundaries.`,
    `users (${workload.users.toLocaleString("en-IN")}) crosses SaaS (≤100) and Community (≥1,000) decision boundaries.`,
  ];

  return {
    inputsSnapshot: { ...workload, peakRps, avgRps },
    constraintsEvaluated: [
      {
        name: "OS-Level Control",
        value: workload.needsOsControl ? "Required (true)" : "Not required (false)",
        impact: workload.needsOsControl
          ? "Forces IaaS via Rule S1."
          : "Permits PaaS or SaaS.",
      },
      {
        name: "Campus Data Residency",
        value: workload.dataMustStayOnCampus
          ? "Mandatory On-Campus (true)"
          : "Unrestricted (false)",
        impact: workload.dataMustStayOnCampus
          ? "Restricts deployment to Private (D2) or Hybrid (D1)."
          : "Allows Community (D3) or Public (D4).",
      },
      {
        name: "User Scale",
        value: `${workload.users.toLocaleString("en-IN")} users`,
        impact:
          workload.users >= 1000
            ? "Meets ≥1,000 threshold for Community Cloud (D3)."
            : workload.users <= 100
              ? "Within ≤100 threshold eligible for SaaS (S2)."
              : "Exceeds 100-user SaaS rule, stays below 1,000-user Community rule.",
      },
      {
        name: "Peak RPS Demand",
        value: `${peakRps} req/s`,
        impact:
          peakRps > 280
            ? "Exceeds 280 req/s (1 on-prem server @ 70%) → triggers Hybrid if on-campus."
            : peakRps <= 50
              ? "Within ≤50 req/s light workload threshold for SaaS (S2)."
              : "Moderate burst load well-suited to elastic auto-scaling.",
      },
    ],
    rulesEvaluated: recommendation.rulesEvaluated,
    triggeredRules,
    selectedServiceModel: recommendation.serviceModel,
    selectedDeploymentModel: recommendation.deploymentModel,
    alternatives: [...serviceAlternatives, ...deploymentAlternatives],
    influentialInputs,
  };
}

export function runCounterfactualAnalysis(
  baseWorkload: WorkloadInput,
  patch: Partial<WorkloadInput>
): CounterfactualResult {
  const origEst = runEstimate(baseWorkload);
  const modEst = runEstimate({ ...baseWorkload, ...patch });

  const origCheapest =
    origEst.costs.find((c) => c.id === origEst.cheapestOptionId) ??
    origEst.costs[0];
  const modCheapest =
    modEst.costs.find((c) => c.id === modEst.cheapestOptionId) ??
    modEst.costs[0];

  const changedInputs: Array<{ field: string; from: string; to: string }> = [];
  if (origEst.workload.needsOsControl !== modEst.workload.needsOsControl) {
    changedInputs.push({
      field: "needsOsControl",
      from: String(origEst.workload.needsOsControl),
      to: String(modEst.workload.needsOsControl),
    });
  }
  if (
    origEst.workload.dataMustStayOnCampus !==
    modEst.workload.dataMustStayOnCampus
  ) {
    changedInputs.push({
      field: "dataMustStayOnCampus",
      from: String(origEst.workload.dataMustStayOnCampus),
      to: String(modEst.workload.dataMustStayOnCampus),
    });
  }
  if (origEst.workload.users !== modEst.workload.users) {
    changedInputs.push({
      field: "users",
      from: String(origEst.workload.users),
      to: String(modEst.workload.users),
    });
  }
  const origPeak = Math.max(...origEst.workload.hourlyRps, 0);
  const modPeak = Math.max(...modEst.workload.hourlyRps, 0);
  if (origPeak !== modPeak) {
    changedInputs.push({
      field: "peakRps",
      from: `${origPeak} req/s`,
      to: `${modPeak} req/s`,
    });
  }
  if (origEst.workload.storageGb !== modEst.workload.storageGb) {
    changedInputs.push({
      field: "storageGb",
      from: `${origEst.workload.storageGb} GB`,
      to: `${modEst.workload.storageGb} GB`,
    });
  }
  if (origEst.workload.dataOutGb !== modEst.workload.dataOutGb) {
    changedInputs.push({
      field: "dataOutGb",
      from: `${origEst.workload.dataOutGb} GB`,
      to: `${modEst.workload.dataOutGb} GB`,
    });
  }

  const origRules = origEst.recommendation.rulesEvaluated
    .filter((r) => r.matched)
    .map((r) => r.id);
  const modRules = modEst.recommendation.rulesEvaluated
    .filter((r) => r.matched)
    .map((r) => r.id);

  const changedRules: string[] = [];
  for (const id of origRules) {
    if (!modRules.includes(id)) changedRules.push(`-${id} (deactivated)`);
  }
  for (const id of modRules) {
    if (!origRules.includes(id)) changedRules.push(`+${id} (triggered)`);
  }

  const architectureChanged =
    origEst.recommendation.serviceModel !== modEst.recommendation.serviceModel ||
    origEst.recommendation.deploymentModel !==
      modEst.recommendation.deploymentModel;

  const costDiff =
    Math.round((modCheapest.totalMonthlyCost - origCheapest.totalMonthlyCost) * 100) /
    100;

  const explanation = architectureChanged
    ? `Changing ${changedInputs.map((c) => `${c.field} (${c.from} → ${c.to})`).join(", ") || "inputs"} flipped triggered rules (${origRules.join("+")} → ${modRules.join("+")}), shifting architecture from ${origEst.recommendation.serviceModel}/${origEst.recommendation.deploymentModel} to ${modEst.recommendation.serviceModel}/${modEst.recommendation.deploymentModel} (cheapest cost change: ${costDiff >= 0 ? "+" : "-"}₹${Math.abs(costDiff).toLocaleString("en-IN")}/mo).`
    : `Changing ${changedInputs.map((c) => `${c.field} (${c.from} → ${c.to})`).join(", ") || "inputs"} kept ${modEst.recommendation.serviceModel}/${modEst.recommendation.deploymentModel} active (${modRules.join("+")}), adjusting cheapest monthly cost by ${costDiff >= 0 ? "+" : "-"}₹${Math.abs(costDiff).toLocaleString("en-IN")}/mo.`;

  return {
    original: {
      serviceModel: origEst.recommendation.serviceModel,
      deploymentModel: origEst.recommendation.deploymentModel,
      cheapestOptionLabel: origCheapest.label,
      cheapestMonthlyCost: origCheapest.totalMonthlyCost,
      triggeredRuleIds: origRules,
    },
    modified: {
      serviceModel: modEst.recommendation.serviceModel,
      deploymentModel: modEst.recommendation.deploymentModel,
      cheapestOptionLabel: modCheapest.label,
      cheapestMonthlyCost: modCheapest.totalMonthlyCost,
      triggeredRuleIds: modRules,
    },
    changedInputs,
    changedRules,
    architectureChanged,
    explanation,
    modifiedEstimate: modEst,
  };
}
