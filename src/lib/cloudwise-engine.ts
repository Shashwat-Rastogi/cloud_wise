import {
  ABES_RATE_CARD,
  SYSTEM_PARAMS,
  type IaasSizeKey,
} from "@/config/cloudwise";
import type {
  AnalysingOptionKey,
  BreakEvenPoint,
  BreakEvenSensitivityPoint,
  CostOptionBreakdown,
  DecisionRuleMatch,
  ElasticitySummary,
  EstimateResponse,
  HourlySimulationRow,
  MixedPlanResult,
  OnPremSizingMode,
  RecommendationResult,
  WorkloadInput,
} from "@/lib/types";

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function normalizeWorkload(input: WorkloadInput): Required<WorkloadInput> {
  const hourly = Array.from({ length: SYSTEM_PARAMS.hoursPerDay }, (_, idx) => {
    const raw = Number(input.hourlyRps?.[idx] ?? 0);
    return Number.isFinite(raw) && raw >= 0 ? Math.round(raw) : 0;
  });

  return {
    name: (input.name ?? "Untitled Workload").trim() || "Untitled Workload",
    users: Math.max(1, Math.round(Number(input.users) || 1)),
    hourlyRps: hourly,
    storageGb: Math.max(0, Number(input.storageGb) || 0),
    dataOutGb: Math.max(0, Number(input.dataOutGb) || 0),
    needsOsControl: Boolean(input.needsOsControl),
    dataMustStayOnCampus: Boolean(input.dataMustStayOnCampus),
    iaasSize: input.iaasSize ?? "medium",
    proactiveBuffer: Boolean(input.proactiveBuffer),
    analysingOption: input.analysingOption ?? (`iaas-${input.iaasSize ?? "medium"}` as AnalysingOptionKey),
    onPremSizingMode: input.onPremSizingMode ?? "match-selected",
    onPremCustomServers: Math.max(1, Math.min(1000, Math.round(Number(input.onPremCustomServers) || 1))),
  };
}

export interface AnalysingOptionSpec {
  id: AnalysingOptionKey;
  label: string;
  chipLabel: string;
  capacityRps: number;
  effectiveCapacityRps: number;
  pricePerHour: number;
  isPaas: boolean;
  iaasSize: IaasSizeKey;
}

export const ANALYSING_OPTIONS: readonly AnalysingOptionKey[] = [
  "iaas-small",
  "iaas-medium",
  "iaas-large",
  "paas",
] as const;

export function getAnalysingOptionSpec(
  option: AnalysingOptionKey | IaasSizeKey
): AnalysingOptionSpec {
  if (option === "paas") {
    return {
      id: "paas",
      label: ABES_RATE_CARD.paas.label,
      chipLabel: "PaaS App Instance (150 req/s)",
      capacityRps: ABES_RATE_CARD.paas.capacityRps,
      effectiveCapacityRps:
        Math.round(
          ABES_RATE_CARD.paas.capacityRps * SYSTEM_PARAMS.targetUtilisation * 1e6
        ) / 1e6,
      pricePerHour: ABES_RATE_CARD.paas.pricePerHour,
      isPaas: true,
      iaasSize: "medium",
    };
  }
  const sizeKey: IaasSizeKey =
    option === "iaas-small"
      ? "small"
      : option === "iaas-medium"
        ? "medium"
        : option === "iaas-large"
          ? "large"
          : option;
  const vm = ABES_RATE_CARD.iaas[sizeKey];
  return {
    id: `iaas-${sizeKey}` as AnalysingOptionKey,
    label: vm.label,
    chipLabel: vm.label,
    capacityRps: vm.capacityRps,
    effectiveCapacityRps:
      Math.round(vm.capacityRps * SYSTEM_PARAMS.targetUtilisation * 1e6) / 1e6,
    pricePerHour: vm.pricePerHour,
    isPaas: false,
    iaasSize: sizeKey,
  };
}

