import { NextRequest, NextResponse } from "next/server";
import { runEstimate } from "@/lib/cloudwise-engine";
import type { SecurityEvidenceInput } from "@/lib/intelligence-types";
import { evaluateSecuritySentinel } from "@/lib/security-sentinel";
import { isPlainObject, validateWorkloadInput } from "@/lib/validation";

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!isPlainObject(body)) {
    return NextResponse.json(
      { error: "Request body must be a JSON object." },
      { status: 400 }
    );
  }

  const rawWorkload = "workload" in body ? body.workload : body;
  const validation = validateWorkloadInput(rawWorkload);
  if (!validation.ok) {
    return NextResponse.json(
      { error: "Validation failed", details: validation.details },
      { status: 400 }
    );
  }

  const evidence = isPlainObject(body.evidence)
    ? (body.evidence as Partial<SecurityEvidenceInput>)
    : undefined;

  const estimate = runEstimate(validation.data);
  const assessment = evaluateSecuritySentinel(estimate, evidence);
  return NextResponse.json(assessment, { status: 200 });
}
