# CloudWise — ABES Cloud Workload & Cost Advisor

---

## 1. Project Overview

- **Project Name:** CloudWise
- **Student Name:** Shashwat Rastogi
- **Roll Number:** `2500320101060`
- **Problem Chosen:** Problem 2 — CloudWise
- **Summary:** Interactive cloud advisor comparing service models, deployment options, monthly costs, and elasticity.

---

## 2. System Parameters

All calculation parameters and the ABES Cloud simulated rate card live in a single source-of-truth configuration file: **`src/config/cloudwise.ts`**.

| Parameter | Value | Description |
| :--- | :--- | :--- |
| **Target Utilisation** | `70%` (`0.70`) | Maximum steady-state load factor per instance (`SYSTEM_PARAMS.targetUtilisation`) |
| **Minimum Instances** | `1` | Minimum active instances enforced at every hour (`SYSTEM_PARAMS.minimumInstances`) |
| **Scale-Up Delay** | `1 hour` | Newly provisioned instances serve traffic only from the next hour (`SYSTEM_PARAMS.scaleUpDelayHours`) |
| **Month Length** | `720 hours` | `24 hours/day × 30 days/month` (`SYSTEM_PARAMS.hoursPerMonth`) |
| **Instance Formula** | `max(1, ceil(rps / (capacity × 0.70)))` | Hourly required instances clamped at `>= 1` (`calculateInstancesNeeded`) |

### ABES Cloud Rate Card (`src/config/cloudwise.ts`)

- **IaaS VMs (On-Demand):**
  - Small (2 vCPU, 4 GB RAM): `₹4/hr` · `100 req/s` capacity
  - Medium (4 vCPU, 8 GB RAM): `₹8/hr` · `200 req/s` capacity
  - Large (8 vCPU, 16 GB RAM): `₹16/hr` · `400 req/s` capacity
- **Reserved IaaS:** `40%` discount off on-demand hourly rate, billed across all `720 hours/month` for peak capacity.
- **PaaS App Instance:** `₹6/hr` · `150 req/s` capacity.
- **SaaS Subscription:** `₹150/user/month`.
- **On-Premise Server (= VM Large):** `₹2,40,000` one-time CAPEX (amortized over `36 months`) + `₹3,000/month` power & upkeep · `400 req/s` capacity.
- **Storage & Egress:** `₹2/GB-month` storage, `₹5/GB` data transfer out.

---

## 3. Technical Architecture

```mermaid
flowchart LR
    User["Student / Judge Browser<br/>(React 19 + Tailwind CSS v4 + SVG Charts + jsPDF)"]
    NextUI["Vercel Frontend & SSR<br/>(Next.js 15 App Router:<br/>/, /compare, /how-we-decide, /scenario/id)"]
    NextAPI["Vercel Serverless Functions<br/>(GET /health, POST /api/estimate,<br/>GET|POST /api/scenarios,<br/>GET /api/scenarios/id, POST /api/ai-parse)"]
    NeonDB[("Neon Serverless Postgres<br/>(scenarios table: id, name,<br/>workload_json, estimate_json, created_at)")]
    HF["Hugging Face Inference API<br/>(Qwen/Qwen2.5-7B-Instruct<br/>+ Rule-Based Parser Fallback)"]
    BrowserPDF["Client-Side PDF & Local Fallback<br/>(jsPDF A4 Export / tmp JSON in dev)"]

    User -->|"HTTPS Page & Interactive UI"| NextUI
    User -->|"REST JSON Requests"| NextAPI
    User -->|"Client-Side Download"| BrowserPDF
    NextUI -->|"SSR Scenario Lookup"| NeonDB
    NextAPI -->|"HTTPS SQL (@neondatabase/serverless)"| NeonDB
    NextAPI -->|"HTTPS Chat Completions (Optional)"| HF
```

### Component Breakdown & Service Models