export function resolveDefaultAnalysingOption(
  recommendation: RecommendationResult,
  costs: CostOptionBreakdown[],
  preferredIaasSize: IaasSizeKey = "medium"
): AnalysingOptionKey {
  if (recommendation.serviceModel === "IaaS") {
    return `iaas-${preferredIaasSize}` as AnalysingOptionKey;
  }
  const iaasCosts = costs.filter((c) => c.category === "IaaS On-Demand");
  if (iaasCosts.length > 0) {
    const lowest = iaasCosts.reduce((min, cur) =>
      cur.totalMonthlyCost < min.totalMonthlyCost ? cur : min
    );
    if (lowest.id === "iaas-ondemand-small") return "iaas-small";
    if (lowest.id === "iaas-ondemand-medium") return "iaas-medium";
    if (lowest.id === "iaas-ondemand-large") return "iaas-large";
  }
  return "iaas-small";
}

export function calculateInstancesNeeded(
  rps: number,
  instanceCapacityRps: number,
  targetUtilisation = SYSTEM_PARAMS.targetUtilisation,
  minimumInstances = SYSTEM_PARAMS.minimumInstances
): number {
  const effectiveCapacity =
    Math.round(instanceCapacityRps * targetUtilisation * 1e6) / 1e6;
  if (effectiveCapacity <= 0) return minimumInstances;
  const needed = Math.ceil(rps / effectiveCapacity);
  return Math.max(minimumInstances, needed);
}

export function evaluateRecommendation(
  workload: Required<WorkloadInput>
): RecommendationResult {
  const peakRps = Math.max(...workload.hourlyRps, 0);
  const reasons: string[] = [];

  // Service model rules
  const isIaas = workload.needsOsControl;
  const isSaas = !workload.needsOsControl && workload.users <= 100 && peakRps <= 50;
  const isPaas = !isIaas && !isSaas;

  const serviceModel = isIaas ? "IaaS" : isSaas ? "SaaS" : "PaaS";

  if (isIaas) {
    reasons.push(
      "OS-level control is required, so IaaS is recommended for full VM and kernel access."
    );
  } else if (isSaas) {
    reasons.push(
      "Small user base (≤ 100) and light peak traffic (≤ 50 req/s) without OS control fit turnkey SaaS."
    );
  } else {
    reasons.push(
      "No OS-level control is needed and variable traffic benefits from managed PaaS auto-scaling."
    );
  }

  // Deployment model rules
  const isHybrid = workload.dataMustStayOnCampus && peakRps > 280;
  const isPrivate = workload.dataMustStayOnCampus && peakRps <= 280;
  const isCommunity = !workload.dataMustStayOnCampus && workload.users >= 1000;
  const isPublic = !isHybrid && !isPrivate && !isCommunity;

  const deploymentModel = isHybrid
    ? "Hybrid"
    : isPrivate
      ? "Private"
      : isCommunity
        ? "Community"
        : "Public";

  if (isHybrid) {
    reasons.push(
      `Data must stay on campus, and peak traffic (${peakRps} req/s > 280 req/s) needs public cloud burst capacity → Hybrid.`
    );
  } else if (isPrivate) {
    reasons.push(
      `Data must stay on campus and peak traffic (${peakRps} req/s ≤ 280 req/s) fits within a single on-campus server → Private.`
    );
  } else if (isCommunity) {
    reasons.push(
      `Large institutional user base (${workload.users} users ≥ 1,000) without strict campus lock-in fits a shared Community cloud.`
    );
  } else {
    reasons.push(
      "No campus data-residency restriction; Public cloud delivers maximum elasticity and pay-as-you-go savings."
    );
  }

  const rulesEvaluated: DecisionRuleMatch[] = [
    {
      id: "S1",
      title: "OS-Level Control → IaaS",
      condition: "needsOsControl == true",
      outcome: "Service Model: IaaS",
      matched: isIaas,
    },
    {
      id: "S2",
      title: "Small Turnkey Workload → SaaS",
      condition: "needsOsControl == false AND users <= 100 AND peakRps <= 50",
      outcome: "Service Model: SaaS",
      matched: isSaas,
    },
    {
      id: "S3",
      title: "Managed Elastic App → PaaS",
      condition: "Otherwise (no OS control needed)",
      outcome: "Service Model: PaaS",
      matched: isPaas,
    },
    {
      id: "D1",
      title: "On-Campus + High Peak → Hybrid",
      condition: "dataMustStayOnCampus == true AND peakRps > 280",
      outcome: "Deployment Model: Hybrid",
      matched: isHybrid,
    },
    {
      id: "D2",
      title: "On-Campus + Moderate Peak → Private",
      condition: "dataMustStayOnCampus == true AND peakRps <= 280",
      outcome: "Deployment Model: Private",
      matched: isPrivate,
    },
    {
      id: "D3",
      title: "Institution Scale → Community",
      condition: "dataMustStayOnCampus == false AND users >= 1000",
      outcome: "Deployment Model: Community",
      matched: isCommunity,
    },
    {
      id: "D4",
      title: "Unrestricted Elastic Workload → Public",
      condition: "Otherwise",
      outcome: "Deployment Model: Public",
      matched: isPublic,
    },
  ];

  return {
    serviceModel,
    deploymentModel,
    reasons,
    rulesEvaluated,
  };
}

