import { neon } from "@neondatabase/serverless";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type {
  DeploymentModel,
  EstimateResponse,
  ServiceModel,
  WorkloadInput,
} from "@/lib/types";

export interface SavedScenarioRecord {
  id: string;
  name: string;
  workload: Required<WorkloadInput>;
  estimate: EstimateResponse;
  createdAt: string; // ISO-8601
}

export interface SavedScenarioSummary {
  id: string;
  name: string;
  serviceModel: ServiceModel;
  deploymentModel: DeploymentModel;
  cheapestOptionId: string;
  cheapestMonthlyCost: number;
  users: number;
  peakRps: number;
  overProvisioningWastePercent: number;
  totalSlaBreachHours: number;
  createdAt: string; // ISO-8601
}

export class DatabaseConfigError extends Error {
  readonly statusCode = 503;

  constructor(message: string) {
    super(message);
    this.name = "DatabaseConfigError";
  }
}

export function isDatabaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL?.trim());
}

function isStrictDbMode(): boolean {
  return (
    process.env.VERCEL === "1" || process.env.CLOUDWISE_STRICT_DB === "true"
  );
}

function generateScenarioId(): string {
  return crypto.randomUUID().replace(/-/g, "").slice(0, 12);
}

function parseJsonColumn<T>(value: unknown): T {
  if (typeof value === "string") {
    return JSON.parse(value) as T;
  }
  return value as T;
}

function toSummary(record: SavedScenarioRecord): SavedScenarioSummary {
  const peakRps = Math.max(...record.workload.hourlyRps, 0);
  const cheapestOption = record.estimate.costs.find(
    (c) => c.id === record.estimate.cheapestOptionId
  );

  return {
    id: record.id,
    name: record.name,
    serviceModel: record.estimate.recommendation.serviceModel,
    deploymentModel: record.estimate.recommendation.deploymentModel,
    cheapestOptionId: record.estimate.cheapestOptionId,
    cheapestMonthlyCost: cheapestOption?.totalMonthlyCost ?? 0,
    users: record.workload.users,
    peakRps,
    overProvisioningWastePercent:
      record.estimate.elasticity.overProvisioningWastePercent,
    totalSlaBreachHours: record.estimate.elasticity.totalSlaBreachHours,
    createdAt: record.createdAt,
  };
}

// --- Neon Postgres state ---
let schemaPromise: Promise<void> | null = null;
let schemaDatabaseUrl: string | null = null;

async function ensureSchema(databaseUrl: string): Promise<void> {
  if (schemaPromise && schemaDatabaseUrl === databaseUrl) {
    return schemaPromise;
  }

  schemaDatabaseUrl = databaseUrl;
  schemaPromise = (async () => {
    const sql = neon(databaseUrl);
    await sql`
      CREATE TABLE IF NOT EXISTS scenarios (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        workload_json JSONB NOT NULL,
        estimate_json JSONB NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `;
  })().catch((err) => {
    schemaPromise = null;
    schemaDatabaseUrl = null;
    throw err;
  });

  return schemaPromise;
}

// --- Local tmp-file + globalThis fallback store ---
type FallbackStoreRegistry = Map<string, Map<string, SavedScenarioRecord>>;
type FallbackQueueRegistry = Map<string, Promise<void>>;

const globalForCloudWise = globalThis as typeof globalThis & {
  __cloudwiseFallbackStores?: FallbackStoreRegistry;
  __cloudwiseFallbackQueues?: FallbackQueueRegistry;
};

function getFallbackRegistry(): FallbackStoreRegistry {
  if (!globalForCloudWise.__cloudwiseFallbackStores) {
    globalForCloudWise.__cloudwiseFallbackStores = new Map();
  }
  return globalForCloudWise.__cloudwiseFallbackStores;
}

function getFallbackQueueRegistry(): FallbackQueueRegistry {
  if (!globalForCloudWise.__cloudwiseFallbackQueues) {
    globalForCloudWise.__cloudwiseFallbackQueues = new Map();
  }
  return globalForCloudWise.__cloudwiseFallbackQueues;
}

function withFileLock<T>(filePath: string, fn: () => Promise<T>): Promise<T> {
  const queues = getFallbackQueueRegistry();
  const prev = queues.get(filePath) ?? Promise.resolve();
  const next = prev.then(fn, fn);
  const settled = next.then(
    () => undefined,
    () => undefined
  );
  queues.set(filePath, settled);
  settled.then(() => {
    if (queues.get(filePath) === settled) {
      queues.delete(filePath);
    }
  });
  return next;
}

function resolveFallbackFilePath(): string {
  const custom = process.env.CLOUDWISE_FALLBACK_FILE?.trim();
  const target =
    custom && custom.length > 0
      ? custom
      : path.join(os.tmpdir(), "cloudwise-dev-scenarios.json");
  return path.resolve(target);
}

function isValidStoredRecord(value: unknown): value is SavedScenarioRecord {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Partial<SavedScenarioRecord>;
  return (
    typeof candidate.id === "string" &&
    candidate.id.length > 0 &&
    typeof candidate.name === "string" &&
    typeof candidate.createdAt === "string" &&
    typeof candidate.workload === "object" &&
    candidate.workload !== null &&
    Array.isArray(candidate.workload.hourlyRps) &&
    typeof candidate.estimate === "object" &&
    candidate.estimate !== null
  );
}

