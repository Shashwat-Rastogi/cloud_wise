import type {
  SecurityAssessmentResult,
  SecurityControlFinding,
  SecurityEvidenceInput,
  SecurityStatus,
} from "@/lib/intelligence-types";
import type { EstimateResponse } from "@/lib/types";

export const DEFAULT_SECURITY_EVIDENCE: SecurityEvidenceInput = {
  iamRbacConfigured: null,
  mfaEnforcedForAdmins: null,
  secretsInEnvOnly: true, // verifiable from repo (.env.example, zero hardcoded secrets)
  encryptionAtRestEnabled: null,
  tlsInTransitEnabled: true, // HTTPS on Vercel + Neon HTTPS driver
  apiValidationActive: true, // verifiable via src/lib/validation.ts
  rateLimitingConfigured: false, // currently not enforced on API routes
  automatedBackupsConfigured: null,
  networkIsolationConfigured: null,
};

export function normalizeSecurityEvidence(
  raw?: Partial<SecurityEvidenceInput>
): SecurityEvidenceInput {
  const norm = (val: unknown, fallback: boolean | null): boolean | null => {
    if (val === true || val === false) return val;
    if (val === null) return null;
    return fallback;
  };
  return {
    iamRbacConfigured: norm(
      raw?.iamRbacConfigured,
      DEFAULT_SECURITY_EVIDENCE.iamRbacConfigured
    ),
    mfaEnforcedForAdmins: norm(
      raw?.mfaEnforcedForAdmins,
      DEFAULT_SECURITY_EVIDENCE.mfaEnforcedForAdmins
    ),
    secretsInEnvOnly: norm(
      raw?.secretsInEnvOnly,
      DEFAULT_SECURITY_EVIDENCE.secretsInEnvOnly
    ),
    encryptionAtRestEnabled: norm(
      raw?.encryptionAtRestEnabled,
      DEFAULT_SECURITY_EVIDENCE.encryptionAtRestEnabled
    ),
    tlsInTransitEnabled: norm(
      raw?.tlsInTransitEnabled,
      DEFAULT_SECURITY_EVIDENCE.tlsInTransitEnabled
    ),
    apiValidationActive: norm(
      raw?.apiValidationActive,
      DEFAULT_SECURITY_EVIDENCE.apiValidationActive
    ),
    rateLimitingConfigured: norm(
      raw?.rateLimitingConfigured,
      DEFAULT_SECURITY_EVIDENCE.rateLimitingConfigured
    ),
    automatedBackupsConfigured: norm(
      raw?.automatedBackupsConfigured,
      DEFAULT_SECURITY_EVIDENCE.automatedBackupsConfigured
    ),
    networkIsolationConfigured: norm(
      raw?.networkIsolationConfigured,
      DEFAULT_SECURITY_EVIDENCE.networkIsolationConfigured
    ),
  };
}

function statusFromEvidence(val: boolean | null): SecurityStatus {
  if (val === true) return "PASS";
  if (val === false) return "NEEDS ATTENTION";
  return "UNKNOWN";
}