export function simulateElasticity(
  workload: Required<WorkloadInput>,
  sizeOrOption: IaasSizeKey | AnalysingOptionKey = workload.iaasSize
): ElasticitySummary {
  const spec = getAnalysingOptionSpec(sizeOrOption);
  const effectiveCap = spec.effectiveCapacityRps;

  const neededList = workload.hourlyRps.map((rps) =>
    calculateInstancesNeeded(rps, spec.capacityRps)
  );
  const fixedPeakInstances = Math.max(...neededList, SYSTEM_PARAMS.minimumInstances);

  const hourly: HourlySimulationRow[] = workload.hourlyRps.map((rps, hour) => {
    const needed = neededList[hour];
    // Scale-up delay of 1 hour: a new instance serves traffic only from the next hour.
    const baseActive = hour === 0 ? needed : Math.min(needed, neededList[hour - 1]);
    const active = workload.proactiveBuffer ? baseActive + 1 : baseActive;
    const capacityProvidedRps = Math.round(active * effectiveCap);
    const slaBreach = active < needed;
    const unservedRps = slaBreach ? Math.max(0, Math.round(rps - capacityProvidedRps)) : 0;

    return {
      hour,
      rps,
      neededInstances: needed,
      activeInstances: active,
      fixedPeakInstances,
      capacityProvidedRps,
      slaBreach,
      unservedRps,
    };
  });

  const totalDynamicInstanceHours = hourly.reduce(
    (sum, row) => sum + (workload.proactiveBuffer ? row.activeInstances : row.neededInstances),
    0
  );
  const totalFixedInstanceHours = fixedPeakInstances * SYSTEM_PARAMS.hoursPerDay;

  const overProvisioningWastePercent =
    totalFixedInstanceHours > 0
      ? round2(
          ((totalFixedInstanceHours - totalDynamicInstanceHours) /
            totalFixedInstanceHours) *
            100
        )
      : 0;

  const moneySavedPerMonth = round2(
    (totalFixedInstanceHours - totalDynamicInstanceHours) *
      SYSTEM_PARAMS.daysPerMonth *
      spec.pricePerHour
  );

  const slaBreachHours = hourly.filter((r) => r.slaBreach).map((r) => r.hour);

  return {
    instanceLabel: spec.label,
    instanceCapacityRps: spec.capacityRps,
    effectiveCapacityPerInstance: effectiveCap,
    hourly,
    fixedPeakInstances,
    totalDynamicInstanceHours,
    totalFixedInstanceHours,
    overProvisioningWastePercent,
    moneySavedPerMonth,
    slaBreachHours,
    totalSlaBreachHours: slaBreachHours.length,
  };
}

