# CloudWise — 800-User Scalability Engineering Verification & Staging Load-Test Plan

**Status:** `ENGINEERING BOTTLENECK ANALYSIS — NOT LOAD-TESTED`  
**Important Rule:** Do **not** execute an uncontrolled 800-user load test against the live public production URL (`https://cloud-wise-phi.vercel.app/`). Run load tests only against an authorised staging deployment with quota/budget guardrails configured.

---

## 1. Concurrent Users vs. Offered RPS Distinction

800 concurrent students do **not** automatically equal 800 requests/second:

$$\text{RPS} = \frac{\text{concurrent\_users} \times \text{active\_user\_percentage} \times \text{requests\_per\_user\_per\_minute}}{60}$$

For example, 800 concurrent users where `40%` are actively clicking and submitting an average of `12 req/min` yields `32 req/s`, with localized spikes when batches save scenarios or call AI parsing simultaneously.

---

## 2. Actual Architecture Inspection (Where Traffic Goes)

1. **Frontend Client & Browser Engine (`src/components/CloudWiseDashboard.tsx`):**
   - Live interactive edits (`runEstimate`, curve painting, Cost Comparison, Elasticity, Blast Lab, FinOps, Verdict) execute deterministically inside the user's browser without triggering an API request per slider change.
   - `GET /`, `/how-we-decide`, `/lab`, `/intelligence`, `/verdict`, and `/compare` are served via Vercel Edge CDN.
2. **Stateless Serverless API Tier (`src/app/api/**`):**
   - `POST /api/estimate`, `POST /api/simulate`, `POST /api/decision-trace`, `POST /api/security-assessment`, and `POST /api/sensitivity-analysis` run stateless pure-TypeScript CPU calculations with strict payload validation (`src/lib/validation.ts`).
   - API rate limiting is currently **not implemented** (`rateLimitingConfigured = false` in `Security Sentinel`).
3. **Database Layer (`src/lib/db.ts` -> Neon Serverless Postgres):**
   - Uses `@neondatabase/serverless` HTTP SQL (`neon(DATABASE_URL)`), avoiding traditional TCP connection pool exhaustion across ephemeral serverless invocations.
   - `GET /api/scenarios` orders by `created_at DESC` (`LIMIT 100`) on every uncached request (no `Cache-Control` header or pagination cache currently configured).
4. **Optional External AI Provider (`src/lib/ai-parser.ts`):**
   - Calls `router.huggingface.co` with an `8000ms` timeout (`AbortSignal.timeout(8000)`) and falls back automatically to deterministic `parseWorkloadPrompt()`.

---

## 3. Candidate Bottlenecks (Hypotheses Requiring Staging Measurement)

Until measured under controlled load on staging, the true first failure point cannot be asserted without evidence. Key candidates identified from inspection:

1. **Vercel Hobby Serverless Concurrency / Execution Quotas:** Simultaneous burst saves (`POST /api/scenarios`) or SSR `/scenario/[id]` renders compete for free-tier concurrency.
2. **Neon Free-Tier Compute Wake-Up & Query Contention:** Cold scale-to-zero wake latency (~0.5–1.5s) and concurrent writes (`INSERT INTO scenarios`) / full uncached list scans (`GET /api/scenarios`).
3. **Missing API Rate Limiting:** Without per-IP throttling on `/api/ai-parse` and `/api/scenarios`, rapid automated bursts hit compute and database tiers unthrottled.
4. **Hugging Face Inference API `429` Quota:** Free external inference tier rate-limits concurrent LLM calls, triggering fallback rather than crashing.

---

## 4. Controlled Staging Load-Test Plan (`k6`)

Use `k6` strictly against an **authorised staging URL** (`STAGING_BASE_URL`) with a separate staging Neon branch and without sending live traffic to Hugging Face during baseline capacity benchmarking.

### Target Metrics & Pass Criteria

| Metric | Target / Observation Threshold |
|---|---|
| Virtual Users (VUs) | Ramp `0 -> 100 -> 400 -> 800` over `12 minutes` |
| Offered Request Rate (RPS) | Measure actual achieved RPS across stages |
| HTTP Response Latency | Track `p50`, `p95`, and `p99` separately for `/api/estimate`, `/api/scenarios`, and SSR `/scenario/[id]` |
| Error Rate (`http_req_failed`) | `< 1.0%` (`HTTP 5xx` / timeout rate recorded separately from intentional `400` validation tests) |
| Neon DB Query Latency | Measure `INSERT` (`POST /api/scenarios`) and `SELECT` (`GET /api/scenarios/[id]`) duration inside staging DB compute |
| Serverless Function Failures | Zero unhandled exceptions or `FUNCTION_INVOCATION_TIMEOUT` errors in Vercel logs |

