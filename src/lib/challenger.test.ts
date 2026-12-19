import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const pdfSpyState = vi.hoisted(() => ({
  capturedTexts: [] as string[],
  savedFilenames: [] as string[],
}));

vi.mock("jspdf", async () => {
  const actual = await vi.importActual<typeof import("jspdf")>("jspdf");
  const RealJsPDF = actual.jsPDF;

  const WrappedJsPDF = function (
    this: unknown,
    ...args: ConstructorParameters<typeof RealJsPDF>
  ) {
    const instance = new RealJsPDF(...args);
    const origText = instance.text.bind(instance);

    instance.text = ((
      text: string | string[],
      x: number,
      y: number,
      options?: Parameters<typeof origText>[3]
    ) => {
      if (Array.isArray(text)) {
        pdfSpyState.capturedTexts.push(...text.map(String));
      } else {
        pdfSpyState.capturedTexts.push(String(text));
      }
      return origText(text, x, y, options);
    }) as typeof instance.text;

    instance.save = ((filename?: string) => {
      pdfSpyState.savedFilenames.push(filename ?? "generated.pdf");
      return instance;
    }) as typeof instance.save;

    return instance;
  } as unknown as typeof RealJsPDF;

  WrappedJsPDF.API = RealJsPDF.API;
  WrappedJsPDF.prototype = RealJsPDF.prototype;

  return {
    ...actual,
    jsPDF: WrappedJsPDF,
  };
});

import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { POST as aiParsePost } from "@/app/api/ai-parse/route";
import { POST as estimatePost } from "@/app/api/estimate/route";
import { POST as scenariosPost } from "@/app/api/scenarios/route";
import { parseWorkloadPrompt, parseWorkloadWithAi } from "@/lib/ai-parser";
import { runEstimate } from "@/lib/cloudwise-engine";
import {
  DatabaseConfigError,
  getScenarioById,
  listScenarios,
  saveScenario,
} from "@/lib/db";
import { exportScenarioPdf, sanitizePdfText } from "@/lib/pdf-export";
import type { WorkloadInput } from "@/lib/types";
import { validateWorkloadInput, WORKLOAD_LIMITS } from "@/lib/validation";

function makeValidWorkload(overrides: Partial<WorkloadInput> = {}): WorkloadInput {
  return {
    name: "Challenger Probe",
    users: 500,
    hourlyRps: Array.from({ length: 24 }, (_, h) => (h >= 9 && h <= 17 ? 200 : 25)),
    storageGb: 100,
    dataOutGb: 50,
    needsOsControl: false,
    dataMustStayOnCampus: false,
    iaasSize: "medium",
    proactiveBuffer: false,
    ...overrides,
  };
}

