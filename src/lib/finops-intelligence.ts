import { ABES_RATE_CARD, SYSTEM_PARAMS, type IaasSizeKey } from "@/config/cloudwise";
import { normalizeWorkload, runEstimate } from "@/lib/cloudwise-engine";
import type {
  FinOpsCostDriver,
  FinOpsEfficiencyIndicator,
  FinOpsIntelligenceResult,
  SensitivityAnalysisResult,
  SensitivityPoint,
  SensitivityVariable,
} from "@/lib/intelligence-types";
import type { EstimateResponse, WorkloadInput } from "@/lib/types";

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function buildFinOpsIntelligence(
  estimate: EstimateResponse
): FinOpsIntelligenceResult {
  const { workload, costs, elasticity, mixedPlan, breakEven } = estimate;
  const cheapest =
    costs.find((c) => c.id === estimate.cheapestOptionId) ?? costs[0];
  const vm = ABES_RATE_CARD.iaas[workload.iaasSize];

  // Documented repetition assumption: configured 24-hour curve repeats for 30 days (3,600 s/hr)
  const sumRps = workload.hourlyRps.reduce((acc, v) => acc + v, 0);
  const estimatedMonthlyRequests = Math.round(
    sumRps * 3600 * SYSTEM_PARAMS.daysPerMonth
  );

  const costPer1000RequestsInr =
    estimatedMonthlyRequests > 0
      ? round2((cheapest.totalMonthlyCost / estimatedMonthlyRequests) * 1000)
      : 0;

  const total = cheapest.totalMonthlyCost > 0 ? cheapest.totalMonthlyCost : 1;
  const computeSharePercent = round2((cheapest.computeCost / total) * 100);
  const storageSharePercent = round2((cheapest.storageCost / total) * 100);
  const transferSharePercent = round2((cheapest.transferCost / total) * 100);

  // Compute monthly fixed-peak cost vs dynamic on-demand for selected IaaS size
  const fixedPeakMonthlyCompute = round2(
    elasticity.totalFixedInstanceHours *
      SYSTEM_PARAMS.daysPerMonth *
      vm.pricePerHour
  );
  const dynamicMonthlyCompute = round2(
    elasticity.totalDynamicInstanceHours *
      SYSTEM_PARAMS.daysPerMonth *
      vm.pricePerHour
  );
  const idleCapacityCostInr = Math.max(
    0,
    round2(fixedPeakMonthlyCompute - dynamicMonthlyCompute)
  );

  // Capacity-to-offered utilization across 24 hours on selected VM tier
  const totalEffectiveCapacityRpsHours = elasticity.hourly.reduce(
    (s, r) => s + r.activeInstances * elasticity.effectiveCapacityPerInstance,
    0
  );
  const capacityUtilisationPct =
    totalEffectiveCapacityRpsHours > 0
      ? Math.min(100, round2((sumRps / totalEffectiveCapacityRpsHours) * 100))
      : 0;
  const idleCapacityPct = round2(Math.max(0, 100 - capacityUtilisationPct));

  const elasticityEfficiencyPct =
    elasticity.totalFixedInstanceHours > 0
      ? round2(
          Math.max(
            0,
            Math.min(
              100,
              ((elasticity.totalFixedInstanceHours -
                elasticity.totalDynamicInstanceHours) /
                elasticity.totalFixedInstanceHours) *
                100
            )
          )
        )
      : 0;

  // Reserved utilisation in Mixed Plan: reserved hours actually serving load vs purchased 720 * base
  const reservedUtilizedDailyHours =
    mixedPlan.reservedBaseCount > 0
      ? elasticity.hourly.reduce(
          (s, r) => s + Math.min(r.neededInstances, mixedPlan.reservedBaseCount),
          0
        )
      : 0;
  const reservedCapacityUtilisationPct =
    mixedPlan.reservedBaseCount > 0
      ? round2(
          (reservedUtilizedDailyHours /
            (mixedPlan.reservedBaseCount * SYSTEM_PARAMS.hoursPerDay)) *
            100
        )
      : 0;

  const fixedWithStorageTransfer = round2(
    fixedPeakMonthlyCompute + cheapest.storageCost + cheapest.transferCost
  );
  const costEfficiencyPct =
    fixedWithStorageTransfer > 0
      ? round2(
          Math.max(
            0,
            Math.min(
              100,
              ((fixedWithStorageTransfer - cheapest.totalMonthlyCost) /
                fixedWithStorageTransfer) *
                100
            )
          )
        )
      : 0;

  const costDrivers: FinOpsCostDriver[] = [
    {
      driver: "Compute Instances",
      monthlyCostInr: cheapest.computeCost,
      sharePercent: computeSharePercent,
      explanation: cheapest.notes,
    },
    {
      driver: "Cloud Storage",
      monthlyCostInr: cheapest.storageCost,
      sharePercent: storageSharePercent,
      explanation: `${workload.storageGb} GB × ₹${ABES_RATE_CARD.storagePerGbMonth}/GB-month (₹0 on-premise rate card).`,
    },
    {
      driver: "Data Transfer Out (Egress)",
      monthlyCostInr: cheapest.transferCost,
      sharePercent: transferSharePercent,
      explanation: `${workload.dataOutGb} GB × ₹${ABES_RATE_CARD.dataTransferPerGb}/GB outbound.`,
    },
  ].sort((a, b) => b.monthlyCostInr - a.monthlyCostInr);

  const avoidableSpendNotes: string[] = [];
  if (idleCapacityCostInr > 0) {
    avoidableSpendNotes.push(
      `Running fixed-peak provisioning burns ₹${idleCapacityCostInr.toLocaleString("en-IN")}/mo on idle night/off-peak instances (${elasticity.overProvisioningWastePercent}% over-provisioning).`
    );
  }
  if (mixedPlan.savingsVsPureOnDemand > 0) {
    avoidableSpendNotes.push(
      `Switching pure On-Demand (${workload.iaasSize}) to Mixed Plan (${mixedPlan.reservedBaseCount} reserved base + burst) avoids ₹${mixedPlan.savingsVsPureOnDemand.toLocaleString("en-IN")}/mo.`
    );
  }
  if (cheapest.transferCost > cheapest.computeCost * 0.25) {
    avoidableSpendNotes.push(
      `Data transfer out (₹${cheapest.transferCost.toLocaleString("en-IN")}/mo, ${transferSharePercent}%) exceeds 25% of total spend — payload caching or compression yields high leverage.`
    );
  }
  if (avoidableSpendNotes.length === 0) {
    avoidableSpendNotes.push(
      "Workload has minimal off-peak slack and low storage/transfer overhead relative to compute."
    );
  }

  const peakCostHours = [...elasticity.hourly]
    .map((r) => ({
      hour: r.hour,
      rps: r.rps,
      hourlyComputeInr: round2(r.neededInstances * vm.pricePerHour),
    }))
    .sort((a, b) => b.hourlyComputeInr - a.hourlyComputeInr || b.rps - a.rps)
    .slice(0, 6);

  const efficiencyIndicators: FinOpsEfficiencyIndicator[] = [
    {
      id: "capacity-utilisation",
      label: "Capacity Utilisation",
      valuePercent: capacityUtilisationPct,
      formula: "sum(hourlyRps) / sum(activeInstances × effectiveCapacity) × 100",
      definition:
        "Share of provisioned effective 70% compute capacity actively consumed across 24 hours.",
    },
    {
      id: "idle-capacity",
      label: "Idle Headroom Ratio",
      valuePercent: idleCapacityPct,
      formula: "100 - Capacity Utilisation %",
      definition:
        "Unconsumed active capacity held in reserve below the 70% threshold.",
    },
    {
      id: "over-provisioning",
      label: "Fixed-Peak Over-Provisioning",
      valuePercent: Math.max(0, elasticity.overProvisioningWastePercent),
      formula: "(fixedInstHours - dynamicInstHours) / fixedInstHours × 100",
      definition:
        "Percentage of instance-hours wasted if running peak capacity 24×7.",
    },
    {
      id: "elasticity-efficiency",
      label: "Elasticity Efficiency",
      valuePercent: elasticityEfficiencyPct,
      formula: "max(0, (fixedHours - dynamicHours) / fixedHours × 100)",
      definition:
        "Reduction in daily instance-hours achieved through dynamic hourly scaling.",
    },
    {
      id: "reserved-utilisation",
      label: "Reserved Base Utilisation",
      valuePercent: reservedCapacityUtilisationPct,
      formula: "sum(min(needed(h), reservedBase)) / (reservedBase × 24) × 100",
      definition:
        "Hours that baseline 40%-discounted reserved instances stay utilized.",
    },
    {
      id: "cost-efficiency",
      label: "Cost Optimization Index",
      valuePercent: costEfficiencyPct,
      formula: "(fixedPeakTotal - cheapestTotal) / fixedPeakTotal × 100",
      definition:
        "Total monthly spend saved by choosing the cheapest plan over fixed-peak IaaS.",
    },
  ];

  // Cash-flow vs amortized distinction
  const peakRps = Math.max(...workload.hourlyRps, 0);
  const onPremServers = Math.max(
    1,
    Math.ceil(
      peakRps /
        (ABES_RATE_CARD.onPremise.capacityRps *
          SYSTEM_PARAMS.targetUtilisation)
    )
  );
  const initialCapexOutlayInr = round2(
    onPremServers * ABES_RATE_CARD.onPremise.oneTimeCost
  );
  const monthlyUpkeepOpExInr = round2(
    onPremServers * ABES_RATE_CARD.onPremise.monthlyPowerAndUpkeep
  );
  const amortizedMonthlyEquivalentInr = round2(
    initialCapexOutlayInr / ABES_RATE_CARD.onPremise.amortizationMonths +
      monthlyUpkeepOpExInr
  );
  const cloudCandidates = costs.filter((c) => c.category !== "On-Premise");
  const cheapestCloud = cloudCandidates.reduce((min, cur) =>
    cur.totalMonthlyCost < min.totalMonthlyCost ? cur : min
  );

  return {
    unitEconomics: {
      selectedPlanLabel: cheapest.label,
      totalMonthlyCostInr: cheapest.totalMonthlyCost,
      estimatedMonthlyRequests,
      costPer1000RequestsInr,
      computeCostInr: cheapest.computeCost,
      storageCostInr: cheapest.storageCost,
      transferCostInr: cheapest.transferCost,
      computeSharePercent,
      storageSharePercent,
      transferSharePercent,
      reservedCapacityCostInr: mixedPlan.reservedMonthlyCost,
      onDemandBurstCostInr: mixedPlan.onDemandBurstMonthlyCost,
      idleCapacityCostInr,
      estimatedProvisioningWasteInr: idleCapacityCostInr,
      elasticitySavingsInr: Math.max(0, elasticity.moneySavedPerMonth),
      mixedPlanSavingsInr: mixedPlan.savingsVsPureOnDemand,
      assumptions: [
        "Monthly requests assume the 24-hour RPS curve repeats for 30 days (sum(RPS) × 3,600 s/hr × 30 days).",
        "User count (concurrent/enrolled) is tracked separately from monthly request volume and only bills SaaS directly (₹150/user/mo).",
        "All INR values come strictly from the simulated ABES Cloud rate card in src/config/cloudwise.ts.",
      ],
    },
    costDrivers,
    avoidableSpendNotes,
    peakCostHours,
    efficiencyIndicators,
    breakEvenDistinction: {
      initialCapexOutlayInr,
      monthlyUpkeepOpExInr,
      amortizationMonths: ABES_RATE_CARD.onPremise.amortizationMonths,
      amortizedMonthlyEquivalentInr,
      horizonMonths: breakEven.horizonMonths,
      cloudOptionLabel: cheapestCloud.label,
      cloudMonthlyCostInr: cheapestCloud.totalMonthlyCost,
      breakEvenMonth: breakEven.breakEvenMonth,
      cashFlowMonth12OnPremInr: round2(
        initialCapexOutlayInr + 12 * monthlyUpkeepOpExInr
      ),
      cashFlowMonth12CloudInr: round2(12 * cheapestCloud.totalMonthlyCost),
      cashFlowMonth36OnPremInr: round2(
        initialCapexOutlayInr + 36 * monthlyUpkeepOpExInr
      ),
      cashFlowMonth36CloudInr: round2(36 * cheapestCloud.totalMonthlyCost),
    },
  };
}