async function readFallbackStore(
  filePath: string
): Promise<Map<string, SavedScenarioRecord>> {
  const registry = getFallbackRegistry();

  try {
    const raw = await fs.readFile(filePath, "utf8");
    const trimmed = raw.trim();
    if (!trimmed) {
      const empty = new Map<string, SavedScenarioRecord>();
      registry.set(filePath, empty);
      return empty;
    }

    const parsed: unknown = JSON.parse(trimmed);
    const store = new Map<string, SavedScenarioRecord>();
    if (Array.isArray(parsed)) {
      for (const item of parsed) {
        if (isValidStoredRecord(item)) {
          store.set(item.id, item);
        }
      }
    }
    registry.set(filePath, store);
    return store;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException | undefined)?.code;
    if (code === "ENOENT") {
      registry.delete(filePath);
      return new Map<string, SavedScenarioRecord>();
    }

    // Corrupted JSON or unreadable file: recover gracefully as empty store.
    const empty = new Map<string, SavedScenarioRecord>();
    registry.set(filePath, empty);
    return empty;
  }
}

async function writeFallbackStore(
  filePath: string,
  store: Map<string, SavedScenarioRecord>
): Promise<void> {
  const registry = getFallbackRegistry();
  registry.set(filePath, store);

  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const records = Array.from(store.values());
  await fs.writeFile(filePath, JSON.stringify(records, null, 2), "utf8");
}

function assertDbOrFallbackAllowed(): string | null {
  const dbUrl = process.env.DATABASE_URL?.trim();
  if (dbUrl) {
    return dbUrl;
  }
  if (isStrictDbMode()) {
    throw new DatabaseConfigError(
      "DATABASE_URL is not configured. Set DATABASE_URL in environment variables."
    );
  }
  return null;
}

export async function saveScenario(
  name: string,
  workload: Required<WorkloadInput>,
  estimate: EstimateResponse
): Promise<SavedScenarioRecord> {
  const dbUrl = assertDbOrFallbackAllowed();
  const cleanName = name.trim() || "Untitled Workload";
  const id = generateScenarioId();
  const createdAt = new Date().toISOString();

  const record: SavedScenarioRecord = {
    id,
    name: cleanName,
    workload,
    estimate,
    createdAt,
  };

  if (dbUrl) {
    await ensureSchema(dbUrl);
    const sql = neon(dbUrl);
    const workloadJson = JSON.stringify(workload);
    const estimateJson = JSON.stringify(estimate);

    await sql`
      INSERT INTO scenarios (id, name, workload_json, estimate_json, created_at)
      VALUES (${id}, ${cleanName}, ${workloadJson}::jsonb, ${estimateJson}::jsonb, ${createdAt}::timestamptz)
    `;
    return record;
  }

  const filePath = resolveFallbackFilePath();
  await withFileLock(filePath, async () => {
    const store = await readFallbackStore(filePath);
    store.set(id, record);
    await writeFallbackStore(filePath, store);
  });
  return record;
}

export async function listScenarios(
  limit = 50
): Promise<SavedScenarioSummary[]> {
  const dbUrl = assertDbOrFallbackAllowed();
  const safeLimit = Math.max(1, Math.min(200, Math.floor(limit)));

  if (dbUrl) {
    await ensureSchema(dbUrl);
    const sql = neon(dbUrl);
    const rows = (await sql`
      SELECT id, name, workload_json, estimate_json, created_at
      FROM scenarios
      ORDER BY created_at DESC
      LIMIT ${safeLimit}
    `) as Array<{
      id: string;
      name: string;
      workload_json: unknown;
      estimate_json: unknown;
      created_at: Date | string;
    }>;

    return rows.map((row) => {
      const record: SavedScenarioRecord = {
        id: row.id,
        name: row.name,
        workload: parseJsonColumn<Required<WorkloadInput>>(row.workload_json),
        estimate: parseJsonColumn<EstimateResponse>(row.estimate_json),
        createdAt:
          row.created_at instanceof Date
            ? row.created_at.toISOString()
            : new Date(String(row.created_at)).toISOString(),
      };
      return toSummary(record);
    });
  }

  const filePath = resolveFallbackFilePath();
  const store = await withFileLock(filePath, () => readFallbackStore(filePath));
  return Array.from(store.values())
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, safeLimit)
    .map(toSummary);
}

export async function getScenarioById(
  id: string
): Promise<SavedScenarioRecord | null> {
  const dbUrl = assertDbOrFallbackAllowed();
  const cleanId = id.trim();
  if (!cleanId) return null;

  if (dbUrl) {
    await ensureSchema(dbUrl);
    const sql = neon(dbUrl);
    const rows = (await sql`
      SELECT id, name, workload_json, estimate_json, created_at
      FROM scenarios
      WHERE id = ${cleanId}
      LIMIT 1
    `) as Array<{
      id: string;
      name: string;
      workload_json: unknown;
      estimate_json: unknown;
      created_at: Date | string;
    }>;

    if (rows.length === 0) {
      return null;
    }

    const row = rows[0];
    return {
      id: row.id,
      name: row.name,
      workload: parseJsonColumn<Required<WorkloadInput>>(row.workload_json),
      estimate: parseJsonColumn<EstimateResponse>(row.estimate_json),
      createdAt:
        row.created_at instanceof Date
          ? row.created_at.toISOString()
          : new Date(String(row.created_at)).toISOString(),
    };
  }

  const filePath = resolveFallbackFilePath();
  const store = await withFileLock(filePath, () => readFallbackStore(filePath));
  return store.get(cleanId) ?? null;
}