function makeJsonRequest(url: string, body: unknown, method = "POST"): NextRequest {
  return new NextRequest(url, {
    method,
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

function assertAllFiniteNumbers(obj: unknown, pathLabel = "root"): void {
  if (typeof obj === "number") {
    expect(Number.isFinite(obj), `Expected finite number at ${pathLabel}, got ${obj}`).toBe(true);
    return;
  }
  if (Array.isArray(obj)) {
    obj.forEach((item, idx) => assertAllFiniteNumbers(item, `${pathLabel}[${idx}]`));
    return;
  }
  if (obj && typeof obj === "object") {
    for (const [k, v] of Object.entries(obj)) {
      assertAllFiniteNumbers(v, `${pathLabel}.${k}`);
    }
  }
}

describe("Challenger Probe 1: Validation & Engine boundaries", () => {
  it("handles maximum extreme valid inputs quickly with no NaN/Infinity", () => {
    const start = performance.now();
    const extremeInput = makeValidWorkload({
      name: "Extreme Max Scale",
      users: WORKLOAD_LIMITS.maxUsers,
      hourlyRps: Array(24).fill(WORKLOAD_LIMITS.maxHourlyRps),
      storageGb: WORKLOAD_LIMITS.maxStorageGb,
      dataOutGb: WORKLOAD_LIMITS.maxDataOutGb,
      iaasSize: "small",
      proactiveBuffer: true,
    });

    const validation = validateWorkloadInput(extremeInput);
    expect(validation.ok).toBe(true);

    const est = runEstimate(extremeInput);
    const elapsedMs = performance.now() - start;

    expect(elapsedMs).toBeLessThan(500);
    assertAllFiniteNumbers(est);
    expect(est.costs).toHaveLength(7);
    expect(est.breakEven.series).toHaveLength(48);
    expect(est.mixedPlan.reservedBaseCount).toBeGreaterThanOrEqual(0);
  });

  it("handles minimum zero-traffic / zero-storage / zero-egress boundary cleanly", () => {
    const minInput = makeValidWorkload({
      name: "Zero Traffic Baseline",
      users: 1,
      hourlyRps: Array(24).fill(0),
      storageGb: 0,
      dataOutGb: 0,
      iaasSize: "medium",
      proactiveBuffer: false,
    });

    const validation = validateWorkloadInput(minInput);
    expect(validation.ok).toBe(true);

    const est = runEstimate(minInput);
    assertAllFiniteNumbers(est);
    expect(est.elasticity.fixedPeakInstances).toBe(1);
    expect(est.elasticity.totalSlaBreachHours).toBe(0);
    expect(est.elasticity.overProvisioningWastePercent).toBe(0);
    expect(est.elasticity.moneySavedPerMonth).toBe(0);
  });

  it("rejects invalid edge payloads (NaN, Infinity, -1, bad array lengths, non-plain objects)", () => {
    const nonPlainPayloads: unknown[] = [null, undefined, [], "str", 123, false];
    for (const payload of nonPlainPayloads) {
      expect(validateWorkloadInput(payload).ok).toBe(false);
    }

    expect(validateWorkloadInput(makeValidWorkload({ users: Number.NaN })).ok).toBe(false);
    expect(validateWorkloadInput(makeValidWorkload({ users: Number.POSITIVE_INFINITY })).ok).toBe(false);
    expect(validateWorkloadInput(makeValidWorkload({ users: -1 })).ok).toBe(false);
    expect(validateWorkloadInput(makeValidWorkload({ users: 0 })).ok).toBe(false);
    expect(validateWorkloadInput(makeValidWorkload({ storageGb: -1 })).ok).toBe(false);
    expect(validateWorkloadInput(makeValidWorkload({ dataOutGb: -1 })).ok).toBe(false);
    expect(validateWorkloadInput(makeValidWorkload({ hourlyRps: Array(23).fill(10) })).ok).toBe(false);
    expect(validateWorkloadInput(makeValidWorkload({ hourlyRps: Array(25).fill(10) })).ok).toBe(false);
    expect(
      validateWorkloadInput(
        makeValidWorkload({ hourlyRps: [...Array(23).fill(10), Number.NaN] })
      ).ok
    ).toBe(false);
    expect(
      validateWorkloadInput(
        makeValidWorkload({ hourlyRps: [...Array(23).fill(10), -1] })
      ).ok
    ).toBe(false);
  });

  it("accepts fractional users per SPEC and strips prototype-pollution keys safely", async () => {
    // SPEC 2.1 allows finite number > 0 for users; engine rounds safely
    const floatRes = validateWorkloadInput(makeValidWorkload({ users: 12.5 }));
    expect(floatRes.ok).toBe(true);
    if (floatRes.ok) {
      const est = runEstimate(floatRes.data);
      expect(est.workload.users).toBe(13);
    }

    // Prototype pollution attempt via JSON.parse
    const maliciousJson = JSON.stringify({
      users: 100,
      hourlyRps: Array(24).fill(20),
      storageGb: 10,
      dataOutGb: 5,
      needsOsControl: false,
      dataMustStayOnCampus: false,
    }).replace("{", '{"__proto__":{"polluted":"yes"},"constructor":{"prototype":{"polluted":"yes"}},');

    const parsed = JSON.parse(maliciousJson);
    const res = validateWorkloadInput(parsed);
    expect(res.ok).toBe(true);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();

    const apiRes = await estimatePost(
      makeJsonRequest("http://localhost/api/estimate", maliciousJson)
    );
    expect(apiRes.status).toBe(200);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});

describe("Challenger Probe 2: AI Parser edge cases", () => {
  const origHfKey = process.env.HUGGINGFACE_API_KEY;

  afterEach(() => {
    if (origHfKey === undefined) delete process.env.HUGGINGFACE_API_KEY;
    else process.env.HUGGINGFACE_API_KEY = origHfKey;
    vi.restoreAllMocks();
  });

  it("parses 12am-4am, 12pm-2pm, 9am-5pm, 19-22, and comma numbers accurately", () => {
    const night = parseWorkloadPrompt("Batch job 12am-4am with 1,200 rps and 2,500 students");
    expect(night.users).toBe(2500);
    expect(Math.max(...night.hourlyRps)).toBe(1200);
    expect(night.hourlyRps[0]).toBe(1200);
    expect(night.hourlyRps[3]).toBe(1200);
    expect(night.hourlyRps[14]).toBeLessThan(night.hourlyRps[0]);

    const lunch = parseWorkloadPrompt("Canteen orders 12pm-2pm at 400 rps");
    expect(lunch.hourlyRps[12]).toBe(400);
    expect(lunch.hourlyRps[13]).toBe(400);
    expect(lunch.hourlyRps[2]).toBeLessThan(lunch.hourlyRps[12]);

    const workday = parseWorkloadPrompt("College ERP 9am-5pm for 2,500 students");
    expect(workday.users).toBe(2500);
    expect(workday.hourlyRps[9]).toBeGreaterThan(workday.hourlyRps[2]);
    expect(workday.hourlyRps[16]).toBeGreaterThan(workday.hourlyRps[2]);

    const evening24h = parseWorkloadPrompt("Dinner peak 19-22 with 600 rps");
    expect(evening24h.hourlyRps[19]).toBe(600);
    expect(evening24h.hourlyRps[21]).toBe(600);
    expect(evening24h.hourlyRps[10]).toBeLessThan(evening24h.hourlyRps[19]);
  });

  it("handles empty and contradictory prompts gracefully and rejects malformed payloads in POST /api/ai-parse", async () => {
    const emptyParsed = parseWorkloadPrompt("   ");
    expect(validateWorkloadInput(emptyParsed).ok).toBe(true);

    const contradictory = parseWorkloadPrompt(
      "24/7 steady exam portal 12am-4am with 500 users and 2,500 students vm small vm large"
    );
    expect(validateWorkloadInput(contradictory).ok).toBe(true);

    for (const badBody of [
      { prompt: "   " },
      { prompt: "ab" },
      { prompt: "a".repeat(1001) },
      { prompt: 12345 },
    ]) {
      const res = await aiParsePost(
        makeJsonRequest("http://localhost/api/ai-parse", badBody)
      );
      expect(res.status).toBe(400);
    }
  });

  it("does not call external fetch when API key is missing and handles 5xx + invalid-schema responses", async () => {
    delete process.env.HUGGINGFACE_API_KEY;
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const noKeyRes = await parseWorkloadWithAi("Exam portal for 500 students");
    expect(noKeyRes.source).toBe("fallback");
    expect(fetchSpy).not.toHaveBeenCalled();

    process.env.HUGGINGFACE_API_KEY = "hf_test_key";

    // HTTP 500 server error from provider
    fetchSpy.mockResolvedValueOnce(new Response("Internal Server Error", { status: 500 }));
    const serverErrRes = await parseWorkloadWithAi("College ERP for 800 students");
    expect(serverErrRes.source).toBe("fallback");
    expect(serverErrRes.workload.users).toBe(800);

    // Valid JSON object that fails workload schema validation (e.g., hourlyRps wrong length / missing keys)
    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  name: "Broken Shape",
                  users: "not-a-number",
                  hourlyRps: [10, 20],
                }),
              },
            },
          ],
        }),
        { status: 200 }
      )
    );
    const invalidSchemaRes = await parseWorkloadWithAi("Food delivery for 450 students");
    expect(invalidSchemaRes.source).toBe("fallback");
    expect(invalidSchemaRes.workload.users).toBe(450);
  });

  it("handles mocked Hugging Face timeout, malformed JSON, and out-of-bounds clamping", async () => {
    process.env.HUGGINGFACE_API_KEY = "hf_test_key";

    // 1. Timeout / network failure
    vi.spyOn(globalThis, "fetch").mockRejectedValueOnce(
      new DOMException("The operation timed out", "TimeoutError")
    );
    const timeoutRes = await parseWorkloadWithAi("ERP for 900 students");
    expect(timeoutRes.source).toBe("fallback");
    expect(timeoutRes.workload.users).toBe(900);

    // 2. Malformed JSON in LLM content
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          choices: [{ message: { content: "{not-valid-json" } }],
        }),
        { status: 200 }
      )
    );
    const badJsonRes = await parseWorkloadWithAi("Food delivery for 600 users");
    expect(badJsonRes.source).toBe("fallback");
    expect(badJsonRes.workload.users).toBe(600);

    // 3. Out-of-bounds LLM output gets clamped cleanly
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  name: "  " + "X".repeat(200),
                  users: 99_999_999,
                  hourlyRps: Array(24)
                    .fill(0)
                    .map((_, i) => (i === 10 ? 9_999_999 : -50)),
                  storageGb: -20,
                  dataOutGb: 50_000_000,
                  needsOsControl: true,
                  dataMustStayOnCampus: false,
                  iaasSize: "large",
                  proactiveBuffer: true,
                }),
              },
            },
          ],
        }),
        { status: 200 }
      )
    );
    const clampedRes = await parseWorkloadWithAi("Massive portal");
    expect(clampedRes.source).toBe("huggingface");
    expect(clampedRes.workload.users).toBe(WORKLOAD_LIMITS.maxUsers);
    expect(clampedRes.workload.hourlyRps[10]).toBe(WORKLOAD_LIMITS.maxHourlyRps);
    expect(clampedRes.workload.hourlyRps[0]).toBe(0);
    expect(clampedRes.workload.storageGb).toBe(0);
    expect(clampedRes.workload.dataOutGb).toBe(WORKLOAD_LIMITS.maxDataOutGb);
    expect(clampedRes.workload.name.length).toBeLessThanOrEqual(120);
  });
});

