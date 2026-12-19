import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const capturedPdfText: string[] = [];
const capturedPdfSaves: string[] = [];

vi.mock("jspdf", async (importOriginal) => {
  const actual = await importOriginal<typeof import("jspdf")>();
  const RealJsPDF = actual.jsPDF;
  function WrappedJsPDF(...args: ConstructorParameters<typeof RealJsPDF>) {
    const doc = new RealJsPDF(...args);
    const origText = doc.text.bind(doc);
    doc.text = ((text: string | string[], ...rest: unknown[]) => {
      const items = Array.isArray(text) ? text : [text];
      for (const item of items) capturedPdfText.push(String(item));
      return (origText as (...a: unknown[]) => typeof doc)(text, ...rest);
    }) as typeof doc.text;
    doc.save = ((filename?: string) => {
      capturedPdfSaves.push(String(filename ?? ""));
      return doc;
    }) as typeof doc.save;
    return doc;
  }
  WrappedJsPDF.prototype = RealJsPDF.prototype;
  return { ...actual, jsPDF: WrappedJsPDF };
});
import { POST as aiParsePost } from "@/app/api/ai-parse/route";
import { POST as estimatePost } from "@/app/api/estimate/route";
import { computeHourlyAxisLayout } from "@/components/TrafficCurveXAxis";
import { GET as scenarioByIdGet } from "@/app/api/scenarios/[id]/route";
import {
  GET as scenariosGet,
  POST as scenariosPost,
} from "@/app/api/scenarios/route";
import { GET as healthGet } from "@/app/health/route";
import ComparePage from "@/app/compare/page";
import HowWeDecidePage from "@/app/how-we-decide/page";
import HomePage from "@/app/page";
import ScenarioPage from "@/app/scenario/[id]/page";
import { STUDENT_META, TRAFFIC_TEMPLATES } from "@/config/cloudwise";
import { runEstimate } from "@/lib/cloudwise-engine";
import { exportScenarioPdf, sanitizePdfText } from "@/lib/pdf-export";
import type { EstimateResponse, WorkloadInput } from "@/lib/types";

// Ensure classic JSX transform in Vitest (without @vitejs/plugin-react) resolves React.createElement
(globalThis as typeof globalThis & { React: typeof React }).React = React;

