import { generateArchitectureBlueprint } from "@/lib/architecture-blueprint";
import { runBlastLabSimulation } from "@/lib/blast-lab";
import { normalizeWorkload, runEstimate } from "@/lib/cloudwise-engine";
import { buildDecisionDna } from "@/lib/decision-dna";
import {
  compareRecommendedVsLowestFeasible,
  SLA_BREACH_DISCLAIMER,
} from "@/lib/feasibility";
import { buildFinOpsIntelligence } from "@/lib/finops-intelligence";
import {
  CLOUDWISE_CONFIG_VERSION,
  CLOUDWISE_ENGINE_VERSION,
  type BlastLabConfig,
  type EngineeringVerdictReport,
  type SecurityEvidenceInput,
} from "@/lib/intelligence-types";
import {
  evaluateSecuritySentinel,
  normalizeSecurityEvidence,
} from "@/lib/security-sentinel";
import type { EstimateResponse, WorkloadInput } from "@/lib/types";

export function computeWorkloadFingerprint(
  rawWorkload: WorkloadInput,
  securityEvidence?: Partial<SecurityEvidenceInput>
): string {
  const w = normalizeWorkload(rawWorkload);
  const ev = normalizeSecurityEvidence(securityEvidence);
  const payload = JSON.stringify({
    configVersion: CLOUDWISE_CONFIG_VERSION,
    engineVersion: CLOUDWISE_ENGINE_VERSION,
    workload: w,
    securityEvidence: ev,
  });

  // Deterministic lightweight hash safe across both browser and Node without crypto issues
  let hash = 2166136261;
  for (let i = 0; i < payload.length; i++) {
    hash ^= payload.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const hex = (hash >>> 0).toString(16).padStart(8, "0");
  return `cw-${hex}`;
}

export function generateVerdictId(fingerprint: string): string {
  if (
    typeof globalThis.crypto !== "undefined" &&
    typeof globalThis.crypto.randomUUID === "function"
  ) {
    return `vrd-${globalThis.crypto.randomUUID().slice(0, 8)}`;
  }
  return `vrd-${fingerprint.replace("cw-", "")}`;
}

export interface BuildVerdictOptions {
  scenarioId?: string;
  estimate?: EstimateResponse;
  securityEvidence?: Partial<SecurityEvidenceInput>;
  blastConfig?: Partial<BlastLabConfig>;
}

export function buildEngineeringVerdict(
  rawWorkload: WorkloadInput,
  options: BuildVerdictOptions = {}
): EngineeringVerdictReport {
  const workload = normalizeWorkload(rawWorkload);
  const estimate = options.estimate ?? runEstimate(workload);
  const securityEv = normalizeSecurityEvidence(options.securityEvidence);
  const fingerprint = computeWorkloadFingerprint(workload, securityEv);

  const decisionDna = buildDecisionDna(estimate);
  const finOps = buildFinOpsIntelligence(estimate);
  const security = evaluateSecuritySentinel(estimate, securityEv);
  const blueprint = generateArchitectureBlueprint(estimate);
  const blastLab = runBlastLabSimulation(
    {
      concurrentUsers: Math.min(800, Math.max(100, workload.users)),
      iaasSize: workload.iaasSize,
      storageGb: workload.storageGb,
      dataOutGb: workload.dataOutGb,
      baseWorkloadName: workload.name,
      ...options.blastConfig,
    },
    workload.hourlyRps
  );

  const cheapest =
    estimate.costs.find((c) => c.id === estimate.cheapestOptionId) ??
    estimate.costs[0];
  const feasibility = compareRecommendedVsLowestFeasible(estimate);
  const lowestFeasible = feasibility.lowestCostFeasibleOption;

  const { elasticity, mixedPlan, breakEven, recommendation } = estimate;

  const problematicHourRow =
    blastLab.highestDeficitHour !== null
      ? blastLab.hourly[blastLab.highestDeficitHour]
      : null;

  const mostProblematicHourExplanation = problematicHourRow
    ? `At ${String(problematicHourRow.hour).padStart(2, "0")}:00, traffic spikes to ${problematicHourRow.offeredRps} req/s requiring ${problematicHourRow.requiredInstances} instance(s), but the 1-hour scale-up delay leaves only ${problematicHourRow.activeInstances} active (${problematicHourRow.availableCapacityRps} req/s available), producing a ${problematicHourRow.capacityDeficitRps} req/s (${problematicHourRow.capacityDeficitPercent}%) deficit.`
    : "No capacity shortfalls occur under the current 24-hour curve and VM tier.";

  const primaryEngineeringRisk =
    elasticity.totalSlaBreachHours > 0
      ? `${elasticity.totalSlaBreachHours} simulated capacity-related SLA breach hour(s) due to 1-hour scale-up delay (worst deficit ${blastLab.highestDeficitRps} req/s at ${String(blastLab.highestDeficitHour ?? 0).padStart(2, "0")}:00).`
      : security.counts.needsAttention > 0
        ? `${security.counts.needsAttention} architectural security control(s) marked NEEDS ATTENTION.`
        : "Over-provisioning risk if run at fixed peak rather than elastic scaling.";

  const largestDriver = finOps.costDrivers[0];

  const engineeringTradeOffs: EngineeringVerdictReport["engineeringTradeOffs"] = [
    {
      dimension: "Cost vs. Capacity Headroom",
      tradeOff: `${cheapest.label} minimizes 30-day spend (₹${cheapest.totalMonthlyCost.toLocaleString("en-IN")}/mo), whereas ${elasticity.totalSlaBreachHours > 0 ? "reactive scaling incurs SLA breach exposure during steep ramps" : "tighter headroom leaves less margin for unanticipated bursts above peak"}.`,
    },
    {
      dimension: "Standby Buffer vs. Idle Spend",
      tradeOff: workload.proactiveBuffer
        ? "Proactive +1 Standby Buffer reduces scale-up lag risk at an additional continuous instance-hour cost."
        : "Disabling the +1 Standby Buffer saves continuous idle charges but exposes sudden jumps to the 1-hour boot delay.",
    },
    {
      dimension: "Reserved Discount vs. Utilization Waste",
      tradeOff: `Mixed Plan commits ${mixedPlan.reservedBaseCount} base instance(s) at 40% off (720 hrs/mo), saving ₹${mixedPlan.savingsVsPureOnDemand.toLocaleString("en-IN")}/mo vs pure On-Demand; reserving higher peak counts creates off-peak idle hours.`,
    },
    {
      dimension: "Residency vs. Operational Complexity",
      tradeOff:
        recommendation.deploymentModel === "Hybrid"
          ? "Hybrid satisfies on-campus residency (Rule D1) while bursting over 280 req/s, at the expense of dual-boundary networking and VPN/tunnel governance."
          : recommendation.deploymentModel === "Private"
            ? "Private campus deployment keeps 100% of data local (Rule D2) but foregoes public cloud horizontal elasticity beyond campus hardware."
            : "Public/Community deployment maximizes serverless/cloud elasticity but requires explicit TLS, RBAC, and egress cost discipline.",
    },
  ];

  const prioritySecurityFix =
    security.findings.find((f) => f.status === "NEEDS ATTENTION") ??
    security.findings.find((f) => f.status === "UNKNOWN");

  const nextAction =
    elasticity.totalSlaBreachHours > 0 && !workload.proactiveBuffer
      ? `Test enabling the Proactive +1 Standby Buffer or scheduling pre-warm scaling before ${String(blastLab.highestDeficitHour ?? elasticity.slaBreachHours[0]).padStart(2, "0")}:00 to eliminate the ${blastLab.highestDeficitRps} req/s deficit.`
      : security.counts.unknown > 0
        ? `Supply evidence for the ${security.counts.unknown} UNKNOWN security control(s) (${security.findings
            .filter((f) => f.status === "UNKNOWN")
            .slice(0, 2)
            .map((f) => f.control)
            .join(", ")}) before production rollout.`
        : "Save scenario snapshot and export the multi-page Verdict PDF for stakeholder sign-off.";

  return {
    verdictId: generateVerdictId(fingerprint),
    scenarioId: options.scenarioId,
    workloadFingerprint: fingerprint,
    configVersion: CLOUDWISE_CONFIG_VERSION,
    engineVersion: CLOUDWISE_ENGINE_VERSION,
    generatedAt: new Date().toISOString(),
    outdated: false,

    executiveSummary: {
      workloadName: workload.name,
      scenarioId: options.scenarioId,
      recommendedServiceModel: recommendation.serviceModel,
      recommendedDeploymentModel: recommendation.deploymentModel,
      recommendedComputeStrategy: `${lowestFeasible.label} (Mixed Plan option: ${mixedPlan.reservedBaseCount} reserved + burst @ ₹${mixedPlan.totalMonthlyCost.toLocaleString("en-IN")}/mo)`,
      estimatedMonthlyCostInr: lowestFeasible.totalMonthlyCost,
      keyFindings: [
        `Recommended Architecture: ${recommendation.serviceModel} on ${recommendation.deploymentModel} Cloud via rules ${decisionDna.triggeredRules.map((r) => r.id).join(" + ")}.`,
        `Lowest-Cost Feasible Option: ${lowestFeasible.label} at ₹${lowestFeasible.totalMonthlyCost.toLocaleString("en-IN")}/mo (₹${finOps.unitEconomics.costPer1000RequestsInr}/1K reqs).`,
        ...(!feasibility.sameOption
          ? [feasibility.whyRecommendedOverCheapest]
          : []),
        `Elasticity simulation: ${elasticity.totalSlaBreachHours} simulated capacity-related SLA breach hour(s), ${elasticity.overProvisioningWastePercent}% fixed-peak waste avoided.`,
        `Security posture: ${security.counts.pass} PASS, ${security.counts.needsAttention} NEEDS ATTENTION, ${security.counts.unknown} UNKNOWN.`,
      ],
      primaryEngineeringRisk,
    },

    architectureVerdict: {
      whyRecommended: recommendation.reasons,
      influencingConstraints: decisionDna.constraintsEvaluated.map(
        (c) => `${c.name}: ${c.value} — ${c.impact}`
      ),
      rejectedAlternatives: decisionDna.alternatives.filter((a) => !a.selected),
      designTradeOffs: engineeringTradeOffs.map((t) => `${t.dimension}: ${t.tradeOff}`),
      compatibleWithRequirements: true,
      triggeredRuleIds: decisionDna.triggeredRules.map((r) => r.id),
    },

    capacityVerdict: {
      peakRequiredInstances: elasticity.fixedPeakInstances,
      effectiveCapacityPerInstanceRps: elasticity.effectiveCapacityPerInstance,
      totalPeakCapacityRps: Math.round(
        elasticity.fixedPeakInstances * elasticity.effectiveCapacityPerInstance
      ),
      highestCapacityDeficitRps: blastLab.highestDeficitRps,
      mostProblematicHour: blastLab.highestDeficitHour,
      mostProblematicHourExplanation,
      slaBreachHours: elasticity.slaBreachHours,
      pendingActivationNote:
        "Under the canonical 1-hour scale-up delay rule, newly requested instances remain pending during their trigger hour and begin serving traffic in hour h + 1.",
      overProvisioningWastePercent: elasticity.overProvisioningWastePercent,
      bufferEffectivenessNote: workload.proactiveBuffer
        ? "Proactive +1 Standby Buffer is ENABLED, keeping one extra warm instance online every hour to cushion sharp ramps."
        : "Proactive +1 Standby Buffer is OFF; evaluate Blast Lab comparison to weigh standby cost against SLA breach elimination.",
    },

    financialVerdict: {
      monthlyTotalCostInr: lowestFeasible.totalMonthlyCost,
      cheapestOption: lowestFeasible,
      costPer1000RequestsInr: finOps.unitEconomics.costPer1000RequestsInr,
      cheapestFeasiblePlan: lowestFeasible.label,
      savingsVsFixedPeakInr: Math.max(0, elasticity.moneySavedPerMonth),
      mixedPlanSummary: `${mixedPlan.reservedBaseCount} Reserved base (${workload.iaasSize}) + On-Demand bursts = ₹${mixedPlan.totalMonthlyCost.toLocaleString("en-IN")}/mo (saves ₹${mixedPlan.savingsVsPureOnDemand.toLocaleString("en-IN")}/mo vs pure On-Demand).`,
      largestCostDriver: `${largestDriver.driver} (₹${largestDriver.monthlyCostInr.toLocaleString("en-IN")}/mo · ${largestDriver.sharePercent}%)`,
      breakEvenSummary:
        breakEven.breakEvenMonth !== null
          ? `On-Premise breaks even with ${breakEven.cloudOptionLabel} at Month ${breakEven.breakEvenMonth} (48-month horizon, cash expenditure basis).`
          : `Cloud (${breakEven.cloudOptionLabel}) remains cheaper than On-Premise across all ${breakEven.horizonMonths} months (cash expenditure basis).`,
      estimateDisclaimer:
        `All costs are simulated from the ABES Cloud fictional rate card; ${feasibility.sameOption ? "recommended model aligns directly with the lowest-cost feasible option." : `${feasibility.recommendedArchitectureLabel} (${feasibility.recommendedModelBenchmarkOption.label}) differs by ${feasibility.diffInr >= 0 ? "+" : ""}₹${feasibility.diffInr.toLocaleString("en-IN")}/mo (${feasibility.diffPercent >= 0 ? "+" : ""}${feasibility.diffPercent}%) from ${lowestFeasible.label}.`}`,
    },

    securityVerdict: {
      passCount: security.counts.pass,
      needsAttentionCount: security.counts.needsAttention,
      unknownCount: security.counts.unknown,
      criticalConcerns: security.findings.filter(
        (f) => f.status === "NEEDS ATTENTION"
      ),
      recommendedMitigations: security.findings
        .filter((f) => f.status !== "PASS")
        .map((f) => `${f.control}: ${f.recommendedMitigation}`),
      missingEvidenceControls: security.findings
        .filter((f) => f.status === "UNKNOWN")
        .map((f) => f.control),
    },

    scalabilityVerdict: {
      currentCapacityLimitRps: Math.round(
        elasticity.fixedPeakInstances * elasticity.effectiveCapacityPerInstance
      ),
      firstLikelyBottleneck:
        elasticity.totalSlaBreachHours > 0
          ? `1-hour instance provisioning lag during steep hourly jumps (first triggered at ${String(elasticity.slaBreachHours[0]).padStart(2, "0")}:00).`
          : recommendation.deploymentModel === "Private"
            ? "Single on-campus server 70% threshold (280 req/s) — crossing 280 req/s forces Hybrid burst (Rule D1)."
            : "Network egress cost & sustained peak instance scaling under 2×+ traffic growth.",
      trafficGrowthReaction:
        "Required instances scale linearly as ceil(rps / (capacity × 0.70)), while gradual ramps avoid 1-hr scale-up deficits better than vertical flash crowds.",
      costImplications: `Doubling hourly traffic increases dynamic compute proportionally and may make On-Demand/Mixed plans shift optimal reserved base counts; transfer out scales linearly at ₹5/GB.`,
      simulationLimitations: [
        "Hourly resolution smooths sub-minute micro-bursts within a 60-minute window.",
        "Latency, tail p99 response times, packet loss, and cold-boot failures are not modeled.",
        "Campus network bandwidth saturation and database query lock contention are excluded.",
      ],
    },

    engineeringTradeOffs,

    finalRecommendation: {
      selectedArchitecture: `${recommendation.serviceModel} on ${recommendation.deploymentModel} Cloud`,
      selectedProvisioningStrategy:
        mixedPlan.totalMonthlyCost < cheapest.totalMonthlyCost
          ? `Mixed Plan (${mixedPlan.reservedBaseCount} Reserved + On-Demand Burst)`
          : cheapest.label,
      estimatedMonthlyCostInr: cheapest.totalMonthlyCost,
      mainOperationalConcern: primaryEngineeringRisk,
      mainFinancialAdvantage:
        elasticity.moneySavedPerMonth > 0
          ? `Saves ₹${elasticity.moneySavedPerMonth.toLocaleString("en-IN")}/mo vs fixed peak via elastic scaling (${elasticity.overProvisioningWastePercent}% waste avoided).`
          : `Lowest total monthly commitment at ₹${cheapest.totalMonthlyCost.toLocaleString("en-IN")}/mo.`,
      highestPrioritySecurityImprovement: prioritySecurityFix
        ? `${prioritySecurityFix.control} (${prioritySecurityFix.status}): ${prioritySecurityFix.recommendedMitigation}`
        : "Maintain continuous MFA, TLS, and input-validation verification.",
      recommendedNextAction: nextAction,
    },

    assumptionsAndLimitations: [
      "System parameters are fixed by src/config/cloudwise.ts (70% target CPU utilisation per instance, min 1 instance, 1-hour scale-up delay, 720-hour 30-day month).",
      "Only scale-up incurs the 1-hour provisioning delay; active capacity reduces immediately when calculated hourly demand decreases.",
      SLA_BREACH_DISCLAIMER,
      "Monthly request volume extrapolates the 24-hour curve across 30 days (sum(RPS) × 3,600 × 30).",
      "Security Sentinel assesses declared architecture controls; unverified controls stay UNKNOWN rather than PASS.",
      "Blast Lab and Campus Pulse profiles are mathematical & synthetic models — not real load tests or telemetry.",
    ],

    blueprint,
    decisionDna,
    finOps,
    security,
    blastLab,
  };
}
