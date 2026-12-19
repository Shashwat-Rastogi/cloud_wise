import { ABES_RATE_CARD, SYSTEM_PARAMS } from "@/config/cloudwise";
import {
  calculateInstancesNeeded,
  calculateMonthlyCosts,
  findOptimalMixedPlan,
  normalizeWorkload,
  simulateElasticity,
} from "@/lib/cloudwise-engine";
import type {
  BlastLabConfig,
  BlastLabHourlyPoint,
  BlastLabResult,
  BlastStrategyComparison,
  BlastTrafficPattern,
} from "@/lib/intelligence-types";
import type { WorkloadInput } from "@/lib/types";

export const BLAST_PRESETS: Record<
  BlastTrafficPattern,
  {
    label: string;
    summary: string;
    defaults: Partial<BlastLabConfig>;
  }
> = {
  normal: {
    label: "Normal Traffic",
    summary: "Smooth daytime campus cadence with minimal sudden jumps.",
    defaults: {
      concurrentUsers: 400,
      activeUserPercent: 45,
      requestsPerActiveUserPerMin: 20,
      spikeIntensity: 1.5,
      spikeDurationHours: 4,
      simulationStartHour: 9,
    },
  },
  "flash-crowd": {
    label: "Sudden Flash Crowd",
    summary: "Sharp step jump from calm baseline directly into peak congestion.",
    defaults: {
      concurrentUsers: 700,
      activeUserPercent: 60,
      requestsPerActiveUserPerMin: 25,
      spikeIntensity: 3.0,
      spikeDurationHours: 2,
      simulationStartHour: 10,
    },
  },
  "gradual-increase": {
    label: "Gradual Traffic Increase",
    summary: "Controlled linear ramp allowing the 1-hr scaler time to catch up.",
    defaults: {
      concurrentUsers: 600,
      activeUserPercent: 55,
      requestsPerActiveUserPerMin: 20,
      spikeIntensity: 2.5,
      spikeDurationHours: 6,
      simulationStartHour: 8,
    },
  },
  "exam-result": {
    label: "Exam Result Spike",
    summary: "Intense 10 AM result-publication burst exceeding 2.5x normal demand.",
    defaults: {
      concurrentUsers: 800,
      activeUserPercent: 70,
      requestsPerActiveUserPerMin: 30,
      spikeIntensity: 2.6,
      spikeDurationHours: 3,
      simulationStartHour: 10,
    },
  },
  "registration-deadline": {
    label: "Registration Deadline",
    summary: "Pre-deadline ramp culminating in an intense last-hour surge.",
    defaults: {
      concurrentUsers: 750,
      activeUserPercent: 65,
      requestsPerActiveUserPerMin: 25,
      spikeIntensity: 2.8,
      spikeDurationHours: 4,
      simulationStartHour: 18,
    },
  },
  "unexpected-burst": {
    label: "Unexpected Burst",
    summary: "Two unannounced 1-hour vertical spikes separated by quiet hours.",
    defaults: {
      concurrentUsers: 500,
      activeUserPercent: 50,
      requestsPerActiveUserPerMin: 24,
      spikeIntensity: 3.5,
      spikeDurationHours: 2,
      simulationStartHour: 12,
    },
  },
  "traffic-collapse": {
    label: "Sudden Traffic Collapse",
    summary: "High early demand drops precipitously, isolating scale-down & idle waste.",
    defaults: {
      concurrentUsers: 650,
      activeUserPercent: 60,
      requestsPerActiveUserPerMin: 22,
      spikeIntensity: 2.2,
      spikeDurationHours: 5,
      simulationStartHour: 6,
    },
  },
};