function makeJsonRequest(
  url: string,
  body: unknown,
  method = "POST"
): NextRequest {
  return new NextRequest(url, {
    method,
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

describe("CloudWise Gate 1 Black-Box Acceptance Suite", () => {
  let tempDir: string;
  const origDbUrl = process.env.DATABASE_URL;
  const origFallback = process.env.CLOUDWISE_FALLBACK_FILE;
  const origStrict = process.env.CLOUDWISE_STRICT_DB;
  const origVercel = process.env.VERCEL;
  const origHfKey = process.env.HUGGINGFACE_API_KEY;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "cloudwise-accept-"));
    delete process.env.DATABASE_URL;
    delete process.env.CLOUDWISE_STRICT_DB;
    delete process.env.VERCEL;
    delete process.env.HUGGINGFACE_API_KEY;
    process.env.CLOUDWISE_FALLBACK_FILE = path.join(tempDir, "scenarios.json");
  });

  afterEach(async () => {
    if (origDbUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = origDbUrl;

    if (origFallback === undefined) delete process.env.CLOUDWISE_FALLBACK_FILE;
    else process.env.CLOUDWISE_FALLBACK_FILE = origFallback;

    if (origStrict === undefined) delete process.env.CLOUDWISE_STRICT_DB;
    else process.env.CLOUDWISE_STRICT_DB = origStrict;

    if (origVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = origVercel;

    if (origHfKey === undefined) delete process.env.HUGGINGFACE_API_KEY;
    else process.env.HUGGINGFACE_API_KEY = origHfKey;

    vi.restoreAllMocks();
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it("completes end-to-end API journey: estimate -> save -> list -> fetch -> 404 -> health -> ai-parse", async () => {
    const preset = TRAFFIC_TEMPLATES["exam-portal"];
    const workload: WorkloadInput = {
      name: "Acceptance Exam Portal",
      users: preset.users,
      hourlyRps: [...preset.hourlyRps],
      storageGb: preset.storageGb,
      dataOutGb: preset.dataOutGb,
      needsOsControl: preset.needsOsControl,
      dataMustStayOnCampus: preset.dataMustStayOnCampus,
      iaasSize: "medium",
      proactiveBuffer: false,
    };

    // 1. POST /api/estimate
    const estRes = await estimatePost(
      makeJsonRequest("http://localhost/api/estimate", workload)
    );
    expect(estRes.status).toBe(200);
    const estBody = (await estRes.json()) as EstimateResponse;
    expect(estBody.recommendation.serviceModel).toBe("IaaS");
    expect(estBody.recommendation.deploymentModel).toBe("Community");
    expect(estBody.costs).toHaveLength(7);
    expect(estBody.elasticity.hourly).toHaveLength(24);
    expect(estBody.breakEven.series).toHaveLength(48);

    // Invalid workload rejected with 400
    const badEstRes = await estimatePost(
      makeJsonRequest("http://localhost/api/estimate", {
        ...workload,
        hourlyRps: [10, 20],
      })
    );
    expect(badEstRes.status).toBe(400);

    // 2. POST /api/scenarios
    const saveRes = await scenariosPost(
      makeJsonRequest("http://localhost/api/scenarios", {
        name: workload.name,
        workload,
      })
    );
    expect(saveRes.status).toBe(201);
    const saved = (await saveRes.json()) as {
      id: string;
      url: string;
      name: string;
      estimate: EstimateResponse;
    };
    expect(saved.id).toMatch(/^[a-f0-9]{12}$/);
    expect(saved.url).toBe(`/scenario/${saved.id}`);
    expect(saved.name).toBe("Acceptance Exam Portal");

    // 3. GET /api/scenarios
    const listRes = await scenariosGet();
    expect(listRes.status).toBe(200);
    const listJson = (await listRes.json()) as {
      scenarios: Array<{ id: string; name: string }>;
      storageMode: string;
    };
    expect(listJson.storageMode).toBe("local-fallback");
    expect(listJson.scenarios.some((s) => s.id === saved.id)).toBe(true);

    // 4. GET /api/scenarios/[id]
    const getRes = await scenarioByIdGet(
      new NextRequest(`http://localhost/api/scenarios/${saved.id}`),
      { params: Promise.resolve({ id: saved.id }) }
    );
    expect(getRes.status).toBe(200);
    const getJson = (await getRes.json()) as {
      scenario: { id: string; name: string; estimate: EstimateResponse };
    };
    expect(getJson.scenario.id).toBe(saved.id);
    expect(getJson.scenario.estimate.cheapestOptionId).toBe(
      estBody.cheapestOptionId
    );

    // 5. GET /api/scenarios/missing -> 404
    const missingRes = await scenarioByIdGet(
      new NextRequest("http://localhost/api/scenarios/missing"),
      { params: Promise.resolve({ id: "missing" }) }
    );
    expect(missingRes.status).toBe(404);
    expect(await missingRes.json()).toEqual({ error: "Scenario not found" });

    // 6. GET /health
    const healthRes = await healthGet();
    expect(healthRes.status).toBe(200);
    const healthJson = (await healthRes.json()) as {
      roll_no: string;
      problem: number;
      commit: string;
    };
    expect(healthJson.roll_no).toBe(STUDENT_META.rollNo);
    expect(healthJson.problem).toBe(STUDENT_META.problem);
    expect(typeof healthJson.commit).toBe("string");
    expect(healthJson.commit.length).toBeGreaterThan(0);

    // 7. POST /api/ai-parse (deterministic fallback + invalid input)
    const aiBadRes = await aiParsePost(
      makeJsonRequest("http://localhost/api/ai-parse", { prompt: "" })
    );
    expect(aiBadRes.status).toBe(400);

    const aiRes = await aiParsePost(
      makeJsonRequest("http://localhost/api/ai-parse", {
        prompt:
          "Food delivery app for 900 students peaking 12pm-2pm at 380 rps with 80 GB storage and 120 GB data-out",
      })
    );
    expect(aiRes.status).toBe(200);
    const aiJson = (await aiRes.json()) as {
      source: string;
      workload: Required<WorkloadInput>;
    };
    expect(aiJson.source).toBe("fallback");
    expect(aiJson.workload.users).toBe(900);
    expect(aiJson.workload.storageGb).toBe(80);
    expect(aiJson.workload.dataOutGb).toBe(120);
  });

  it("sanitizes Unicode glyphs for WinAnsi and generates PDF via jsPDF without throwing", () => {
    const raw =
      "Cost ₹12,450 → ₹8,900 | users ≤ 100 | load ≥ 70% — saved (2 × 3 ÷ 1)";
    const sanitized = sanitizePdfText(raw);

    expect(sanitized).not.toMatch(/[₹→≤≥–—×÷]/);
    expect(sanitized).toContain("INR 12,450 -> INR 8,900");
    expect(sanitized).toContain("users <= 100");
    expect(sanitized).toContain("load >= 70% - saved (2 x 3 / 1)");

    capturedPdfText.length = 0;
    capturedPdfSaves.length = 0;

    const preset = TRAFFIC_TEMPLATES["food-delivery"];
    const estimate = runEstimate(
      {
        name: "Food Delivery — Peak Test",
        users: preset.users,
        hourlyRps: [...preset.hourlyRps],
        storageGb: preset.storageGb,
        dataOutGb: preset.dataOutGb,
        needsOsControl: false,
        dataMustStayOnCampus: false,
        iaasSize: "medium",
        proactiveBuffer: false,
        analysingOption: "paas",
        onPremSizingMode: "match-selected",
      },
      { analysingOption: "paas", onPremSizingMode: "match-selected" }
    );

    expect(() => exportScenarioPdf(estimate, "abc123def456")).not.toThrow();
    expect(capturedPdfSaves).toEqual(["cloudwise-food-delivery-peak-test.pdf"]);
    expect(capturedPdfText.length).toBeGreaterThan(10);
    expect(capturedPdfText.some((s) => s.includes("CloudWise - ABES Cloud Scenario Report"))).toBe(true);
    expect(capturedPdfText.some((s) => s.includes("INR "))).toBe(true);
    expect(capturedPdfText.some((s) => s.includes("SIMULATED CAPACITY-RELATED SLA BREACH"))).toBe(true);
    expect(capturedPdfText.some((s) => s.includes("70% target"))).toBe(true);
    expect(capturedPdfText.some((s) => s.includes("PaaS App Instance"))).toBe(true);
    expect(capturedPdfText.some((s) => s.includes("Reserved pricing not available for PaaS"))).toBe(true);
    expect(capturedPdfText.some((s) => s.includes("On-Premise Sizing:"))).toBe(true);

    // Ensure every text call passed to jsPDF has zero forbidden Unicode glyphs
    for (const s of capturedPdfText) {
      expect(s).not.toMatch(/[₹→≤≥–—×÷]/);
    }
  });

  it("renders SSR pages (/, /how-we-decide, /compare) cleanly", () => {
    const homeHtml = renderToStaticMarkup(React.createElement(HomePage));
    expect(homeHtml).toContain("CloudWise Workload Advisor");
    expect(homeHtml).toContain("Food Delivery");

    const rulebookHtml = renderToStaticMarkup(
      React.createElement(HowWeDecidePage)
    );
    expect(rulebookHtml).toContain("How We Decide");
    expect(rulebookHtml).toContain("70%");
    expect(rulebookHtml).toContain("ABES Cloud Rate Card");

    const compareHtml = renderToStaticMarkup(React.createElement(ComparePage));
    expect(compareHtml).toContain("Compare Scenarios");
  });

  it("handles /scenario/[id] SSR rendering, notFound() for missing ID, and DatabaseConfigError in strict mode", async () => {
    // 1. Create a scenario through POST /api/scenarios
    const preset = TRAFFIC_TEMPLATES["college-erp"];
    const saveRes = await scenariosPost(
      makeJsonRequest("http://localhost/api/scenarios", {
        name: "SSR Saved ERP",
        workload: {
          users: preset.users,
          hourlyRps: [...preset.hourlyRps],
          storageGb: preset.storageGb,
          dataOutGb: preset.dataOutGb,
          needsOsControl: preset.needsOsControl,
          dataMustStayOnCampus: preset.dataMustStayOnCampus,
          iaasSize: "medium",
          proactiveBuffer: false,
          analysingOption: "paas",
          onPremSizingMode: "match-selected",
        },
      })
    );
    expect(saveRes.status).toBe(201);
    const { id } = (await saveRes.json()) as { id: string };

    const getRes = await scenarioByIdGet(
      new NextRequest(`http://localhost/api/scenarios/${id}`),
      { params: Promise.resolve({ id }) }
    );
    expect(getRes.status).toBe(200);
    const fetched = (await getRes.json()) as {
      scenario: { estimate: { analysingOption?: string; breakEven: { sizingMode?: string } } };
    };
    expect(fetched.scenario.estimate.analysingOption).toBe("paas");
    expect(fetched.scenario.estimate.breakEven.sizingMode).toBe("match-selected");

    // 2. Render valid /scenario/[id]
    const validElement = await ScenarioPage({
      params: Promise.resolve({ id }),
    });
    const validHtml = renderToStaticMarkup(validElement);
    expect(validHtml).toContain("SSR Saved ERP");
    expect(validHtml).toContain(id);

    // 3. Missing ID invokes Next.js notFound()
    await expect(
      ScenarioPage({ params: Promise.resolve({ id: "nonexistent-id" }) })
    ).rejects.toThrow(/NEXT_NOT_FOUND|NEXT_HTTP_ERROR_FALLBACK/);

    // 4. Strict DB mode without DATABASE_URL renders graceful DatabaseConfigError notice
    process.env.CLOUDWISE_STRICT_DB = "true";
    const configErrElement = await ScenarioPage({
      params: Promise.resolve({ id }),
    });
    const configErrHtml = renderToStaticMarkup(configErrElement);
    expect(configErrHtml).toContain("Database Configuration Required");
    expect(configErrHtml).toContain("DATABASE_URL");
  });

  it("keeps all 24 hourly labels bounded cleanly across 320px-1440px (classic and overlay scrollbars)", () => {
    const viewports = [320, 360, 375, 390, 414, 768, 1024, 1440];
    for (const vp of viewports) {
      for (const scrollbarW of [0, 15]) {
        // Page px-4(32) + Card p-4(32) + Panel p-3(24) + Y-axis(28) on mobile; proportional desktop widths
        const outerChrome = vp < 640 ? 116 : 220;
        const measuredChartW = Math.max(180, vp - scrollbarW - outerChrome);
        const layout = computeHourlyAxisLayout(measuredChartW);

        expect(layout.ticks).toHaveLength(24);
        expect(layout.ticks[0].label).toBe("00");
        expect(layout.ticks[23].label).toBe("23");
        // Both endpoints must stay comfortably inside container bounds
        expect(layout.ticks[0].x).toBeGreaterThanOrEqual(8);
        expect(layout.ticks[23].x).toBeLessThanOrEqual(layout.width - 8);
        // Narrow columns use crisp 2-row stagger; wider viewports use single horizontal row
        if (vp <= 414) {
          expect(layout.staggered).toBe(true);
          expect(layout.height).toBe(26);
        } else if (vp >= 768) {
          expect(layout.staggered).toBe(false);
          expect(layout.height).toBe(16);
        }
      }
    }
  });
});
