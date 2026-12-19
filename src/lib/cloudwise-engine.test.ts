import { describe, expect, it } from "vitest";
import {
  calculateInstancesNeeded,
  runEstimate,
} from "@/lib/cloudwise-engine";
import { buildFinOpsIntelligence } from "@/lib/finops-intelligence";
import { exportScenarioPdf, sanitizePdfText } from "@/lib/pdf-export";

describe("CloudWise calculation engine", () => {
  it("computes instances needed using 70% target utilisation and minimum 1", () => {
    // Medium VM = 200 req/s * 0.70 = 140 req/s effective
    expect(calculateInstancesNeeded(0, 200)).toBe(1);
    expect(calculateInstancesNeeded(140, 200)).toBe(1);
    expect(calculateInstancesNeeded(141, 200)).toBe(2);
    expect(calculateInstancesNeeded(280, 200)).toBe(2);
    expect(calculateInstancesNeeded(281, 200)).toBe(3);
  });

  it("detects SLA breach hours caused by 1-hour scale-up delay", () => {
    const hourly = Array(24).fill(50);
    hourly[9] = 300; // needs 3 medium VMs (ceil(300/140)=3), but hour 8 needed 1 -> breach at hour 9
    hourly[10] = 300; // hour 10 has 3 active -> no breach

    const result = runEstimate({
      users: 200,
      hourlyRps: hourly,
      storageGb: 10,
      dataOutGb: 10,
      needsOsControl: false,
      dataMustStayOnCampus: false,
      iaasSize: "medium",
    });

    expect(result.elasticity.hourly[9].neededInstances).toBe(3);
    expect(result.elasticity.hourly[9].activeInstances).toBe(1);
    expect(result.elasticity.hourly[9].slaBreach).toBe(true);
    expect(result.elasticity.hourly[10].activeInstances).toBe(3);
    expect(result.elasticity.hourly[10].slaBreach).toBe(false);
    expect(result.elasticity.slaBreachHours).toEqual([9]);
  });

  it("recommends IaaS + Hybrid when OS control and campus residency + high peak are set", () => {
    const hourly = Array(24).fill(50);
    hourly[10] = 350;

    const result = runEstimate({
      users: 500,
      hourlyRps: hourly,
      storageGb: 50,
      dataOutGb: 50,
      needsOsControl: true,
      dataMustStayOnCampus: true,
    });

    expect(result.recommendation.serviceModel).toBe("IaaS");
    expect(result.recommendation.deploymentModel).toBe("Hybrid");
  });

  it("calculates storage, transfer, and mixed plan savings accurately", () => {
    const hourly = Array(24).fill(100); // 1 medium VM base
    hourly[12] = 400; // spike to 3 medium VMs for 1 hour

    const result = runEstimate({
      users: 100,
      hourlyRps: hourly,
      storageGb: 50, // ₹100
      dataOutGb: 20, // ₹100
      needsOsControl: false,
      dataMustStayOnCampus: false,
      iaasSize: "medium",
    });

    const paas = result.costs.find((c) => c.id === "paas")!;
    expect(paas.storageCost).toBe(100);
    expect(paas.transferCost).toBe(100);
    expect(result.mixedPlan.reservedBaseCount).toBe(1);
    expect(result.mixedPlan.savingsVsPureReserved).toBeGreaterThan(0);
  });

  it("handles zero traffic, boundary capacities, falling traffic, 40% reserved discount, and 720-hr month accurately", () => {
    // Boundary checks across all VM tiers
    expect(calculateInstancesNeeded(70, 100)).toBe(1); // Small 70% boundary
    expect(calculateInstancesNeeded(71, 100)).toBe(2);
    expect(calculateInstancesNeeded(105, 150)).toBe(1); // PaaS 70% boundary
    expect(calculateInstancesNeeded(106, 150)).toBe(2);
    expect(calculateInstancesNeeded(280, 400)).toBe(1); // Large 70% boundary
    expect(calculateInstancesNeeded(281, 400)).toBe(2);

    // Zero traffic + zero storage/transfer
    const zeroResult = runEstimate({
      users: 10,
      hourlyRps: Array(24).fill(0),
      storageGb: 0,
      dataOutGb: 0,
      needsOsControl: false,
      dataMustStayOnCampus: false,
      iaasSize: "medium",
    });
    expect(zeroResult.elasticity.totalDynamicInstanceHours).toBe(24);
    expect(zeroResult.elasticity.slaBreachHours).toEqual([]);
    expect(zeroResult.elasticity.overProvisioningWastePercent).toBe(0);

    const onDemandMed = zeroResult.costs.find((c) => c.id === "iaas-ondemand-medium")!;
    const reservedMed = zeroResult.costs.find((c) => c.id === "iaas-reserved-medium")!;
    const paas = zeroResult.costs.find((c) => c.id === "paas")!;
    const saas = zeroResult.costs.find((c) => c.id === "saas")!;
    const onPrem = zeroResult.costs.find((c) => c.id === "on-premise")!;

    expect(onDemandMed.computeCost).toBe(5760); // 1 * 720 * 8
    expect(reservedMed.computeCost).toBe(3456); // 1 * 720 * 8 * 0.60
    expect(paas.computeCost).toBe(4320); // 1 * 720 * 6
    expect(saas.computeCost).toBe(1500); // 10 * 150
    expect(onPrem.computeCost).toBeCloseTo(240000 / 36 + 3000, 2);

    const finOpsZero = buildFinOpsIntelligence(zeroResult);
    expect(finOpsZero.unitEconomics.costPer1000RequestsInr).toBe(0);

    // Hour-0 high demand + decreasing traffic (instant scale-down, 0 breaches)
    const fallingCurve = [420, 420, 280, 140, ...Array(20).fill(50)];
    const fallResult = runEstimate({
      users: 100,
      hourlyRps: fallingCurve,
      storageGb: 10,
      dataOutGb: 10,
      needsOsControl: false,
      dataMustStayOnCampus: false,
      iaasSize: "medium",
    });
    expect(fallResult.elasticity.hourly[0].neededInstances).toBe(3);
    expect(fallResult.elasticity.hourly[0].activeInstances).toBe(3); // h === 0 -> needed(0)
    expect(fallResult.elasticity.hourly[2].neededInstances).toBe(2);
    expect(fallResult.elasticity.hourly[2].activeInstances).toBe(2); // immediate scale-down
    expect(fallResult.elasticity.hourly[3].activeInstances).toBe(1);
    expect(fallResult.elasticity.slaBreachHours).toEqual([]);
    expect(zeroResult.breakEven.series[0].onPremiseCumulative).toBe(243000);
    expect(fallResult.breakEven.horizonMonths).toBe(48);
    expect(fallResult.breakEven.series).toHaveLength(48);
    expect(fallResult.breakEven.series[0].onPremiseCumulative).toBe(486000); // 2 on-prem servers needed at 420 peak RPS
    expect(typeof sanitizePdfText).toBe("function");
    expect(typeof exportScenarioPdf).toBe("function");
  });
});