export function evaluateSecuritySentinel(
  estimate: EstimateResponse,
  rawEvidence?: Partial<SecurityEvidenceInput>
): SecurityAssessmentResult {
  const ev = normalizeSecurityEvidence(rawEvidence);
  const { workload, recommendation } = estimate;
  const isHybrid = recommendation.deploymentModel === "Hybrid";
  const isPublic = recommendation.deploymentModel === "Public";

  // Control 1: Data Residency
  const residencyStatus: SecurityStatus = workload.dataMustStayOnCampus
    ? recommendation.deploymentModel === "Private" ||
      recommendation.deploymentModel === "Hybrid"
      ? "PASS"
      : "NEEDS ATTENTION"
    : "PASS";

  // Control 3: Privileged Access (if OS control is needed on IaaS without MFA, flag NEEDS ATTENTION)
  const privAccessStatus: SecurityStatus =
    workload.needsOsControl && ev.mfaEnforcedForAdmins !== true
      ? "NEEDS ATTENTION"
      : statusFromEvidence(ev.mfaEnforcedForAdmins);

  // Control 10: Network isolation — Hybrid & Private have tighter boundary needs
  const networkStatus: SecurityStatus =
    ev.networkIsolationConfigured === null
      ? "UNKNOWN"
      : ev.networkIsolationConfigured
        ? "PASS"
        : "NEEDS ATTENTION";

  const findings: SecurityControlFinding[] = [
    {
      id: 1,
      control: "Data Residency Alignment",
      category: "Governance",
      status: residencyStatus,
      reason: workload.dataMustStayOnCampus
        ? `Campus residency constraint active; ${recommendation.deploymentModel} topology restricts primary student/institutional data on campus.`
        : "No campus residency mandate configured; Public/Community placement aligns with policy.",
      architecturalImpact:
        isHybrid
          ? "Burst stateless compute executes in public cloud while authoritative records remain on campus."
          : "Deployment boundary aligns with configured data-locality constraints.",
      recommendedMitigation:
        isHybrid
          ? "Audit API payloads crossing the campus-to-cloud tunnel to ensure PII is excluded from public burst tiers."
          : "Document regional DB location in environment records.",
      evidenceNeeded:
        "Architecture diagram showing data store boundary + provider region setting.",
    },
    {
      id: 2,
      control: "Identity & Access Management (RBAC)",
      category: "Access Control",
      status: statusFromEvidence(ev.iamRbacConfigured),
      reason:
        ev.iamRbacConfigured === true
          ? "Role-based access control is declared as configured for cloud & database roles."
          : ev.iamRbacConfigured === false
            ? "No RBAC / least-privilege role separation configured between developers and runtime."
            : "Insufficient evidence provided to confirm least-privilege IAM/DB roles.",
      architecturalImpact:
        "Over-privileged database or cloud tokens amplify blast radius if an app credential leaks.",
      recommendedMitigation:
        "Create separate least-privilege Postgres roles for read-only reporting vs scenario writes.",
      evidenceNeeded:
        "IAM policy JSON or PostgreSQL role privilege matrix (`SELECT`/`INSERT` grants).",
    },
    {
      id: 3,
      control: "Privileged Access & Admin MFA",
      category: "Identity",
      status: privAccessStatus,
      reason:
        workload.needsOsControl && ev.mfaEnforcedForAdmins !== true
          ? "Workload selects IaaS with OS-level/root control without confirmed admin MFA — elevated host compromise exposure."
          : ev.mfaEnforcedForAdmins === true
            ? "MFA confirmed on cloud platform, GitHub, and database admin consoles."
            : ev.mfaEnforcedForAdmins === false
              ? "Admin accounts lack enforced Multi-Factor Authentication."
              : "Admin MFA enforcement has not been verified in assessment evidence.",
      architecturalImpact:
        "Compromised root/platform credentials allow full infrastructure deletion or billing abuse.",
      recommendedMitigation:
        "Enforce hardware/TOTP MFA on Vercel, Neon, and GitHub and disable password SSH on IaaS hosts.",
      evidenceNeeded:
        "Organization/account MFA enforcement screenshot or SSO audit log.",
    },
    {
      id: 4,
      control: "Secrets Management",
      category: "Configuration",
      status: statusFromEvidence(ev.secretsInEnvOnly),
      reason:
        ev.secretsInEnvOnly === true
          ? "Secrets (DATABASE_URL, optional HUGGINGFACE_API_KEY) are kept in .env.local & platform env vars, excluded via .gitignore."
          : ev.secretsInEnvOnly === false
            ? "Secrets risk exposure in client bundles or version control."
            : "Secrets storage location has not been audited yet.",
      architecturalImpact:
        "Leaked connection strings grant direct remote write access to Neon PostgreSQL.",
      recommendedMitigation:
        "Rotate leaked credentials immediately and audit git history for accidental secret commits.",
      evidenceNeeded:
        "`.gitignore` + `.env.example` audit + clean `git log` secret scan.",
    },
    {
      id: 5,
      control: "Encryption at Rest",
      category: "Data Protection",
      status: statusFromEvidence(ev.encryptionAtRestEnabled),
      reason:
        ev.encryptionAtRestEnabled === true
          ? "Managed provider disk/volume encryption at rest is confirmed."
          : ev.encryptionAtRestEnabled === false
            ? "Database/volume encryption at rest is explicitly disabled."
            : "No provider storage encryption verification recorded; status remains UNKNOWN.",
      architecturalImpact:
        "Unencrypted storage volumes risk offline snapshot exposure.",
      recommendedMitigation:
        "Verify AES-256 volume encryption on cloud DB and enable LUKS on any private/campus storage.",
      evidenceNeeded:
        "Managed database storage encryption specification or campus disk policy.",
    },
    {
      id: 6,
      control: "Encryption in Transit (TLS)",
      category: "Network",
      status: statusFromEvidence(ev.tlsInTransitEnabled),
      reason:
        ev.tlsInTransitEnabled === true
          ? "HTTPS/TLS terminates at Vercel edge and connects to Neon Postgres over TLS (`sslmode=require`)."
          : ev.tlsInTransitEnabled === false
            ? "Plaintext HTTP/TCP database or API links detected."
            : "Transport encryption configuration not verified.",
      architecturalImpact:
        "Plaintext connections expose scenario payloads and connection tokens to interception.",
      recommendedMitigation:
        "Enforce HTTPS-only redirects and `sslmode=require` on all Postgres connection strings.",
      evidenceNeeded:
        "TLS certificate check and connection string `sslmode=require` flag.",
    },
    {
      id: 7,
      control: "API Input Validation",
      category: "Application",
      status: statusFromEvidence(ev.apiValidationActive),
      reason:
        ev.apiValidationActive === true
          ? "Server-side schema validation (`validateWorkloadInput`) enforces finite bounds on all API routes."
          : ev.apiValidationActive === false
            ? "API endpoints accept unvalidated request payloads."
            : "Input validation coverage is unverified.",
      architecturalImpact:
        "Malformed arrays or unbounded values can trigger server crashes or corrupted JSONB rows.",
      recommendedMitigation:
        "Validate lengths, types, finite numeric bounds, and reject oversized payloads with HTTP 400.",
      evidenceNeeded:
        "Unit tests verifying HTTP 400 rejection on invalid inputs.",
    },
    {
      id: 8,
      control: "API Rate Limiting & Abuse Protection",
      category: "Availability",
      status: statusFromEvidence(ev.rateLimitingConfigured),
      reason:
        ev.rateLimitingConfigured === true
          ? "Per-IP / per-route throttling protects `/api/scenarios` and `/api/ai-parse`."
          : ev.rateLimitingConfigured === false
            ? "Application routes currently lack rate limiting; concurrent bursts or scripted POSTs can exhaust Neon/HF quotas."
            : "Rate-limiting middleware presence is unverified.",
      architecturalImpact:
        "Unthrottled `POST /api/scenarios` or `POST /api/ai-parse` can spike database row growth or trigger 429 from Hugging Face.",
      recommendedMitigation:
        "Add edge rate limiting (e.g., token bucket per IP) before opening public high-traffic endpoints.",
      evidenceNeeded:
        "Edge/middleware throttling rule returning HTTP 429 above threshold.",
    },
    {
      id: 9,
      control: "Backup & Point-in-Time Recovery",
      category: "Resilience",
      status: statusFromEvidence(ev.automatedBackupsConfigured),
      reason:
        ev.automatedBackupsConfigured === true
          ? "Automated database backups / branch snapshots are confirmed."
          : ev.automatedBackupsConfigured === false
            ? "No automated backup schedule or restore drill configured."
            : "Backup retention schedule has not been verified (UNKNOWN).",
      architecturalImpact:
        "Accidental table drop or destructive update causes permanent loss of saved scenarios.",
      recommendedMitigation:
        "Verify Neon Point-in-Time Restore window and test restoring a branch before production changes.",
      evidenceNeeded:
        "Neon branch/snapshot schedule screenshot or export backup log.",
    },
    {
      id: 10,
      control: "Network Access & Boundary Isolation",
      category: "Network",
      status: networkStatus,
      reason:
        networkStatus === "PASS"
          ? `Boundary controls confirmed for ${recommendation.deploymentModel} topology.`
          : networkStatus === "NEEDS ATTENTION"
            ? `${isHybrid ? "Hybrid campus-to-cloud link" : isPublic ? "Public endpoints" : "Private segment"} lacks explicit firewall/allowlist restrictions.`
            : `Network ACLs / IP allowlists for ${recommendation.deploymentModel} topology are unverified (UNKNOWN).`,
      architecturalImpact:
        isHybrid
          ? "Hybrid deployments introduce dual attack surfaces across campus LAN and public cloud ingress."
          : "Wide-open database network rules increase exposure if credentials leak.",
      recommendedMitigation:
        "Restrict DB ingress via IP allowlists or private networking and segment campus vs public tiers.",
      evidenceNeeded:
        "Firewall / IP allowlist configuration and VPC/VLAN segmentation diagram.",
    },
  ];

  const counts = {
    pass: findings.filter((f) => f.status === "PASS").length,
    needsAttention: findings.filter((f) => f.status === "NEEDS ATTENTION")
      .length,
    unknown: findings.filter((f) => f.status === "UNKNOWN").length,
  };

  return {
    architectureLabel: `${recommendation.serviceModel} on ${recommendation.deploymentModel} Cloud`,
    findings,
    counts,
    summary: `Assessed 10 architectural design controls for ${recommendation.serviceModel}/${recommendation.deploymentModel}: ${counts.pass} PASS, ${counts.needsAttention} NEEDS ATTENTION, ${counts.unknown} UNKNOWN (awaiting explicit evidence).`,
    disclaimer:
      "Architectural security review based on declared design assumptions — not a live vulnerability scan, penetration test, or compliance certification.",
  };
}
