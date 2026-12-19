import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const capturedVerdictText: string[] = [];
const capturedVerdictSaves: string[] = [];

vi.mock("jspdf", async (importOriginal) => {
  const actual = await importOriginal<typeof import("jspdf")>();
  const RealJsPDF = actual.jsPDF;
  function WrappedJsPDF(...args: ConstructorParameters<typeof RealJsPDF>) {
    const doc = new RealJsPDF(...args);
    const origText = doc.text.bind(doc);
    doc.text = ((text: string | string[], ...rest: unknown[]) => {
      const items = Array.isArray(text) ? text : [text];
      for (const item of items) capturedVerdictText.push(String(item));
      return (origText as (...a: unknown[]) => typeof doc)(text, ...rest);
    }) as typeof doc.text;
    doc.save = ((filename?: string) => {
      capturedVerdictSaves.push(String(filename ?? ""));
      return doc;
    }) as typeof doc.save;
    return doc;
  }
  WrappedJsPDF.prototype = RealJsPDF.prototype;
  return { ...actual, jsPDF: WrappedJsPDF };
});

import { POST as decisionTracePost } from "@/app/api/decision-trace/route";
import { GET as scenarioVerdictGet } from "@/app/api/scenario/[id]/verdict/route";
import { POST as scenariosPost } from "@/app/api/scenarios/route";
import { POST as securityPost } from "@/app/api/security-assessment/route";
import { POST as sensitivityPost } from "@/app/api/sensitivity-analysis/route";
import { POST as simulatePost } from "@/app/api/simulate/route";
import { generateArchitectureBlueprint } from "@/lib/architecture-blueprint";
import {
  computeBaselineBlastRps,
  runBlastLabSimulation,
} from "@/lib/blast-lab";
import {
  CAMPUS_PULSE_PROFILES,
  computeCampusPulseMetrics,
} from "@/lib/campus-pulse";
import { runEstimate } from "@/lib/cloudwise-engine";
import { buildDecisionDna, runCounterfactualAnalysis } from "@/lib/decision-dna";
import {
  buildEngineeringVerdict,
  computeWorkloadFingerprint,
} from "@/lib/engineering-verdict";
import {
  assessOptionFeasibility,
  compareRecommendedVsLowestFeasible,
} from "@/lib/feasibility";
import {
  buildFinOpsIntelligence,
  runSensitivityAnalysis,
} from "@/lib/finops-intelligence";
import { exportEngineeringVerdictPdf } from "@/lib/pdf-export";
import { evaluateSecuritySentinel } from "@/lib/security-sentinel";
import type { WorkloadInput } from "@/lib/types";