### Reference `k6` Script (`scratch/k6-staging-load.js` equivalent)

```javascript
import http from "k6/http";
import { check, sleep } from "k6";
import { Trend, Rate } from "k6/metrics";

const estimateDuration = new Trend("estimate_duration_ms");
const scenarioReadDuration = new Trend("scenario_read_duration_ms");
const scenarioWriteDuration = new Trend("scenario_write_duration_ms");
const errorRate = new Rate("unexpected_error_rate");

export const options = {
  stages: [
    { duration: "2m", target: 100 }, // Warm-up
    { duration: "3m", target: 400 }, // Mid-scale ramp
    { duration: "4m", target: 800 }, // Peak 800 concurrent VUs
    { duration: "2m", target: 800 }, // Steady sustain at 800 VUs
    { duration: "1m", target: 0 },   // Ramp-down
  ],
  thresholds: {
    http_req_failed: ["rate<0.01"],
    estimate_duration_ms: ["p(95)<500", "p(99)<1200"],
    scenario_read_duration_ms: ["p(95)<1500"],
  },
};

const BASE_URL = __ENV.STAGING_BASE_URL; // Never point at public production without authorization
const SCENARIO_ID = __ENV.SEED_SCENARIO_ID;

const samplePayload = JSON.stringify({
  name: "Staging Load Test Sample",
  users: 800,
  hourlyRps: [
    40, 35, 30, 30, 35, 50, 90, 160, 280, 360, 420, 400,
    350, 320, 310, 300, 260, 210, 180, 140, 110, 80, 60, 45,
  ],
  storageGb: 100,
  dataOutGb: 80,
  needsOsControl: false,
  dataMustStayOnCampus: false,
  iaasSize: "medium",
  proactiveBuffer: false,
});

export default function () {
  // Mix reflecting student usage: ~70% stateless estimate, ~25% scenario read, ~5% DB write
  const roll = Math.random();

  if (roll < 0.7) {
    const res = http.post(`${BASE_URL}/api/estimate`, samplePayload, {
      headers: { "Content-Type": "application/json" },
    });
    estimateDuration.add(res.timings.duration);
    const ok = check(res, { "estimate HTTP 200": (r) => r.status === 200 });
    errorRate.add(!ok);
  } else if (roll < 0.95 && SCENARIO_ID) {
    const res = http.get(`${BASE_URL}/api/scenarios/${SCENARIO_ID}`);
    scenarioReadDuration.add(res.timings.duration);
    const ok = check(res, { "scenario read HTTP 200": (r) => r.status === 200 });
    errorRate.add(!ok);
  } else {
    const res = http.post(
      `${BASE_URL}/api/scenarios`,
      JSON.stringify({ name: `k6-vu-${__VU}`, workload: JSON.parse(samplePayload) }),
      { headers: { "Content-Type": "application/json" } }
    );
    scenarioWriteDuration.add(res.timings.duration);
    const ok = check(res, { "scenario write HTTP 201": (r) => r.status === 201 });
    errorRate.add(!ok);
  }

  // Realistic active student think time (~5s => ~0.2 RPS per active user)
  sleep(5);
}
```

Execute only against staging:
```bash
k6 run -e STAGING_BASE_URL=https://staging.example.vercel.app -e SEED_SCENARIO_ID=<id> load-test.js
```

---

## 5. Recommended Hardening Improvements

1. **Add edge/serverless rate limiting** (e.g., sliding window per IP on `/api/ai-parse` and `POST /api/scenarios`).
2. **Add short-lived caching headers (`s-maxage=15, stale-while-revalidate=30`) or pagination** to `GET /api/scenarios` so list refreshes do not repeatedly scan Neon on concurrent loads.
3. **Add DB index on `scenarios (created_at DESC)`** in `db.ts` migration initialization (`CREATE INDEX IF NOT EXISTS idx_scenarios_created_at ON scenarios (created_at DESC)`).