function cheapestCostOf(est: EstimateResponse): number {
  const opt =
    est.costs.find((c) => c.id === est.cheapestOptionId) ?? est.costs[0];
  return opt.totalMonthlyCost;
}

export function runSensitivityAnalysis(
  rawWorkload: WorkloadInput,
  variable: SensitivityVariable = "traffic-scale"
): SensitivityAnalysisResult {
  const base = normalizeWorkload(rawWorkload);
  const baseEst = runEstimate(base);
  const baselineCostInr = cheapestCostOf(baseEst);

  const buildPoint = (
    label: string,
    factorOrValue: string,
    mutated: WorkloadInput
  ): SensitivityPoint => {
    const est = runEstimate(mutated);
    const total = cheapestCostOf(est);
    const deltaInr = round2(total - baselineCostInr);
    const deltaPercent =
      baselineCostInr > 0 ? round2((deltaInr / baselineCostInr) * 100) : 0;
    return {
      label,
      factorOrValue,
      totalMonthlyCostInr: total,
      deltaInr,
      deltaPercent,
      serviceModel: est.recommendation.serviceModel,
      deploymentModel: est.recommendation.deploymentModel,
    };
  };

  let points: SensitivityPoint[] = [];
  const multipliers = [0.5, 0.75, 1.0, 1.5, 2.0, 3.0];

  switch (variable) {
    case "users":
      points = multipliers.map((m) => {
        const users = Math.max(1, Math.round(base.users * m));
        return buildPoint(`${m}×`, `${users.toLocaleString("en-IN")} users`, {
          ...base,
          users,
        });
      });
      break;
    case "traffic-scale":
      points = multipliers.map((m) =>
        buildPoint(`${m}× RPS`, `${m}× curve`, {
          ...base,
          hourlyRps: base.hourlyRps.map((v) => Math.round(v * m)),
        })
      );
      break;
    case "storageGb":
      points = multipliers.map((m) => {
        const storageGb = Math.max(0, Math.round(base.storageGb * m));
        return buildPoint(`${m}×`, `${storageGb} GB`, {
          ...base,
          storageGb,
        });
      });
      break;
    case "dataOutGb":
      points = multipliers.map((m) => {
        const dataOutGb = Math.max(0, Math.round(base.dataOutGb * m));
        return buildPoint(`${m}×`, `${dataOutGb} GB`, {
          ...base,
          dataOutGb,
        });
      });
      break;
    case "peak-intensity": {
      const peak = Math.max(...base.hourlyRps, 0);
      points = multipliers.map((m) =>
        buildPoint(`${m}× peak`, `${Math.round(peak * m)} peak req/s`, {
          ...base,
          hourlyRps: base.hourlyRps.map((v) =>
            v >= peak * 0.7 ? Math.round(v * m) : v
          ),
        })
      );
      break;
    }
    case "iaasSize":
      points = (["small", "medium", "large"] as IaasSizeKey[]).map((size) => {
        const est = runEstimate({ ...base, iaasSize: size });
        const match =
          est.costs.find((c) => c.id === `iaas-ondemand-${size}`) ??
          est.costs[0];
        const deltaInr = round2(match.totalMonthlyCost - baselineCostInr);
        const deltaPercent =
          baselineCostInr > 0
            ? round2((deltaInr / baselineCostInr) * 100)
            : 0;
        return {
          label: ABES_RATE_CARD.iaas[size].shortLabel,
          factorOrValue: `₹${ABES_RATE_CARD.iaas[size].pricePerHour}/hr`,
          totalMonthlyCostInr: match.totalMonthlyCost,
          deltaInr,
          deltaPercent,
          serviceModel: est.recommendation.serviceModel,
          deploymentModel: est.recommendation.deploymentModel,
        };
      });
      break;
  }

  // Compute swing across all continuous variables (0.5x to 2.0x)
  const swingFor = (mutatedLow: WorkloadInput, mutatedHigh: WorkloadInput) =>
    round2(
      Math.abs(
        cheapestCostOf(runEstimate(mutatedHigh)) -
          cheapestCostOf(runEstimate(mutatedLow))
      )
    );

  const mostInfluentialDrivers = [
    {
      variable: "Traffic Scale (0.5× – 2× RPS)",
      costSwingInr: swingFor(
        { ...base, hourlyRps: base.hourlyRps.map((v) => Math.round(v * 0.5)) },
        { ...base, hourlyRps: base.hourlyRps.map((v) => Math.round(v * 2)) }
      ),
      summary: "Drives hourly VM/PaaS instance-hours directly.",
    },
    {
      variable: "Data Transfer Out (0.5× – 2× GB)",
      costSwingInr: swingFor(
        { ...base, dataOutGb: Math.round(base.dataOutGb * 0.5) },
        { ...base, dataOutGb: Math.round(base.dataOutGb * 2) }
      ),
      summary: `Billed at ₹${ABES_RATE_CARD.dataTransferPerGb}/GB across all cloud tiers.`,
    },
    {
      variable: "Storage Footprint (0.5× – 2× GB)",
      costSwingInr: swingFor(
        { ...base, storageGb: Math.round(base.storageGb * 0.5) },
        { ...base, storageGb: Math.round(base.storageGb * 2) }
      ),
      summary: `Billed at ₹${ABES_RATE_CARD.storagePerGbMonth}/GB-month across all cloud tiers.`,
    },
    {
      variable: "User Count (0.5× – 2× Users)",
      costSwingInr: swingFor(
        { ...base, users: Math.max(1, Math.round(base.users * 0.5)) },
        { ...base, users: Math.round(base.users * 2) }
      ),
      summary: "Directly shifts SaaS subscription & Community Rule D3.",
    },
  ].sort((a, b) => b.costSwingInr - a.costSwingInr);

  return {
    baselineCostInr,
    variable,
    points,
    mostInfluentialDrivers,
  };
}