function makeJsonReq(url: string, body: unknown): NextRequest {
  return new NextRequest(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("CloudWise 2.0 Engineering Intelligence Suite", () => {
  let tempDir: string;
  const origFallback = process.env.CLOUDWISE_FALLBACK_FILE;
  const origDb = process.env.DATABASE_URL;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "cloudwise-v2-"));
    delete process.env.DATABASE_URL;
    process.env.CLOUDWISE_FALLBACK_FILE = path.join(tempDir, "scenarios.json");
  });

  afterEach(async () => {
    if (origFallback === undefined) delete process.env.CLOUDWISE_FALLBACK_FILE;
    else process.env.CLOUDWISE_FALLBACK_FILE = origFallback;
    if (origDb === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = origDb;
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it("handles zero traffic and enforces minimum 1 instance at all hours", () => {
    const zeroWorkload: WorkloadInput = {
      name: "Zero Idle",
      users: 10,
      hourlyRps: Array(24).fill(0),
      storageGb: 0,
      dataOutGb: 0,
      needsOsControl: false,
      dataMustStayOnCampus: false,
    };
    const est = runEstimate(zeroWorkload);
    expect(est.elasticity.hourly.every((r) => r.neededInstances === 1)).toBe(
      true
    );
    expect(est.elasticity.totalSlaBreachHours).toBe(0);

    const blast = runBlastLabSimulation(
      { concurrentUsers: 100, pattern: "normal" },
      Array(24).fill(0)
    );
    expect(blast.hourly.every((h) => h.requiredInstances === 1)).toBe(true);
    expect(blast.highestDeficitRps).toBe(0);
  });

  it("computes Blast Lab RPS from concurrentUsers × active% × req/min / 60 and compares all 4 strategies", () => {
    const rps = computeBaselineBlastRps({
      concurrentUsers: 600,
      activeUserPercent: 50,
      requestsPerActiveUserPerMin: 20,
      spikeIntensity: 2,
      spikeDurationHours: 2,
      simulationStartHour: 10,
      pattern: "flash-crowd",
      iaasSize: "medium",
      storageGb: 60,
      dataOutGb: 150,
    });
    // 600 * 0.50 * 20 / 60 = 100 req/s
    expect(rps).toBe(100);

    const spikeSim = runBlastLabSimulation({
      concurrentUsers: 800,
      activeUserPercent: 75,
      requestsPerActiveUserPerMin: 30,
      spikeIntensity: 3,
      spikeDurationHours: 2,
      simulationStartHour: 10,
      pattern: "flash-crowd",
      iaasSize: "medium",
    });
    expect(spikeSim.slaBreachHours).toContain(10);
    expect(spikeSim.hourly[10].pendingInstances).toBeGreaterThan(0);
    expect(spikeSim.strategies).toHaveLength(4);
    expect(
      spikeSim.strategies.find((s) => s.id === "fixed-peak")!.slaBreachHours
    ).toBe(0);
    expect(
      spikeSim.strategies.find((s) => s.id === "elasticity-buffer")!
        .slaBreachHours
    ).toBeLessThanOrEqual(spikeSim.slaBreachHours.length);
  });

  it("covers gradual increase and sudden traffic collapse patterns", () => {
    const gradual = runBlastLabSimulation({
      concurrentUsers: 400,
      activeUserPercent: 50,
      requestsPerActiveUserPerMin: 18,
      spikeIntensity: 2.0,
      spikeDurationHours: 6,
      simulationStartHour: 8,
      pattern: "gradual-increase",
      iaasSize: "medium",
    });
    expect(gradual.syntheticHourlyRps[8]).toBeLessThan(
      gradual.syntheticHourlyRps[13]
    );

    const collapse = runBlastLabSimulation({
      concurrentUsers: 500,
      activeUserPercent: 60,
      requestsPerActiveUserPerMin: 20,
      spikeIntensity: 2.5,
      spikeDurationHours: 4,
      simulationStartHour: 6,
      pattern: "traffic-collapse",
      iaasSize: "medium",
    });
    expect(collapse.syntheticHourlyRps[6]).toBeGreaterThan(
      collapse.syntheticHourlyRps[12] * 4
    );
    expect(collapse.overProvisioningWastePercent).toBeGreaterThan(40);
  });

  it("provides all 7 synthetic Campus Pulse profiles with disclosure & metrics", () => {
    expect(CAMPUS_PULSE_PROFILES).toHaveLength(7);
    const metrics = computeCampusPulseMetrics(CAMPUS_PULSE_PROFILES[0]);
    expect(metrics.avgRps).toBeGreaterThan(0);
    expect(metrics.peakRps).toBeGreaterThan(metrics.avgRps);
    expect(metrics.peakToAvgRatio).toBeGreaterThan(1);
    expect(metrics.disclosure).toContain("Synthetic workload profile");
  });

  it("builds Decision DNA trace and Counterfactual shifts cleanly", () => {
    const campusWorkload: WorkloadInput = {
      name: "Campus Core",
      users: 1200,
      hourlyRps: Array.from({ length: 24 }, (_, h) => (h === 10 ? 360 : 50)),
      storageGb: 100,
      dataOutGb: 80,
      needsOsControl: true,
      dataMustStayOnCampus: true,
      iaasSize: "medium",
    };
    const est = runEstimate(campusWorkload);
    const dna = buildDecisionDna(est);
    expect(dna.selectedServiceModel).toBe("IaaS");
    expect(dna.selectedDeploymentModel).toBe("Hybrid");
    expect(dna.alternatives.filter((a) => a.selected)).toHaveLength(2);

    const counterfactual = runCounterfactualAnalysis(campusWorkload, {
      dataMustStayOnCampus: false,
      needsOsControl: false,
    });
    expect(counterfactual.architectureChanged).toBe(true);
    expect(counterfactual.modified.serviceModel).toBe("PaaS");
    expect(counterfactual.modified.deploymentModel).toBe("Community");
    expect(counterfactual.changedRules.length).toBeGreaterThan(0);
  });

  it("handles storage-heavy, transfer-heavy, maximum user count, and FinOps sensitivity", () => {
    // Moderate transfer-heavy workload where Cloud stays cheaper than On-Premise
    // and Data Transfer Out (₹5,000) is the #1 cost driver over Compute (₹2,880)
    const transferHeavyCloud: WorkloadInput = {
      name: "CDN & Egress Heavy",
      users: 10_000_000,
      hourlyRps: Array(24).fill(50),
      storageGb: 200, // ₹400
      dataOutGb: 1000, // ₹5,000
      needsOsControl: false,
      dataMustStayOnCampus: false,
      iaasSize: "medium",
    };
    const est = runEstimate(transferHeavyCloud);
    const finOps = buildFinOpsIntelligence(est);
    expect(finOps.costDrivers[0].driver).toContain("Data Transfer");
    expect(finOps.unitEconomics.costPer1000RequestsInr).toBeGreaterThanOrEqual(0);
    expect(finOps.efficiencyIndicators).toHaveLength(6);

    // Extreme storage/transfer makes On-Premise cheaper under the ABES Cloud rate card
    const extremeEgress: WorkloadInput = {
      ...transferHeavyCloud,
      storageGb: 5000,
      dataOutGb: 4000,
    };
    expect(runEstimate(extremeEgress).cheapestOptionId).toBe("on-premise");

    const sens = runSensitivityAnalysis(transferHeavyCloud, "dataOutGb");
    expect(sens.points).toHaveLength(6);
    expect(sens.mostInfluentialDrivers.length).toBe(4);
  });

  it("keeps Security Sentinel controls without evidence as UNKNOWN (never PASS)", () => {
    const est = runEstimate({
      users: 300,
      hourlyRps: Array(24).fill(80),
      storageGb: 40,
      dataOutGb: 50,
      needsOsControl: true,
      dataMustStayOnCampus: true,
    });
    const sec = evaluateSecuritySentinel(est, {
      iamRbacConfigured: null,
      mfaEnforcedForAdmins: null,
      encryptionAtRestEnabled: null,
      automatedBackupsConfigured: null,
      networkIsolationConfigured: null,
    });
    expect(sec.counts.unknown).toBeGreaterThanOrEqual(4);
    expect(
      sec.findings.find((f) => f.control.includes("Encryption at Rest"))!.status
    ).toBe("UNKNOWN");
    expect(
      sec.findings.find((f) => f.control.includes("Privileged Access"))!.status
    ).toBe("NEEDS ATTENTION");
  });

  it("generates distinct dynamic Architecture Blueprints for Hybrid vs Public", () => {
    const hybridEst = runEstimate({
      users: 500,
      hourlyRps: Array.from({ length: 24 }, (_, h) => (h === 10 ? 350 : 40)),
      storageGb: 60,
      dataOutGb: 60,
      needsOsControl: false,
      dataMustStayOnCampus: true,
    });
    const hybridBp = generateArchitectureBlueprint(hybridEst);
    expect(hybridBp.deploymentModel).toBe("Hybrid");
    expect(hybridBp.boundaries.some((b) => b.zone === "campus")).toBe(true);
    expect(hybridBp.boundaries.some((b) => b.zone === "public-cloud")).toBe(
      true
    );

    const publicEst = runEstimate({
      users: 400,
      hourlyRps: Array(24).fill(80),
      storageGb: 20,
      dataOutGb: 20,
      needsOsControl: false,
      dataMustStayOnCampus: false,
    });
    const pubBp = generateArchitectureBlueprint(publicEst);
    expect(pubBp.deploymentModel).toBe("Public");
    expect(pubBp.boundaries.some((b) => b.zone === "campus")).toBe(false);
  });

  it("verifies Engineering Verdict, API routes, outdated detection, and multi-page Verdict PDF export", async () => {
    const workload: WorkloadInput = {
      name: "Verdict Verification",
      users: 900,
      hourlyRps: Array.from({ length: 24 }, (_, h) => (h === 9 ? 360 : 60)),
      storageGb: 80,
      dataOutGb: 120,
      needsOsControl: false,
      dataMustStayOnCampus: false,
      iaasSize: "medium",
    };

    // 1. New REST APIs
    const simRes = await simulatePost(
      makeJsonReq("http://localhost/api/simulate", {
        concurrentUsers: 500,
        pattern: "flash-crowd",
      })
    );
    expect(simRes.status).toBe(200);

    const dnaRes = await decisionTracePost(
      makeJsonReq("http://localhost/api/decision-trace", {
        workload,
        counterfactualPatch: { dataMustStayOnCampus: true },
      })
    );
    expect(dnaRes.status).toBe(200);

    const secRes = await securityPost(
      makeJsonReq("http://localhost/api/security-assessment", { workload })
    );
    expect(secRes.status).toBe(200);

    const sensRes = await sensitivityPost(
      makeJsonReq("http://localhost/api/sensitivity-analysis", {
        workload,
        variable: "traffic-scale",
      })
    );
    expect(sensRes.status).toBe(200);

    // 2. Save scenario + GET /api/scenario/[id]/verdict
    const saveRes = await scenariosPost(
      makeJsonReq("http://localhost/api/scenarios", {
        name: workload.name,
        workload,
      })
    );
    expect(saveRes.status).toBe(201);
    const saved = (await saveRes.json()) as { id: string };

    const verdictRes = await scenarioVerdictGet(
      new NextRequest(`http://localhost/api/scenario/${saved.id}/verdict`),
      { params: Promise.resolve({ id: saved.id }) }
    );
    expect(verdictRes.status).toBe(200);
    const verdictJson = (await verdictRes.json()) as {
      scenarioId: string;
      outdated: boolean;
    };
    expect(verdictJson.scenarioId).toBe(saved.id);
    expect(verdictJson.outdated).toBe(false);

    // 3. Outdated fingerprint detection when workload changes
    const fpOrig = computeWorkloadFingerprint(workload);
    const fpChanged = computeWorkloadFingerprint({
      ...workload,
      storageGb: 500,
    });
    expect(fpOrig).not.toBe(fpChanged);

    // 4. Multi-page PDF generation
    const verdict = buildEngineeringVerdict(workload, { scenarioId: saved.id });
    capturedVerdictText.length = 0;
    capturedVerdictSaves.length = 0;
    expect(() => exportEngineeringVerdictPdf(verdict)).not.toThrow();
    expect(capturedVerdictSaves).toEqual([
      "cloudwise-verdict-verdict-verification.pdf",
    ]);
    expect(
      capturedVerdictText.some((s) =>
        s.includes("CloudWise 2.0 - Engineering Verdict Report")
      )
    ).toBe(true);
    for (const line of capturedVerdictText) {
      expect(line).not.toMatch(/[₹→≤≥–—×÷]/);
    }
  });

  it("enforces hard constraints in Lowest-Cost Feasible Option vs Recommended Architecture", () => {
    // When needsOsControl is true, PaaS and SaaS must be marked infeasible
    const osEst = runEstimate({
      name: "OS Locked",
      users: 80,
      hourlyRps: Array(24).fill(30),
      storageGb: 20,
      dataOutGb: 20,
      needsOsControl: true,
      dataMustStayOnCampus: false,
      iaasSize: "medium",
    });
    const paasOpt = osEst.costs.find((c) => c.id === "paas")!;
    expect(assessOptionFeasibility(paasOpt, osEst.workload).feasible).toBe(false);
    const osComp = compareRecommendedVsLowestFeasible(osEst);
    expect(osComp.lowestCostFeasibleOption.category).not.toBe("PaaS");
    expect(osComp.lowestCostFeasibleOption.category).not.toBe("SaaS");

    // When dataMustStayOnCampus is true, only On-Premise satisfies strict campus locality
    const campusEst = runEstimate({
      name: "Campus Locked",
      users: 500,
      hourlyRps: Array(24).fill(100),
      storageGb: 50,
      dataOutGb: 50,
      needsOsControl: false,
      dataMustStayOnCampus: true,
      iaasSize: "medium",
    });
    const campusComp = compareRecommendedVsLowestFeasible(campusEst);
    expect(campusComp.lowestCostFeasibleOption.id).toBe("on-premise");
  });

  it("validates exact instance boundaries and multi-step 1-hour scale-up delay progression", () => {
    // Consecutive ramp: 140 -> 420 (3) -> 700 (5) -> 700 (5) -> 200 (2) on VM Medium (140 eff)
    const hourly = Array(24).fill(140);
    hourly[1] = 420; // needs 3, active 1 (delay)
    hourly[2] = 700; // needs 5, active 3 (delay)
    hourly[3] = 700; // needs 5, active 5 (caught up)
    hourly[4] = 200; // needs 2, active 2 (immediate scale-down)

    const ramp = runEstimate({
      users: 300,
      hourlyRps: hourly,
      storageGb: 0,
      dataOutGb: 0,
      needsOsControl: false,
      dataMustStayOnCampus: false,
      iaasSize: "medium",
    });

    expect(ramp.elasticity.hourly[0].activeInstances).toBe(1);
    expect(ramp.elasticity.hourly[1].neededInstances).toBe(3);
    expect(ramp.elasticity.hourly[1].activeInstances).toBe(1);
    expect(ramp.elasticity.hourly[2].neededInstances).toBe(5);
    expect(ramp.elasticity.hourly[2].activeInstances).toBe(3);
    expect(ramp.elasticity.hourly[3].activeInstances).toBe(5);
    expect(ramp.elasticity.hourly[4].activeInstances).toBe(2);
    expect(ramp.elasticity.slaBreachHours).toEqual([1, 2]);
  });
});