export function normalizeBlastConfig(
  partial?: Partial<BlastLabConfig>
): BlastLabConfig {
  const concurrentUsers = Math.min(
    800,
    Math.max(100, Math.round(Number(partial?.concurrentUsers ?? 500) || 500))
  );
  const requestsPerActiveUserPerMin = Math.min(
    120,
    Math.max(
      1,
      Math.round(Number(partial?.requestsPerActiveUserPerMin ?? 20) || 20)
    )
  );
  const activeUserPercent = Math.min(
    100,
    Math.max(5, Math.round(Number(partial?.activeUserPercent ?? 50) || 50))
  );
  const spikeIntensity = Math.min(
    6,
    Math.max(1, Math.round((Number(partial?.spikeIntensity ?? 2.5) || 2.5) * 10) / 10)
  );
  const spikeDurationHours = Math.min(
    12,
    Math.max(1, Math.round(Number(partial?.spikeDurationHours ?? 3) || 3))
  );
  const simulationStartHour = Math.min(
    23,
    Math.max(0, Math.round(Number(partial?.simulationStartHour ?? 10) || 10))
  );
  const pattern: BlastTrafficPattern =
    partial?.pattern && partial.pattern in BLAST_PRESETS
      ? partial.pattern
      : "flash-crowd";

  return {
    concurrentUsers,
    requestsPerActiveUserPerMin,
    activeUserPercent,
    spikeIntensity,
    spikeDurationHours,
    simulationStartHour,
    pattern,
    iaasSize: partial?.iaasSize ?? "medium",
    storageGb: Math.max(0, Number(partial?.storageGb ?? 60) || 0),
    dataOutGb: Math.max(0, Number(partial?.dataOutGb ?? 150) || 0),
    baseWorkloadName: partial?.baseWorkloadName,
  };
}

export function computeBaselineBlastRps(config: BlastLabConfig): number {
  const raw =
    (config.concurrentUsers *
      (config.activeUserPercent / 100) *
      config.requestsPerActiveUserPerMin) /
    60;
  return Math.max(1, Math.round(raw * 100) / 100);
}

export function generateBlastHourlyCurve(config: BlastLabConfig): number[] {
  const baseRps = computeBaselineBlastRps(config);
  const hours = Array.from({ length: 24 }, () => Math.round(baseRps * 0.45));
  const start = config.simulationStartHour;
  const dur = config.spikeDurationHours;

  for (let h = 0; h < 24; h++) {
    const offset = (h - start + 24) % 24;
    const inWindow = offset < dur;

    switch (config.pattern) {
      case "normal": {
        const daytimeWave =
          h >= 8 && h <= 18
            ? 0.75 + 0.35 * Math.sin(((h - 8) / 10) * Math.PI)
            : 0.35;
        const boost = inWindow ? Math.min(1.5, config.spikeIntensity * 0.75) : 1;
        hours[h] = Math.round(baseRps * daytimeWave * boost);
        break;
      }
      case "flash-crowd": {
        hours[h] = inWindow
          ? Math.round(baseRps * config.spikeIntensity)
          : Math.round(baseRps * 0.4);
        break;
      }
      case "gradual-increase": {
        if (inWindow) {
          const progress = dur > 1 ? offset / (dur - 1) : 1;
          const mult = 1 + (config.spikeIntensity - 1) * progress;
          hours[h] = Math.round(baseRps * mult);
        } else {
          hours[h] = Math.round(baseRps * 0.5);
        }
        break;
      }
      case "exam-result": {
        if (inWindow) {
          const decay = Math.max(0.55, 1 - offset * 0.14);
          hours[h] = Math.round(baseRps * config.spikeIntensity * decay);
        } else if (offset === 23) {
          hours[h] = Math.round(baseRps * 0.75);
        } else {
          hours[h] = Math.round(baseRps * 0.35);
        }
        break;
      }
      case "registration-deadline": {
        if (inWindow) {
          const step = dur > 1 ? Math.pow(offset / (dur - 1), 1.4) : 1;
          hours[h] = Math.round(
            baseRps * (1 + (config.spikeIntensity - 1) * step)
          );
        } else {
          hours[h] = Math.round(baseRps * 0.45);
        }
        break;
      }
      case "unexpected-burst": {
        const secondStart = (start + dur + 3) % 24;
        const secondOffset = (h - secondStart + 24) % 24;
        if (offset === 0 || secondOffset === 0) {
          hours[h] = Math.round(baseRps * config.spikeIntensity);
        } else if (inWindow) {
          hours[h] = Math.round(baseRps * Math.max(1.2, config.spikeIntensity * 0.6));
        } else {
          hours[h] = Math.round(baseRps * 0.35);
        }
        break;
      }
      case "traffic-collapse": {
        if (inWindow) {
          hours[h] = Math.round(baseRps * config.spikeIntensity);
        } else {
          hours[h] = Math.round(baseRps * 0.12);
        }
        break;
      }
    }
  }

  return hours;
}