| Layer | Technology & Where It Runs | Service Model | Justification |
| :--- | :--- | :--- | :--- |
| **Frontend** | Next.js 15 App Router, React 19, Tailwind CSS v4, SVG charts, and `jspdf` running on Vercel Edge/CDN & the user's browser | **PaaS** (hosted on Vercel) | Managed build, global CDN distribution, and automatic HTTPS without managing web servers or OS patches. |
| **Backend / API** | Next.js Route Handlers (`/health`, `/api/estimate`, `/api/scenarios`, `/api/scenarios/[id]`, `/api/ai-parse`) running as stateless serverless functions on Vercel | **PaaS** (Serverless Functions) | Auto-scales per HTTP request from 0 to concurrent spikes without provisioning or maintaining VM fleets. |
| **Database** | PostgreSQL (`scenarios` table) hosted on **Neon Serverless Postgres** accessed over HTTP via `@neondatabase/serverless` | **PaaS** (Managed DBaaS) | Managed PostgreSQL with automatic schema creation, scale-to-zero compute, and HTTP-based connectionless querying. |
| **Storage & AI** | Ephemeral client-side PDF generation via `jspdf` + JSONB scenario storage in Neon Postgres; optional **Hugging Face Free Inference API** (`router.huggingface.co`) with local deterministic fallback | **SaaS** (Hugging Face Inference) / **PaaS** (Neon JSONB) | Consumes ready-to-use LLM inference over HTTPS API with zero model hosting or GPU infrastructure management. |

---

## 4. Proof of Zero Cost

Every external platform and developer service used by CloudWise operates strictly within permanent free tiers:

| Service | Tier Used | Free-Tier Allowance |
| :--- | :--- | :--- |
| **Vercel** | Hobby (Free) | Free Next.js hosting, automatic HTTPS, serverless functions, and preview deployments |
| **Neon Postgres** | Free Plan | Free serverless PostgreSQL database with scale-to-zero compute and HTTP driver support |
| **GitHub** | Free | Free source code hosting, version control, and Vercel Git integration |
| **Hugging Face** | Free Inference API | Free-tier inference calls (plus built-in deterministic rule-based fallback if no token is set) |

**Payment & Billing Declaration:** No credit card or debit card was entered on any platform, and no paid plan, trial upgrade, or billed add-on was started.

---

## 5. Scaling to 800 Users

If **800 ABES students** open and actively use CloudWise concurrently (for example, during a live classroom walkthrough or hackathon evaluation):

### What Fails First?

1. **Neon Postgres Free Compute Cold-Start & Connection Bursts:** Under traditional TCP PostgreSQL (`pg`) pools, 800 concurrent requests across multiple serverless function instances can exhaust database connection limits (`max_connections`) or stall during Neon's scale-to-zero wake-up (~500 ms–1.5 s).
2. **Serverless Function Concurrency & External AI Rate Limits:** Simultaneous requests to `POST /api/ai-parse` using a single free-tier `HUGGINGFACE_API_KEY` would hit Hugging Face's per-minute rate limit (`429`) before Next.js compute limits are reached.

### How CloudWise's Architecture Handles 800 Concurrent Users

- **Client-Side Live Cost & Elasticity Calculations:** All interactive sliders, 24-hour curve edits, cost tables, mixed-plan optimization, break-even calculations, and PDF exports run directly in the browser using `runEstimate()` (`src/lib/cloudwise-engine.ts`) with **zero backend round-trips per interaction**.
- **Stateless Serverless Elasticity:** API routes hold no in-memory user sessions, allowing Vercel's PaaS function layer to horizontally replicate across concurrent requests automatically.
- **Connectionless HTTP SQL (`@neondatabase/serverless`):** Database queries use Neon's serverless HTTP fetch driver (`neon(DATABASE_URL)`) rather than persistent TCP sockets, eliminating connection-pool exhaustion across 800 concurrent clients. Furthermore, the schema initializer (`ensureSchema()`) resets its cached promise on failure so transient cold-start errors recover cleanly without poisoning warm instances.
- **Graceful AI Fallback:** If the Hugging Face free inference endpoint throttles or times out (`8000 ms` `AbortSignal.timeout`), `POST /api/ai-parse` transparently falls back to the deterministic local rule-based parser (`parseWorkloadPrompt`), ensuring 100% availability for all 800 users.