export function calculateMonthlyCosts(
  workload: Required<WorkloadInput>
): CostOptionBreakdown[] {
  const storageCost = round2(
    workload.storageGb * ABES_RATE_CARD.storagePerGbMonth
  );
  const transferCost = round2(
    workload.dataOutGb * ABES_RATE_CARD.dataTransferPerGb
  );

  const options: CostOptionBreakdown[] = [];

  // 1. On-demand IaaS (Small, Medium, Large)
  (["small", "medium", "large"] as const).forEach((sizeKey) => {
    const vm = ABES_RATE_CARD.iaas[sizeKey];
    const dailyHours = workload.hourlyRps.reduce(
      (sum, rps) => sum + calculateInstancesNeeded(rps, vm.capacityRps),
      0
    );
    const computeCost = round2(
      dailyHours * SYSTEM_PARAMS.daysPerMonth * vm.pricePerHour
    );
    options.push({
      id: `iaas-ondemand-${sizeKey}`,
      label: `${vm.label} (On-Demand)`,
      category: "IaaS On-Demand",
      computeCost,
      storageCost,
      transferCost,
      totalMonthlyCost: round2(computeCost + storageCost + transferCost),
      notes: `${dailyHours} instance-hrs/day × 30 days @ ₹${vm.pricePerHour}/hr`,
    });
  });

  // 2. Reserved IaaS (for the chosen IaaS size, charged all 720 hrs at 40% off)
  const chosenVm = ABES_RATE_CARD.iaas[workload.iaasSize];
  const peakForChosen = Math.max(
    ...workload.hourlyRps.map((rps) =>
      calculateInstancesNeeded(rps, chosenVm.capacityRps)
    ),
    SYSTEM_PARAMS.minimumInstances
  );
  const reservedHourly =
    chosenVm.pricePerHour * (1 - ABES_RATE_CARD.reservedIaasDiscount);
  const reservedCompute = round2(
    peakForChosen * SYSTEM_PARAMS.hoursPerMonth * reservedHourly
  );
  options.push({
    id: `iaas-reserved-${workload.iaasSize}`,
    label: `${chosenVm.shortLabel} Reserved (40% off)`,
    category: "IaaS Reserved",
    computeCost: reservedCompute,
    storageCost,
    transferCost,
    totalMonthlyCost: round2(reservedCompute + storageCost + transferCost),
    notes: `${peakForChosen} peak instance(s) × 720 hrs @ ₹${round2(reservedHourly)}/hr`,
  });

  // 3. PaaS App Instance
  const paasDailyHours = workload.hourlyRps.reduce(
    (sum, rps) =>
      sum + calculateInstancesNeeded(rps, ABES_RATE_CARD.paas.capacityRps),
    0
  );
  const paasCompute = round2(
    paasDailyHours * SYSTEM_PARAMS.daysPerMonth * ABES_RATE_CARD.paas.pricePerHour
  );
  options.push({
    id: "paas",
    label: ABES_RATE_CARD.paas.label,
    category: "PaaS",
    computeCost: paasCompute,
    storageCost,
    transferCost,
    totalMonthlyCost: round2(paasCompute + storageCost + transferCost),
    notes: `${paasDailyHours} instance-hrs/day × 30 days @ ₹${ABES_RATE_CARD.paas.pricePerHour}/hr`,
  });

  // 4. SaaS Subscription
  const saasCompute = round2(
    workload.users * ABES_RATE_CARD.saas.pricePerUserPerMonth
  );
  options.push({
    id: "saas",
    label: ABES_RATE_CARD.saas.label,
    category: "SaaS",
    computeCost: saasCompute,
    storageCost,
    transferCost,
    totalMonthlyCost: round2(saasCompute + storageCost + transferCost),
    notes: `${workload.users} users × ₹${ABES_RATE_CARD.saas.pricePerUserPerMonth}/user/mo`,
  });

  // 5. On-Premise Server (= VM Large, amortized over 36 months + ₹3,000/mo power & upkeep)
  const peakRps = Math.max(...workload.hourlyRps, 0);
  const serversNeeded = calculateInstancesNeeded(
    peakRps,
    ABES_RATE_CARD.onPremise.capacityRps
  );
  const amortizedMonthlyPerServer =
    ABES_RATE_CARD.onPremise.oneTimeCost /
      ABES_RATE_CARD.onPremise.amortizationMonths +
    ABES_RATE_CARD.onPremise.monthlyPowerAndUpkeep;
  const onPremCompute = round2(serversNeeded * amortizedMonthlyPerServer);
  options.push({
    id: "on-premise",
    label: ABES_RATE_CARD.onPremise.label,
    category: "On-Premise",
    computeCost: onPremCompute,
    storageCost: 0,
    transferCost: 0,
    totalMonthlyCost: onPremCompute,
    notes: `${serversNeeded} server(s): ₹2,40,000 ÷ 36 mo + ₹3,000/mo upkeep`,
  });

  return options;
}

