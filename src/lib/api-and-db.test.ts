import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as aiParsePost } from "@/app/api/ai-parse/route";
import { POST as estimatePost } from "@/app/api/estimate/route";
import { GET as scenarioByIdGet } from "@/app/api/scenarios/[id]/route";
import {
  GET as scenariosGet,
  POST as scenariosPost,
} from "@/app/api/scenarios/route";
import { parseWorkloadPrompt, parseWorkloadWithAi } from "@/lib/ai-parser";
import { runEstimate } from "@/lib/cloudwise-engine";
import {
  DatabaseConfigError,
  getScenarioById,
  isDatabaseConfigured,
  listScenarios,
  saveScenario,
} from "@/lib/db";
import type { WorkloadInput } from "@/lib/types";
import { validateWorkloadInput, WORKLOAD_LIMITS } from "@/lib/validation";

function makeValidWorkload(overrides: Partial<WorkloadInput> = {}): WorkloadInput {
  return {
    name: "Test Workload",
    users: 500,
    hourlyRps: Array.from({ length: 24 }, (_, h) => (h >= 9 && h <= 17 ? 180 : 30)),
    storageGb: 100,
    dataOutGb: 60,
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

describe("validateWorkloadInput", () => {
  it("accepts a valid workload input and trims optional name", () => {
    const res = validateWorkloadInput(
      makeValidWorkload({ name: "  ABES ERP  ", iaasSize: "large", proactiveBuffer: true })
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.name).toBe("ABES ERP");
      expect(res.data.iaasSize).toBe("large");
      expect(res.data.proactiveBuffer).toBe(true);
    }
  });

  it("rejects non-plain-object payloads", () => {
    for (const bad of [null, undefined, [], "hello", 42, true]) {
      const res = validateWorkloadInput(bad);
      expect(res.ok).toBe(false);
    }
  });

  it("enforces finite upper and lower bounds on numeric fields and 24-hour array", () => {
    const atLimit = validateWorkloadInput(
      makeValidWorkload({
        users: WORKLOAD_LIMITS.maxUsers,
        storageGb: WORKLOAD_LIMITS.maxStorageGb,
        dataOutGb: WORKLOAD_LIMITS.maxDataOutGb,
        hourlyRps: Array(24).fill(WORKLOAD_LIMITS.maxHourlyRps),
      })
    );
    expect(atLimit.ok).toBe(true);

    const overUsers = validateWorkloadInput(
      makeValidWorkload({ users: WORKLOAD_LIMITS.maxUsers + 1 })
    );
    expect(overUsers.ok).toBe(false);

    const badRps = validateWorkloadInput(
      makeValidWorkload({
        hourlyRps: [
          ...Array(23).fill(10),
          WORKLOAD_LIMITS.maxHourlyRps + 1,
        ],
      })
    );
    expect(badRps.ok).toBe(false);

    const shortRps = validateWorkloadInput(
      makeValidWorkload({ hourlyRps: Array(23).fill(10) })
    );
    expect(shortRps.ok).toBe(false);

    const nanStorage = validateWorkloadInput(
      makeValidWorkload({ storageGb: Number.NaN })
    );
    expect(nanStorage.ok).toBe(false);

    const infDataOut = validateWorkloadInput(
      makeValidWorkload({ dataOutGb: Number.POSITIVE_INFINITY })
    );
    expect(infDataOut.ok).toBe(false);

    const badSize = validateWorkloadInput({
      ...makeValidWorkload(),
      iaasSize: "xlarge",
    });
    expect(badSize.ok).toBe(false);

    const longName = validateWorkloadInput(
      makeValidWorkload({ name: "x".repeat(121) })
    );
    expect(longName.ok).toBe(false);
  });
});

describe("AI workload parser", () => {
  const originalHfKey = process.env.HUGGINGFACE_API_KEY;

  afterEach(() => {
    if (originalHfKey === undefined) {
      delete process.env.HUGGINGFACE_API_KEY;
    } else {
      process.env.HUGGINGFACE_API_KEY = originalHfKey;
    }
    vi.restoreAllMocks();
  });

  it("parses exam portal prompt with comma-formatted numbers and OS/buffer flags", () => {
    const parsed = parseWorkloadPrompt(
      "University exam result portal for 2,000 students with 600 rps peak, 150 GB storage, 400 GB data-out, needs root OS control and standby buffer"
    );

    expect(parsed.users).toBe(2000);
    expect(Math.max(...parsed.hourlyRps)).toBe(600);
    expect(parsed.storageGb).toBe(150);
    expect(parsed.dataOutGb).toBe(400);
    expect(parsed.needsOsControl).toBe(true);
    expect(parsed.proactiveBuffer).toBe(true);
    expect(parsed.dataMustStayOnCampus).toBe(false);
  });

  it("parses food delivery 12pm-2pm window and 12am-4am window accurately", () => {
    const lunch = parseWorkloadPrompt(
      "Campus food delivery app for 800 users peaking 12pm-2pm at 350 rps"
    );
    expect(lunch.hourlyRps[12]).toBe(350);
    expect(lunch.hourlyRps[13]).toBe(350);
    expect(lunch.hourlyRps[3]).toBeLessThan(lunch.hourlyRps[12]);

    const overnight = parseWorkloadPrompt(
      "Batch ERP sync for 1,200 users running 12am-4am on-campus with 200 rps"
    );
    expect(overnight.dataMustStayOnCampus).toBe(true);
    expect(overnight.hourlyRps[0]).toBe(200);
    expect(overnight.hourlyRps[3]).toBe(200);
    expect(overnight.hourlyRps[14]).toBeLessThan(overnight.hourlyRps[0]);
  });

  it("clamps oversized parsed values to WORKLOAD_LIMITS", () => {
    const parsed = parseWorkloadPrompt(
      "Massive portal with 99,000,000 users, 5,000,000 rps, 50,000,000 GB storage, 25,000,000 GB data-out"
    );
    expect(parsed.users).toBe(WORKLOAD_LIMITS.maxUsers);
    expect(Math.max(...parsed.hourlyRps)).toBe(WORKLOAD_LIMITS.maxHourlyRps);
    expect(parsed.storageGb).toBe(WORKLOAD_LIMITS.maxStorageGb);
    expect(parsed.dataOutGb).toBe(WORKLOAD_LIMITS.maxDataOutGb);
  });

  it("uses deterministic fallback when HUGGINGFACE_API_KEY is unset and handles HF success/failure", async () => {
    delete process.env.HUGGINGFACE_API_KEY;
    const fallbackRes = await parseWorkloadWithAi("College ERP for 1,000 students");
    expect(fallbackRes.source).toBe("fallback");
    expect(fallbackRes.workload.users).toBe(1000);

    process.env.HUGGINGFACE_API_KEY = "hf_test_token";
    const mockWorkload = makeValidWorkload({ name: "HF Parsed ERP", users: 750 });
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          choices: [{ message: { content: JSON.stringify(mockWorkload) } }],
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      )
    );

    const hfRes = await parseWorkloadWithAi("ERP for 750 students");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(hfRes.source).toBe("huggingface");
    expect(hfRes.workload.users).toBe(750);

    // Non-200 response falls back gracefully
    fetchMock.mockResolvedValueOnce(new Response("rate limited", { status: 429 }));
    const recovered = await parseWorkloadWithAi("Food delivery for 500 users");
    expect(recovered.source).toBe("fallback");
    expect(recovered.workload.users).toBe(500);
  });
});