---

## 6. Setup & API

### Local Setup

1. **Clone & install dependencies:**
   ```bash
   git clone https://github.com/Shashwat-Rastogi/cloud_wise.git
   cd cloud_wise
   npm install
   ```

2. **Configure environment variables (`.env.local`):**
   Copy `.env.example` to `.env.local` and fill in values as needed:
   ```env
   # Neon / Supabase Postgres connection string (required in production; optional locally)
   DATABASE_URL=

   # Optional: free Hugging Face API token for plain-English AI workload autofill
   HUGGINGFACE_API_KEY=

   # Optional: override git commit SHA locally (Vercel sets VERCEL_GIT_COMMIT_SHA automatically)
   NEXT_PUBLIC_COMMIT_SHA=
   ```
   > **Note:** In local development without `DATABASE_URL`, CloudWise gracefully stores saved scenarios in a temporary OS file (`os.tmpdir()/cloudwise-dev-scenarios.json`) without modifying the repository tree. In production (`VERCEL=1` or `CLOUDWISE_STRICT_DB=true`), `DATABASE_URL` is strictly required.

3. **Run development server, unit tests, and production build:**
   ```bash
   npm run dev      # Start Next.js dev server at http://localhost:3000
   npm test         # Run Vitest unit & API/DB test suite
   npm run build    # TypeScript check + Next.js production build
   ```

---

### REST API Reference

#### 1. `GET /health`
Returns candidate roll number, problem number, and short git commit SHA.

**Response (`200 OK`):**
```json
{
  "roll_no": "2500320101060",
  "problem": 2,
  "commit": "a1b2c3d"
}
```

---

#### 2. `POST /api/estimate`
Validates a `WorkloadInput` payload and returns the complete recommendation, 7-option monthly cost breakdown, 24-hour elasticity simulation, optimal mixed plan, and 48-month break-even series.

**Request:**
```json
{
  "name": "Food Delivery",
  "users": 800,
  "hourlyRps": [
    20, 15, 10, 8, 10, 15, 25, 45, 70, 85, 110, 220,
    340, 310, 140, 90, 100, 150, 260, 410, 440, 320, 150, 55
  ],
  "storageGb": 60,
  "dataOutGb": 150,
  "needsOsControl": false,
  "dataMustStayOnCampus": false,
  "iaasSize": "medium",
  "proactiveBuffer": false
}
```