export function findOptimalMixedPlan(
  workload: Required<WorkloadInput>,
  sizeOrOption: IaasSizeKey | AnalysingOptionKey = workload.iaasSize
): MixedPlanResult {
  const spec = getAnalysingOptionSpec(sizeOrOption);
  const storageCost = round2(
    workload.storageGb * ABES_RATE_CARD.storagePerGbMonth
  );
  const transferCost = round2(
    workload.dataOutGb * ABES_RATE_CARD.dataTransferPerGb
  );

  if (spec.isPaas) {
    const dailyPaasHours = workload.hourlyRps.reduce(
      (sum, rps) => sum + calculateInstancesNeeded(rps, spec.capacityRps),
      0
    );
    const paasCompute = round2(
      dailyPaasHours * SYSTEM_PARAMS.daysPerMonth * spec.pricePerHour
    );
    return {
      iaasSize: workload.iaasSize,
      available: false,
      unavailableReason: "Reserved pricing not available for PaaS",
      reservedBaseCount: 0,
      reservedMonthlyCost: 0,
      onDemandBurstMonthlyCost: paasCompute,
      storageCost,
      transferCost,
      totalMonthlyCost: round2(paasCompute + storageCost + transferCost),
      savingsVsPureOnDemand: 0,
      savingsVsPureReserved: 0,
    };
  }

  const sizeKey = spec.iaasSize;
  const vm = ABES_RATE_CARD.iaas[sizeKey];
  const needed = workload.hourlyRps.map((rps) =>
    calculateInstancesNeeded(rps, vm.capacityRps)
  );
  const peak = Math.max(...needed, SYSTEM_PARAMS.minimumInstances);
  const reservedRate =
    vm.pricePerHour * (1 - ABES_RATE_CARD.reservedIaasDiscount);

  let best: MixedPlanResult | null = null;

  for (let reservedBase = 0; reservedBase <= peak; reservedBase++) {
    const reservedMonthlyCost = round2(
      reservedBase * SYSTEM_PARAMS.hoursPerMonth * reservedRate
    );
    const burstDailyHours = needed.reduce(
      (sum, n) => sum + Math.max(0, n - reservedBase),
      0
    );
    const onDemandBurstMonthlyCost = round2(
      burstDailyHours * SYSTEM_PARAMS.daysPerMonth * vm.pricePerHour
    );
    const totalMonthlyCost = round2(
      reservedMonthlyCost + onDemandBurstMonthlyCost + storageCost + transferCost
    );

    if (!best || totalMonthlyCost < best.totalMonthlyCost) {
      best = {
        iaasSize: sizeKey,
        available: true,
        reservedBaseCount: reservedBase,
        reservedMonthlyCost,
        onDemandBurstMonthlyCost,
        storageCost,
        transferCost,
        totalMonthlyCost,
        savingsVsPureOnDemand: 0,
        savingsVsPureReserved: 0,
      };
    }
  }

  const pureOnDemand = round2(
    needed.reduce((s, n) => s + n, 0) *
      SYSTEM_PARAMS.daysPerMonth *
      vm.pricePerHour +
      storageCost +
      transferCost
  );
  const pureReserved = round2(
    peak * SYSTEM_PARAMS.hoursPerMonth * reservedRate +
      storageCost +
      transferCost
  );

  const result = best!;
  result.savingsVsPureOnDemand = round2(pureOnDemand - result.totalMonthlyCost);
  result.savingsVsPureReserved = round2(pureReserved - result.totalMonthlyCost);
  return result;
}

export function getOnPremEffectiveCapacity(): number {
  return (
    Math.round(
      ABES_RATE_CARD.iaas.large.capacityRps * SYSTEM_PARAMS.targetUtilisation * 1e6
    ) / 1e6
  );
}

export interface OnPremSizingParams {
  mode: OnPremSizingMode;
  peakRps: number;
  selectedCloudPeakInstances: number;
  selectedEffectiveCapacityRps: number;
  proactiveBuffer: boolean;
  customServers?: number;
}