describe("db.ts local fallback & strict DB mode", () => {
  let tempDir: string;
  let fallbackFile: string;
  const origDbUrl = process.env.DATABASE_URL;
  const origFallback = process.env.CLOUDWISE_FALLBACK_FILE;
  const origStrict = process.env.CLOUDWISE_STRICT_DB;
  const origVercel = process.env.VERCEL;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "cloudwise-db-test-"));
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

  it("saves, lists, and fetches scenarios in isolated fallback file", async () => {
    expect(isDatabaseConfigured()).toBe(false);

    const est1 = runEstimate(makeValidWorkload({ name: "Scenario One", users: 300 }));
    const saved1 = await saveScenario(est1.workload.name, est1.workload, est1);
    await new Promise((r) => setTimeout(r, 5));
    const est2 = runEstimate(makeValidWorkload({ name: "Scenario Two", users: 900 }));
    const saved2 = await saveScenario(est2.workload.name, est2.workload, est2);

    expect(saved1.id).toHaveLength(12);
    const list = await listScenarios();
    expect(list).toHaveLength(2);
    expect(list[0].id).toBe(saved2.id);
    expect(list[1].id).toBe(saved1.id);

    const fetched = await getScenarioById(saved1.id);
    expect(fetched).not.toBeNull();
    expect(fetched?.name).toBe("Scenario One");
    expect(await getScenarioById("does-not-exist")).toBeNull();
  });

  it("recovers gracefully from empty or corrupted fallback JSON", async () => {
    await fs.writeFile(fallbackFile, "{broken-json", "utf8");
    expect(await listScenarios()).toEqual([]);

    await fs.writeFile(fallbackFile, "   ", "utf8");
    expect(await listScenarios()).toEqual([]);

    const est = runEstimate(makeValidWorkload({ name: "Recovered" }));
    const saved = await saveScenario(est.workload.name, est.workload, est);
    const list = await listScenarios();
    expect(list).toHaveLength(1);
    expect(list[0].id).toBe(saved.id);
  });

  it("throws DatabaseConfigError when strict DB mode is enabled without DATABASE_URL", async () => {
    process.env.CLOUDWISE_STRICT_DB = "true";
    await expect(listScenarios()).rejects.toBeInstanceOf(DatabaseConfigError);

    delete process.env.CLOUDWISE_STRICT_DB;
    process.env.VERCEL = "1";
    await expect(getScenarioById("abc")).rejects.toMatchObject({
      statusCode: 503,
    });
  });

  it("serializes concurrent fallback saves and clears cache when fallback file is deleted", async () => {
    const saves = await Promise.all(
      Array.from({ length: 10 }, (_, idx) => {
        const est = runEstimate(
          makeValidWorkload({ name: `Concurrent ${idx}`, users: 100 + idx })
        );
        return saveScenario(est.workload.name, est.workload, est);
      })
    );

    const listed = await listScenarios();
    expect(listed).toHaveLength(10);
    for (const saved of saves) {
      expect(listed.some((s) => s.id === saved.id)).toBe(true);
    }

    // Deleting the fallback file synchronizes the in-memory cache to empty
    await fs.unlink(fallbackFile);
    expect(await listScenarios()).toEqual([]);
    expect(await getScenarioById(saves[0].id)).toBeNull();
  });
});