**Response (`200 OK`):**
```json
{
  "workload": {
    "name": "Food Delivery",
    "users": 800,
    "hourlyRps": [
      20, 15, 10, 8, 10, 15, 25, 45, 70, 85, 110, 220,
      340, 310, 140, 90, 100, 150, 260, 410, 440, 320, 150, 55
    ],
    "storageGb": 60,
    "dataOutGb": 150,
    "needsOsControl": false,
    "dataMustStayOnCampus": false,
    "iaasSize": "medium",
    "proactiveBuffer": false
  },
  "recommendation": {
    "serviceModel": "PaaS",
    "deploymentModel": "Public",
    "reasons": [
      "No OS-level control is needed and variable traffic benefits from managed PaaS auto-scaling.",
      "No campus data-residency restriction; Public cloud delivers maximum elasticity and pay-as-you-go savings."
    ],
    "rulesEvaluated": [
      { "id": "S3", "title": "Managed Elastic App → PaaS", "condition": "Otherwise (no OS control needed)", "outcome": "Service Model: PaaS", "matched": true },
      { "id": "D4", "title": "Unrestricted Elastic Workload → Public", "condition": "Otherwise", "outcome": "Deployment Model: Public", "matched": true }
    ]
  },
  "costs": [
    {
      "id": "iaas-ondemand-medium",
      "label": "IaaS VM Medium (4 vCPU, 8 GB) (On-Demand)",
      "category": "IaaS On-Demand",
      "computeCost": 9360,
      "storageCost": 120,
      "transferCost": 750,
      "totalMonthlyCost": 10230,
      "notes": "39 instance-hrs/day × 30 days @ ₹8/hr"
    },
    {
      "id": "paas",
      "label": "PaaS App Instance",
      "category": "PaaS",
      "computeCost": 8460,
      "storageCost": 120,
      "transferCost": 750,
      "totalMonthlyCost": 9330,
      "notes": "47 instance-hrs/day × 30 days @ ₹6/hr"
    }
  ],
  "cheapestOptionId": "paas",
  "elasticity": {
    "instanceLabel": "IaaS VM Medium (4 vCPU, 8 GB)",
    "instanceCapacityRps": 200,
    "effectiveCapacityPerInstance": 140,
    "fixedPeakInstances": 4,
    "totalDynamicInstanceHours": 39,
    "totalFixedInstanceHours": 96,
    "overProvisioningWastePercent": 59.38,
    "moneySavedPerMonth": 13680,
    "slaBreachHours": [11, 12, 17, 19, 20],
    "totalSlaBreachHours": 5,
    "hourly": [
      { "hour": 0, "rps": 20, "neededInstances": 1, "activeInstances": 1, "fixedPeakInstances": 4, "capacityProvidedRps": 140, "slaBreach": false, "unservedRps": 0 }
    ]
  },
  "breakEven": {
    "breakEvenMonth": null,
    "horizonMonths": 48,
    "cloudOptionLabel": "PaaS App Instance",
    "series": [
      { "month": 1, "cloudCumulative": 9330, "onPremiseCumulative": 486000 }
    ]
  },
  "mixedPlan": {
    "iaasSize": "medium",
    "reservedBaseCount": 1,
    "reservedMonthlyCost": 3456,
    "onDemandBurstMonthlyCost": 3600,
    "storageCost": 120,
    "transferCost": 750,
    "totalMonthlyCost": 7926,
    "savingsVsPureOnDemand": 2304,
    "savingsVsPureReserved": 6768
  }
}
```

**Error (`400 Bad Request`):**
```json
{
  "error": "Validation failed",
  "details": ["hourlyRps must be an array of exactly 24 numbers."]
}
```

---

#### 3. `GET /api/scenarios`
Lists saved scenarios ordered by most recently created (`createdAt` descending).

**Response (`200 OK`):**
```json
{
  "scenarios": [
    {
      "id": "9f3a1c7e4b20",
      "name": "Food Delivery",
      "serviceModel": "PaaS",
      "deploymentModel": "Public",
      "cheapestOptionId": "paas",
      "cheapestMonthlyCost": 9330,
      "users": 800,
      "peakRps": 440,
      "overProvisioningWastePercent": 59.38,
      "totalSlaBreachHours": 5,
      "createdAt": "2026-12-18T13:00:00.000Z"
    }
  ],
  "storageMode": "postgres"
}
```

---

#### 4. `POST /api/scenarios`
Validates a workload (accepting either `{ name?, workload }` or a direct `WorkloadInput`), computes the estimate, and persists the scenario.

**Request:**
```json
{
  "name": "Food Delivery Peak",
  "workload": {
    "users": 800,
    "hourlyRps": [
      20, 15, 10, 8, 10, 15, 25, 45, 70, 85, 110, 220,
      340, 310, 140, 90, 100, 150, 260, 410, 440, 320, 150, 55
    ],
    "storageGb": 60,
    "dataOutGb": 150,
    "needsOsControl": false,
    "dataMustStayOnCampus": false,
    "iaasSize": "medium",
    "proactiveBuffer": false
  }
}
```

**Response (`201 Created`):**
```json
{
  "id": "9f3a1c7e4b20",
  "url": "/scenario/9f3a1c7e4b20",
  "name": "Food Delivery Peak",
  "workload": { "...": "Normalized WorkloadInput" },
  "estimate": { "...": "Full EstimateResponse" },
  "createdAt": "2026-12-18T13:00:00.000Z"
}
```