describe("Challenger Probe 3: DB fallback concurrency & resilience", () => {
  let tempDir: string;
  let fallbackFile: string;
  const origDbUrl = process.env.DATABASE_URL;
  const origFallback = process.env.CLOUDWISE_FALLBACK_FILE;
  const origStrict = process.env.CLOUDWISE_STRICT_DB;
  const origVercel = process.env.VERCEL;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "cloudwise-challenger-db-"));
    fallbackFile = path.join(tempDir, "scenarios.json");
    delete process.env.DATABASE_URL;
    delete process.env.CLOUDWISE_STRICT_DB;
    delete process.env.VERCEL;
    process.env.CLOUDWISE_FALLBACK_FILE = fallbackFile;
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

    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it("preserves all concurrent saveScenario writes in Promise.all when fallback file already exists", async () => {
    // Seed initial scenario so the JSON file exists on disk before concurrent burst
    const seed = runEstimate(makeValidWorkload({ name: "Seed Scenario" }));
    const savedSeed = await saveScenario(seed.workload.name, seed.workload, seed);

    const batch = Array.from({ length: 8 }, (_, idx) => {
      const est = runEstimate(
        makeValidWorkload({ name: `Concurrent-${idx}`, users: 100 + idx })
      );
      return saveScenario(est.workload.name, est.workload, est);
    });

    const savedAll = await Promise.all(batch);
    const listed = await listScenarios(50);

    expect(listed).toHaveLength(9);
    expect(listed.some((s) => s.id === savedSeed.id)).toBe(true);
    for (const item of savedAll) {
      expect(listed.some((s) => s.id === item.id)).toBe(true);
    }
  });

  it("preserves all concurrent POST /api/scenarios writes in Promise.all", async () => {
    // Seed via POST so fallback file exists
    const seedRes = await scenariosPost(
      makeJsonRequest("http://localhost/api/scenarios", {
        name: "API Seed",
        workload: makeValidWorkload({ name: "API Seed" }),
      })
    );
    expect(seedRes.status).toBe(201);

    const responses = await Promise.all(
      Array.from({ length: 5 }, (_, idx) =>
        scenariosPost(
          makeJsonRequest("http://localhost/api/scenarios", {
            name: `API Concurrent ${idx}`,
            workload: makeValidWorkload({ name: `API Concurrent ${idx}`, users: 200 + idx }),
          })
        )
      )
    );
    for (const res of responses) {
      expect(res.status).toBe(201);
    }

    const listed = await listScenarios(50);
    expect(listed).toHaveLength(6);
  });

  it("recovers from corrupted/empty fallback files and enforces DatabaseConfigError (503) in strict mode", async () => {
    await fs.writeFile(fallbackFile, "{corrupted-json", "utf8");
    expect(await listScenarios()).toEqual([]);

    await fs.writeFile(fallbackFile, "", "utf8");
    expect(await listScenarios()).toEqual([]);

    process.env.CLOUDWISE_STRICT_DB = "true";
    const est = runEstimate(makeValidWorkload());
    await expect(saveScenario("StrictFail", est.workload, est)).rejects.toBeInstanceOf(
      DatabaseConfigError
    );
    await expect(getScenarioById("any")).rejects.toMatchObject({ statusCode: 503 });

    const strictPostRes = await scenariosPost(
      makeJsonRequest("http://localhost/api/scenarios", {
        name: "StrictFail",
        workload: makeValidWorkload(),
      })
    );
    expect(strictPostRes.status).toBe(503);
  });
});

