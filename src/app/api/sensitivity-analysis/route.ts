import { NextRequest, NextResponse } from "next/server";
import { runEstimate } from "@/lib/cloudwise-engine";
import {
  buildFinOpsIntelligence,
  runSensitivityAnalysis,
} from "@/lib/finops-intelligence";
import type { SensitivityVariable } from "@/lib/intelligence-types";
import { isPlainObject, validateWorkloadInput } from "@/lib/validation";

const VALID_VARIABLES: readonly SensitivityVariable[] = [
  "users",
  "traffic-scale",
  "storageGb",
  "dataOutGb",
  "peak-intensity",
  "iaasSize",
];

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

  const variable: SensitivityVariable =
    typeof body.variable === "string" &&
    VALID_VARIABLES.includes(body.variable as SensitivityVariable)
      ? (body.variable as SensitivityVariable)
      : "traffic-scale";

  const estimate = runEstimate(validation.data);
  const finOps = buildFinOpsIntelligence(estimate);
  const sensitivity = runSensitivityAnalysis(validation.data, variable);

  return NextResponse.json({ finOps, sensitivity }, { status: 200 });
}
