"use client";

import React, { useMemo } from "react";
import { AlertTriangle, CheckCircle2, HelpCircle, Shield } from "lucide-react";
import { runEstimate } from "@/lib/cloudwise-engine";
import type { SecurityEvidenceInput } from "@/lib/intelligence-types";
import { evaluateSecuritySentinel } from "@/lib/security-sentinel";
import type { WorkloadInput } from "@/lib/types";

interface SecuritySentinelPanelProps {
  baseWorkload: Required<WorkloadInput>;
  evidence: SecurityEvidenceInput;
  onChangeEvidence: (next: SecurityEvidenceInput) => void;
}

const EVIDENCE_CONTROLS: Array<{
  key: keyof SecurityEvidenceInput;
  label: string;
}> = [
  { key: "iamRbacConfigured", label: "Least-Privilege IAM / DB RBAC" },
  { key: "mfaEnforcedForAdmins", label: "Admin Console MFA Enforced" },
  { key: "secretsInEnvOnly", label: "Secrets in Env Vars Only" },
  { key: "encryptionAtRestEnabled", label: "Volume / DB Encryption at Rest" },
  { key: "tlsInTransitEnabled", label: "TLS / HTTPS in Transit" },
  { key: "apiValidationActive", label: "Strict API Schema Validation" },
  { key: "rateLimitingConfigured", label: "Edge / Route Rate Limiting" },
  { key: "automatedBackupsConfigured", label: "Automated DB Snapshots" },
  { key: "networkIsolationConfigured", label: "IP Allowlist / VPC Boundary" },
];

export function SecuritySentinelPanel({
  baseWorkload,
  evidence,
  onChangeEvidence,
}: SecuritySentinelPanelProps) {
  const estimate = useMemo(() => runEstimate(baseWorkload), [baseWorkload]);
  const assessment = useMemo(
    () => evaluateSecuritySentinel(estimate, evidence),
    [estimate, evidence]
  );

  const cycleEvidence = (
    key: keyof SecurityEvidenceInput,
    val: boolean | null
  ) => {
    onChangeEvidence({ ...evidence, [key]: val });
  };

  return (
    <div className="space-y-6">
      <div className="cw-card rounded-2xl p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E7E4DE] pb-4">
          <div>
            <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#B97A58]">
              MODULE 05 / ARCHITECTURE SECURITY ASSESSMENT
            </span>
            <h2 className="mt-1 flex items-center gap-2 font-serif text-3xl tracking-tight text-[#202332]">
              <Shield className="h-5 w-5 text-[#91A697]" />
              Security Sentinel — 10-Control Architecture Review
            </h2>
            <p className="mt-1 max-w-2xl text-xs text-[#747783]">
              {assessment.disclaimer} Missing evidence stays strictly{" "}
              <strong className="font-mono text-[#202332]">UNKNOWN</strong>,
              never PASS.
            </p>
          </div>

          <div className="flex flex-wrap gap-2 font-mono text-xs font-semibold">
            <span className="rounded-full border border-[#91A697]/60 bg-[#91A697]/20 px-3 py-1 text-[#2F4A36]">
              PASS: {assessment.counts.pass}
            </span>
            <span className="rounded-full border border-[#B97A58]/60 bg-[#B97A58]/16 px-3 py-1 text-[#8E5132]">
              NEEDS ATTENTION: {assessment.counts.needsAttention}
            </span>
            <span className="rounded-full border border-[#A39BC8]/60 bg-[#A39BC8]/18 px-3 py-1 text-[#202332]">
              UNKNOWN: {assessment.counts.unknown}
            </span>
          </div>
        </div>

        {/* Configurable Security Evidence Toggles */}
        <div className="mt-5">
          <p className="mb-2.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#747783]">
            Declare Security Evidence Assumptions
          </p>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {EVIDENCE_CONTROLS.map((ctrl) => {
              const current = evidence[ctrl.key];
              return (
                <div
                  key={ctrl.key}
                  className="flex flex-col justify-between rounded-xl border border-[#E7E4DE] bg-[#F6F3ED] p-3 text-xs"
                >
                  <span className="font-semibold text-[#202332]">
                    {ctrl.label}
                  </span>
                  <div className="mt-2 grid grid-cols-3 gap-1 font-mono text-[10px]">
                    <button
                      type="button"
                      onClick={() => cycleEvidence(ctrl.key, true)}
                      className={`rounded-md py-1 font-semibold transition-colors ${
                        current === true
                          ? "bg-[#91A697] text-[#202332]"
                          : "bg-[#FBF9F5] text-[#747783] hover:text-[#202332]"
                      }`}
                    >
                      Verified
                    </button>
                    <button
                      type="button"
                      onClick={() => cycleEvidence(ctrl.key, null)}
                      className={`rounded-md py-1 font-semibold transition-colors ${
                        current === null
                          ? "bg-[#A39BC8] text-[#202332]"
                          : "bg-[#FBF9F5] text-[#747783] hover:text-[#202332]"
                      }`}
                    >
                      Unknown
                    </button>
                    <button
                      type="button"
                      onClick={() => cycleEvidence(ctrl.key, false)}
                      className={`rounded-md py-1 font-semibold transition-colors ${
                        current === false
                          ? "bg-[#B97A58] text-[#FBF9F5]"
                          : "bg-[#FBF9F5] text-[#747783] hover:text-[#202332]"
                      }`}
                    >
                      Missing
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* 10 Categorised Findings */}
      <div className="grid gap-4 md:grid-cols-2">
        {assessment.findings.map((f) => {
          const badgeStyle =
            f.status === "PASS"
              ? "border-[#91A697]/60 bg-[#91A697]/20 text-[#2F4A36]"
              : f.status === "NEEDS ATTENTION"
                ? "border-[#B97A58]/60 bg-[#B97A58]/15 text-[#8E5132]"
                : "border-[#A39BC8]/60 bg-[#A39BC8]/20 text-[#202332]";
          const Icon =
            f.status === "PASS"
              ? CheckCircle2
              : f.status === "NEEDS ATTENTION"
                ? AlertTriangle
                : HelpCircle;

          return (
            <article key={f.id} className="cw-card rounded-2xl p-5 text-xs">
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#E7E4DE] pb-3">
                <div>
                  <span className="font-mono text-[10px] uppercase tracking-wider text-[#747783]">
                    #{String(f.id).padStart(2, "0")} · {f.category}
                  </span>
                  <h3 className="mt-0.5 text-sm font-bold text-[#202332]">
                    {f.control}
                  </h3>
                </div>
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold ${badgeStyle}`}
                >
                  <Icon className="h-3 w-3" />
                  {f.status}
                </span>
              </div>

              <div className="mt-3 space-y-2 leading-relaxed">
                <p className="text-[#202332]">{f.reason}</p>
                <p className="text-[#747783]">
                  <strong className="text-[#202332]">Impact:</strong>{" "}
                  {f.architecturalImpact}
                </p>
                <p className="text-[#747783]">
                  <strong className="text-[#202332]">Mitigation:</strong>{" "}
                  {f.recommendedMitigation}
                </p>
                <p className="rounded-lg bg-[#F6F3ED] px-2.5 py-1.5 font-mono text-[10.5px] text-[#747783]">
                  Evidence Needed: {f.evidenceNeeded}
                </p>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