describe("Challenger Probe 4: PDF export & sanitizePdfText edge cases", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("sanitizes Unicode symbols and strips unsupported non-Latin1 characters", () => {
    const input = "₹1,200 → ₹800 | users ≤ 100 | peak ≥ 50 – test — end × 2 ÷ 1 🚀";
    const sanitized = sanitizePdfText(input);

    expect(sanitized).not.toMatch(/[₹→≤≥–—×÷]/);
    expect(sanitized).toContain("INR 1,200 -> INR 800");
    expect(sanitized).toContain("users <= 100");
    expect(sanitized).toContain("peak >= 50 - test - end x 2 / 1");
    // Ensure only WinAnsi/Latin-1 printable characters remain
    expect(/^[\x20-\xFF]*$/.test(sanitized)).toBe(true);
  });

  it("exports PDF cleanly for long names, zero-RPS workloads, and proactiveBuffer negative savings", () => {
    pdfSpyState.capturedTexts.length = 0;
    pdfSpyState.savedFilenames.length = 0;

    const longName = "Very Long ABES Scenario Name ".repeat(4).trim().slice(0, 120);
    const est = runEstimate(
      makeValidWorkload({
        name: longName,
        users: 1,
        hourlyRps: Array(24).fill(0),
        storageGb: 0,
        dataOutGb: 0,
        proactiveBuffer: true,
      })
    );

    expect(est.elasticity.moneySavedPerMonth).toBeLessThan(0);
    expect(() => exportScenarioPdf(est, "abc123def456")).not.toThrow();

    expect(pdfSpyState.savedFilenames).toHaveLength(1);
    expect(pdfSpyState.savedFilenames[0]).toMatch(/^cloudwise-.*\.pdf$/);

    const joined = pdfSpyState.capturedTexts.join("\n");
    expect(joined).toContain("Net Standby Cost vs Fixed Peak:");
    expect(joined).toContain("abc123def456");
    expect(joined).not.toMatch(/[₹→≤≥–—]/);
  });
});
