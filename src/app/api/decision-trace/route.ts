import { NextRequest, NextResponse } from "next/server";
import { runEstimate } from "@/lib/cloudwise-engine";
import {
  buildDecisionDna,
  runCounterfactualAnalysis,
} from "@/lib/decision-dna";
import type { WorkloadInput } from "@/lib/types";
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

  const estimate = runEstimate(validation.data);
  const trace = buildDecisionDna(estimate);

  let counterfactual = null;
  if ("counterfactualPatch" in body && isPlainObject(body.counterfactualPatch)) {
    counterfactual = runCounterfactualAnalysis(
      validation.data,
      body.counterfactualPatch as Partial<WorkloadInput>
    );
  }

  return NextResponse.json({ trace, counterfactual }, { status: 200 });
}