---

#### 5. `GET /api/scenarios/[id]`
Retrieves a single saved scenario by its 12-character ID for shareable links (`/scenario/[id]`) and side-by-side comparison (`/compare`).

**Response (`200 OK`):**
```json
{
  "scenario": {
    "id": "9f3a1c7e4b20",
    "name": "Food Delivery Peak",
    "workload": { "...": "Normalized WorkloadInput" },
    "estimate": { "...": "Full EstimateResponse" },
    "createdAt": "2026-12-18T13:00:00.000Z"
  }
}
```

**Error (`404 Not Found`):**
```json
{
  "error": "Scenario not found"
}
```

---

#### 6. `POST /api/ai-parse`
Converts a plain-English workload description into a structured `WorkloadInput` using Hugging Face (`Qwen/Qwen2.5-7B-Instruct`) when `HUGGINGFACE_API_KEY` is configured, with automatic fallback to the deterministic rule-based parser.

**Request:**
```json
{
  "prompt": "Exam portal for 2,500 students with 9am-1pm spike at 600 rps, 90 GB storage, 300 GB data-out, needs OS control"
}
```

**Response (`200 OK`):**
```json
{
  "workload": {
    "name": "Exam & Result Day",
    "users": 2500,
    "hourlyRps": [
      15, 12, 10, 10, 12, 19, 39, 106, 310, 523, 600, 465,
      290, 174, 116, 92, 77, 63, 48, 39, 34, 24, 19, 15
    ],
    "storageGb": 90,
    "dataOutGb": 300,
    "needsOsControl": true,
    "dataMustStayOnCampus": false,
    "iaasSize": "medium",
    "proactiveBuffer": false
  },
  "source": "fallback",
  "notes": "Parsed with deterministic rule-based parser."
}
```

**Error (`400 Bad Request`):**
```json
{
  "error": "Please enter a workload description (3 to 1000 characters)."
}
```

---

#### 7. CloudWise 2.0 Engineering Intelligence Endpoints
- **`POST /api/simulate`**: Runs Blast Lab 24-hour capacity simulation (`RPS = concurrent_users × active% × req_per_min / 60`) reusing the 70% target utilisation & 1-hour scale-up delay engine and comparing 4 provisioning strategies.
- **`POST /api/decision-trace`**: Returns full Decision DNA rule trace (`S1–S3`, `D1–D4`), rejected alternatives, and counterfactual diff (`counterfactualPatch`).
- **`POST /api/security-assessment`**: Evaluates 10 architectural security controls returning `PASS`, `NEEDS ATTENTION`, or `UNKNOWN` (missing evidence never passes).
- **`POST /api/sensitivity-analysis`**: Runs single-variable FinOps sensitivity analysis & unit economics (`costPer1000RequestsInr`, efficiency indicators).
- **`GET /api/scenario/[id]/verdict`**: Retrieves the stored reproducible CloudWise Engineering Verdict for scenario `[id]` with config/engine fingerprint & outdated detection.

---

## 7. Important Links

- **Live Demo URL:** https://cloud-wise-phi.vercel.app/
- **`/health` Endpoint URL:** https://cloud-wise-phi.vercel.app/health
- **GitHub Repository:** https://github.com/Shashwat-Rastogi/cloud_wise
- **Demo Video Link:** https://drive.google.com/file/d/1sDK4zW-kGyYpE-YhsO-QSDN1gvuf31fz/view?usp=sharing

---

## 8. Declaration

I, **Shashwat Rastogi** (Roll No: **2500320101060**), hereby declare that **CloudWise** is my individual work submitted for **Cloud Hackathon 2026 (Problem 2)**. All architecture choices, cost formulas, simulation logic, API design, and documentation have been reviewed, verified, and tested by me.

In the spirit of academic transparency, AI coding assistants were used as engineering productivity aids for boilerplate scaffolding, test-case drafting, and documentation formatting, while all requirements, system parameters, and final deliverables remain my responsibility.
