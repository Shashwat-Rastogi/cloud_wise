import { describe, expect, it } from "vitest";
import {
  calculateInstancesNeeded,
  runEstimate,
} from "@/lib/cloudwise-engine";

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
});