describe("REST API route handlers", () => {
  let tempDir: string;
  const origDbUrl = process.env.DATABASE_URL;
  const origFallback = process.env.CLOUDWISE_FALLBACK_FILE;
  const origStrict = process.env.CLOUDWISE_STRICT_DB;
  const origVercel = process.env.VERCEL;
  const origHfKey = process.env.HUGGINGFACE_API_KEY;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "cloudwise-api-test-"));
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

    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it("POST /api/estimate returns 200 on valid workload and 400 on invalid/malformed payloads", async () => {
    const badJsonRes = await estimatePost(
      makeJsonRequest("http://localhost/api/estimate", "{not-json")
    );
    expect(badJsonRes.status).toBe(400);
    expect(await badJsonRes.json()).toEqual({ error: "Invalid JSON body" });

    const invalidRes = await estimatePost(
      makeJsonRequest("http://localhost/api/estimate", { users: -5 })
    );
    expect(invalidRes.status).toBe(400);
    const invalidJson = (await invalidRes.json()) as {
      error: string;
      details: string[];
    };
    expect(invalidJson.error).toBe("Validation failed");
    expect(invalidJson.details.length).toBeGreaterThan(0);

    const validRes = await estimatePost(
      makeJsonRequest("http://localhost/api/estimate", makeValidWorkload())
    );
    expect(validRes.status).toBe(200);
    const validJson = await validRes.json();
    expect(validJson.cheapestOptionId).toBeTruthy();
    expect(validJson.costs).toHaveLength(7);
  });

  it("POST/GET /api/scenarios and GET /api/scenarios/[id] persist and retrieve scenarios", async () => {
    const postRes = await scenariosPost(
      makeJsonRequest("http://localhost/api/scenarios", {
        name: "Saved ERP",
        workload: makeValidWorkload(),
      })
    );
    expect(postRes.status).toBe(201);
    const created = (await postRes.json()) as {
      id: string;
      url: string;
      name: string;
    };
    expect(created.url).toBe(`/scenario/${created.id}`);
    expect(created.name).toBe("Saved ERP");

    const listRes = await scenariosGet();
    expect(listRes.status).toBe(200);
    const listJson = (await listRes.json()) as {
      scenarios: Array<{ id: string }>;
      storageMode: string;
    };
    expect(listJson.storageMode).toBe("local-fallback");
    expect(listJson.scenarios.some((s) => s.id === created.id)).toBe(true);

    const getRes = await scenarioByIdGet(
      new NextRequest(`http://localhost/api/scenarios/${created.id}`),
      { params: Promise.resolve({ id: created.id }) }
    );
    expect(getRes.status).toBe(200);
    const getJson = (await getRes.json()) as { scenario: { id: string } };
    expect(getJson.scenario.id).toBe(created.id);

    const missingRes = await scenarioByIdGet(
      new NextRequest("http://localhost/api/scenarios/missing123"),
      { params: Promise.resolve({ id: "missing123" }) }
    );
    expect(missingRes.status).toBe(404);

    // Strict DB returns 503 when DATABASE_URL is missing
    process.env.CLOUDWISE_STRICT_DB = "true";
    const strictRes = await scenariosGet();
    expect(strictRes.status).toBe(503);
  });

  it("POST /api/ai-parse validates prompt length and returns fallback workload", async () => {
    const badJsonRes = await aiParsePost(
      makeJsonRequest("http://localhost/api/ai-parse", "{bad")
    );
    expect(badJsonRes.status).toBe(400);

    const shortRes = await aiParsePost(
      makeJsonRequest("http://localhost/api/ai-parse", { prompt: "hi" })
    );
    expect(shortRes.status).toBe(400);

    const okRes = await aiParsePost(
      makeJsonRequest("http://localhost/api/ai-parse", {
        prompt: "Exam portal for 1,500 students 9am-1pm with 450 rps",
      })
    );
    expect(okRes.status).toBe(200);
    const okJson = (await okRes.json()) as {
      source: string;
      workload: { users: number; hourlyRps: number[] };
    };
    expect(okJson.source).toBe("fallback");
    expect(okJson.workload.users).toBe(1500);
    expect(Math.max(...okJson.workload.hourlyRps)).toBe(450);
  });
});