export function computeOnPremServerCount(params: OnPremSizingParams): number {
  const onPremEffectiveCap = getOnPremEffectiveCapacity();
  if (params.mode === "custom") {
    return Math.max(1, Math.min(1000, Math.round(params.customServers ?? 1)));
  }
  if (params.mode === "match-peak") {
    return Math.max(
      SYSTEM_PARAMS.minimumInstances,
      Math.ceil(params.peakRps / onPremEffectiveCap)
    );
  }
  const matchedCap =
    params.selectedCloudPeakInstances * params.selectedEffectiveCapacityRps;
  const baseServers = Math.ceil(matchedCap / onPremEffectiveCap);
  return Math.max(
    SYSTEM_PARAMS.minimumInstances,
    baseServers + (params.proactiveBuffer ? 1 : 0)
  );
}

function getSelectedCloudMonthlyCost(
  workload: Required<WorkloadInput>,
  costs: CostOptionBreakdown[],
  targetAnalysingOption?: AnalysingOptionKey
): CostOptionBreakdown {
  const cloudCandidates = costs.filter((c) => c.category !== "On-Premise");
  const targetCostId = targetAnalysingOption
    ? targetAnalysingOption === "paas"
      ? "paas"
      : `iaas-ondemand-${getAnalysingOptionSpec(targetAnalysingOption).iaasSize}`
    : null;
  if (targetCostId) {
    const found = cloudCandidates.find((c) => c.id === targetCostId);
    if (found) return found;
  }
  return cloudCandidates.reduce((min, cur) =>
    cur.totalMonthlyCost < min.totalMonthlyCost ? cur : min
  );
}

function findBreakEvenMonthForRates(
  cloudMonthlyCost: number,
  serversNeeded: number,
  horizonMonths: number
): { breakEvenMonth: number | null; series: BreakEvenPoint[] } {
  const series: BreakEvenPoint[] = [];
  let breakEvenMonth: number | null = null;

  for (let month = 1; month <= horizonMonths; month++) {
    const cloudCumulative = round2(month * cloudMonthlyCost);
    const onPremiseCumulative = round2(
      serversNeeded *
        (ABES_RATE_CARD.onPremise.oneTimeCost +
          month * ABES_RATE_CARD.onPremise.monthlyPowerAndUpkeep)
    );
    if (breakEvenMonth === null && onPremiseCumulative <= cloudCumulative) {
      breakEvenMonth = month;
    }
    series.push({ month, cloudCumulative, onPremiseCumulative });
  }

  return { breakEvenMonth, series };
}