export function runBlastLabSimulation(
  rawConfig?: Partial<BlastLabConfig>,
  overrideHourlyRps?: number[]
): BlastLabResult {
  const config = normalizeBlastConfig(rawConfig);
  const baselineSteadyRps = computeBaselineBlastRps(config);
  const syntheticHourlyRps =
    Array.isArray(overrideHourlyRps) && overrideHourlyRps.length === 24
      ? overrideHourlyRps.map((v) => Math.max(0, Math.round(Number(v) || 0)))
      : generateBlastHourlyCurve(config);

  const vm = ABES_RATE_CARD.iaas[config.iaasSize];
  const baseWorkload: Required<WorkloadInput> = normalizeWorkload({
    name: config.baseWorkloadName ?? `${BLAST_PRESETS[config.pattern].label} Blast`,
    users: config.concurrentUsers,
    hourlyRps: syntheticHourlyRps,
    storageGb: config.storageGb,
    dataOutGb: config.dataOutGb,
    needsOsControl: false,
    dataMustStayOnCampus: false,
    iaasSize: config.iaasSize,
    proactiveBuffer: false,
  });

  // Reuse canonical CloudWise calculation engines directly
  const elasticityStd = simulateElasticity(baseWorkload, config.iaasSize);
  const elasticityBuffer = simulateElasticity(
    { ...baseWorkload, proactiveBuffer: true },
    config.iaasSize
  );
  const costsStd = calculateMonthlyCosts(baseWorkload);
  const mixed = findOptimalMixedPlan(baseWorkload);

  const storageCost =
    Math.round(config.storageGb * ABES_RATE_CARD.storagePerGbMonth * 100) / 100;
  const transferCost =
    Math.round(config.dataOutGb * ABES_RATE_CARD.dataTransferPerGb * 100) / 100;

  const fixedComputeCost =
    elasticityStd.fixedPeakInstances *
    SYSTEM_PARAMS.hoursPerMonth *
    vm.pricePerHour;
  const fixedTotalCost = Math.round((fixedComputeCost + storageCost + transferCost) * 100) / 100;

  const onDemandOption = costsStd.find(
    (c) => c.id === `iaas-ondemand-${config.iaasSize}`
  )!;

  const bufferComputeCost =
    elasticityBuffer.totalDynamicInstanceHours *
    SYSTEM_PARAMS.daysPerMonth *
    vm.pricePerHour;
  const bufferTotalCost =
    Math.round((bufferComputeCost + storageCost + transferCost) * 100) / 100;

  const effectiveCap = elasticityStd.effectiveCapacityPerInstance;

  const hourly: BlastLabHourlyPoint[] = elasticityStd.hourly.map((row) => {
    const pendingInstances = Math.max(0, row.neededInstances - row.activeInstances);
    const availableCapacityRps = Math.round(row.activeInstances * effectiveCap);
    const headroomRps = Math.max(0, availableCapacityRps - row.rps);
    const capacityDeficitRps = Math.max(0, row.rps - availableCapacityRps);
    const capacityDeficitPercent =
      row.rps > 0
        ? Math.round((capacityDeficitRps / row.rps) * 1000) / 10
        : 0;

    return {
      hour: row.hour,
      offeredRps: row.rps,
      requiredInstances: row.neededInstances,
      activeInstances: row.activeInstances,
      pendingInstances,
      fixedPeakInstances: row.fixedPeakInstances,
      availableCapacityRps,
      headroomRps,
      capacityDeficitRps,
      capacityDeficitPercent,
      slaBreach: row.slaBreach,
      formulaNote: `max(1, ceil(${row.rps} / (${vm.capacityRps} × 0.70))) = ${row.neededInstances}; active(${row.hour}) = ${row.activeInstances}${
        pendingInstances > 0
          ? ` (+${pendingInstances} booting for next hour)`
          : ""
      }`,
    };
  });

  const highestDeficitRow = hourly.reduce(
    (best, cur) =>
      cur.capacityDeficitRps > best.capacityDeficitRps ? cur : best,
    hourly[0]
  );

  const strategies: BlastStrategyComparison[] = [
    {
      id: "fixed-peak",
      label: "Fixed Peak Provisioning",
      monthlyCostInr: fixedTotalCost,
      peakCapacityRps: Math.round(elasticityStd.fixedPeakInstances * effectiveCap),
      wastePercent: elasticityStd.overProvisioningWastePercent,
      slaBreachHours: 0,
      notes: `${elasticityStd.fixedPeakInstances} ${vm.shortLabel} running 720 hrs/month.`,
    },
    {
      id: "auto-elasticity",
      label: "Automatic Elasticity (1-hr delay)",
      monthlyCostInr: onDemandOption.totalMonthlyCost,
      peakCapacityRps: Math.round(elasticityStd.fixedPeakInstances * effectiveCap),
      wastePercent: 0,
      slaBreachHours: elasticityStd.totalSlaBreachHours,
      notes: `${elasticityStd.totalDynamicInstanceHours} dynamic inst-hrs/day; lags 1 hour on scale-up.`,
    },
    {
      id: "elasticity-buffer",
      label: "Elasticity +1 Standby Buffer",
      monthlyCostInr: bufferTotalCost,
      peakCapacityRps: Math.round(
        (elasticityStd.fixedPeakInstances + 1) * effectiveCap
      ),
      wastePercent: Math.abs(elasticityBuffer.overProvisioningWastePercent),
      slaBreachHours: elasticityBuffer.totalSlaBreachHours,
      notes: `Keeps +1 warm standby instance every hour to absorb sharp surges.`,
    },
    {
      id: "mixed-plan",
      label: "Mixed Reserved + On-Demand",
      monthlyCostInr: mixed.totalMonthlyCost,
      peakCapacityRps: Math.round(elasticityStd.fixedPeakInstances * effectiveCap),
      wastePercent: elasticityStd.overProvisioningWastePercent,
      slaBreachHours: elasticityStd.totalSlaBreachHours,
      notes: `${mixed.reservedBaseCount} reserved base + on-demand burst (saves ₹${mixed.savingsVsPureOnDemand.toLocaleString("en-IN")}/mo vs On-Demand).`,
    },
  ];

  const peakOfferedRps = Math.max(...syntheticHourlyRps, 0);
  const firstBreach = hourly.find((h) => h.slaBreach) ?? null;

  const firstFailureExplanation = firstBreach
    ? `First capacity shortfall occurs at ${String(firstBreach.hour).padStart(
        2,
        "0"
      )}:00 when offered load reaches ${firstBreach.offeredRps} req/s (requiring ${firstBreach.requiredInstances} instances at 70% target utilisation), while the 1-hour provisioning delay leaves only ${firstBreach.activeInstances} active instance(s) (${firstBreach.availableCapacityRps} req/s capacity) until ${String(
        (firstBreach.hour + 1) % 24
      ).padStart(2, "0")}:00 — creating a ${firstBreach.capacityDeficitRps} req/s (${firstBreach.capacityDeficitPercent}%) deficit.`
    : `All 24 simulated hours stay within available 70% target capacity (${effectiveCap} req/s per ${vm.shortLabel}) with zero SLA breach hours.`;

  return {
    config,
    assumptionFormula: `RPS = ${config.concurrentUsers} × (${config.activeUserPercent}% / 100) × ${config.requestsPerActiveUserPerMin} / 60 = ${baselineSteadyRps} req/s baseline`,
    baselineSteadyRps,
    peakOfferedRps,
    hourly,
    peakRequiredInstances: elasticityStd.fixedPeakInstances,
    fixedPeakInstances: elasticityStd.fixedPeakInstances,
    highestDeficitRps: highestDeficitRow.capacityDeficitRps,
    highestDeficitHour:
      highestDeficitRow.capacityDeficitRps > 0 ? highestDeficitRow.hour : null,
    slaBreachHours: elasticityStd.slaBreachHours,
    overProvisioningWastePercent: elasticityStd.overProvisioningWastePercent,
    elasticitySavingsInr: elasticityStd.moneySavedPerMonth,
    firstFailureExplanation,
    strategies,
    syntheticHourlyRps,
  };
}