export function calculateBreakEven(
  workload: Required<WorkloadInput>,
  costs: CostOptionBreakdown[],
  horizonMonths = 48,
  targetAnalysingOption?: AnalysingOptionKey,
  sizingConfig?: {
    mode?: OnPremSizingMode;
    customServers?: number;
    selectedElasticity?: ElasticitySummary;
  }
) {
  const targetCloud = getSelectedCloudMonthlyCost(
    workload,
    costs,
    targetAnalysingOption
  );
  const peakRps = Math.max(...workload.hourlyRps, 0);
  const activeOption = targetAnalysingOption ?? (`iaas-${workload.iaasSize}` as AnalysingOptionKey);
  const optionSpec = getAnalysingOptionSpec(activeOption);
  const activeElasticity =
    sizingConfig?.selectedElasticity ?? simulateElasticity(workload, activeOption);
  const mode: OnPremSizingMode = sizingConfig?.mode ?? "match-peak";

  const serversNeeded = computeOnPremServerCount({
    mode,
    peakRps,
    selectedCloudPeakInstances: activeElasticity.fixedPeakInstances,
    selectedEffectiveCapacityRps: optionSpec.effectiveCapacityRps,
    proactiveBuffer: workload.proactiveBuffer,
    customServers: sizingConfig?.customServers ?? workload.onPremCustomServers,
  });

  const { breakEvenMonth, series } = findBreakEvenMonthForRates(
    targetCloud.totalMonthlyCost,
    serversNeeded,
    horizonMonths
  );

  const onPremEffCap = getOnPremEffectiveCapacity();
  const serverWord = serversNeeded === 1 ? "server" : "servers";
  const sizingAssumptionText =
    mode === "custom"
      ? `Custom on-prem server count: ${serversNeeded} ${serverWord} (${serversNeeded * onPremEffCap} req/s @ 70%)`
      : mode === "match-peak"
        ? `On-prem matched to ${peakRps} req/s peak demand: ${serversNeeded} ${serverWord}`
        : `On-prem sized for ${peakRps} req/s peak (${activeElasticity.fixedPeakInstances} × ${optionSpec.effectiveCapacityRps} req/s cloud capacity${workload.proactiveBuffer ? " + 1 spare" : ""}): ${serversNeeded} ${serverWord}`;

  const sensitivity: BreakEvenSensitivityPoint[] = [1, 2, 4].map(
    (multiplier) => {
      const scaledHourly = workload.hourlyRps.map((r) => Math.round(r * multiplier));
      const scaledWorkload: Required<WorkloadInput> = {
        ...workload,
        hourlyRps: scaledHourly,
      };
      const scaledPeak = Math.max(...scaledHourly, 0);
      const scaledCosts = calculateMonthlyCosts(scaledWorkload);
      const scaledCloud = getSelectedCloudMonthlyCost(
        scaledWorkload,
        scaledCosts,
        targetAnalysingOption
      );
      const scaledPeakInstances = Math.max(
        ...scaledHourly.map((r) =>
          calculateInstancesNeeded(r, optionSpec.capacityRps)
        ),
        SYSTEM_PARAMS.minimumInstances
      );
      const scaledServers = computeOnPremServerCount({
        mode,
        peakRps: scaledPeak,
        selectedCloudPeakInstances: scaledPeakInstances,
        selectedEffectiveCapacityRps: optionSpec.effectiveCapacityRps,
        proactiveBuffer: workload.proactiveBuffer,
        customServers: sizingConfig?.customServers ?? workload.onPremCustomServers,
      });
      const res = findBreakEvenMonthForRates(
        scaledCloud.totalMonthlyCost,
        scaledServers,
        horizonMonths
      );
      return {
        label: multiplier === 1 ? "Current traffic" : `Traffic ×${multiplier}`,
        multiplier,
        peakRps: scaledPeak,
        serversUsed: scaledServers,
        breakEvenMonth: res.breakEvenMonth,
      };
    }
  );

  return {
    breakEvenMonth,
    horizonMonths,
    cloudOptionLabel: targetCloud.label,
    serversUsed: serversNeeded,
    sizingMode: mode,
    sizingAssumptionText,
    sensitivity,
    series,
  };
}

export interface EstimateRunOptions {
  analysingOption?: AnalysingOptionKey;
  onPremSizingMode?: OnPremSizingMode;
  onPremCustomServers?: number;
}

export function runEstimate(
  rawInput: WorkloadInput,
  options?: EstimateRunOptions
): EstimateResponse {
  const explicitOption = options?.analysingOption ?? rawInput.analysingOption;
  const explicitMode = options?.onPremSizingMode ?? rawInput.onPremSizingMode;
  const explicitCustom = options?.onPremCustomServers ?? rawInput.onPremCustomServers;
  const workload = normalizeWorkload(rawInput);
  const recommendation = evaluateRecommendation(workload);
  const costs = calculateMonthlyCosts(workload);
  const cheapestOption = costs.reduce((min, cur) =>
    cur.totalMonthlyCost < min.totalMonthlyCost ? cur : min
  );
  const elasticity = simulateElasticity(
    workload,
    explicitOption ?? workload.iaasSize
  );
  const breakEven = calculateBreakEven(workload, costs, 48, explicitOption, {
    mode: explicitMode ?? "match-peak",
    customServers: explicitCustom,
    selectedElasticity: elasticity,
  });
  const mixedPlan = findOptimalMixedPlan(
    workload,
    explicitOption ?? workload.iaasSize
  );

  return {
    workload,
    ...(explicitOption ? { analysingOption: explicitOption } : {}),
    recommendation,
    costs,
    cheapestOptionId: cheapestOption.id,
    elasticity,
    breakEven,
    mixedPlan,
  };
}
