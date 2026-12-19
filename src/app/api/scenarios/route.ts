import { NextRequest, NextResponse } from "next/server";
import { runEstimate } from "@/lib/cloudwise-engine";
import {
  DatabaseConfigError,
  isDatabaseConfigured,
  listScenarios,
  saveScenario,
} from "@/lib/db";
import { isPlainObject, validateWorkloadInput } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const scenarios = await listScenarios();
    return NextResponse.json(
      {
        scenarios,
        storageMode: isDatabaseConfigured() ? "postgres" : "local-fallback",
      },
      { status: 200 }
    );
  } catch (err) {
    if (err instanceof DatabaseConfigError) {
      return NextResponse.json({ error: err.message }, { status: err.statusCode });
    }
    return NextResponse.json(
      { error: "Failed to list scenarios" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!isPlainObject(body)) {
    return NextResponse.json(
      {
        error: "Validation failed",
        details: ["Request body must be a JSON object"],
      },
      { status: 400 }
    );
  }

  let candidate: unknown;
  if ("workload" in body) {
    if (!isPlainObject(body.workload)) {
      return NextResponse.json(
        {
          error: "Validation failed",
          details: ["workload must be a JSON object"],
        },
        { status: 400 }
      );
    }
    if (body.name !== undefined && typeof body.name !== "string") {
      return NextResponse.json(
        {
          error: "Validation failed",
          details: ["name must be a string when provided"],
        },
        { status: 400 }
      );
    }
    candidate = {
      ...body.workload,
      ...(body.name !== undefined ? { name: body.name } : {}),
    };
  } else {
    candidate = body;
  }

  const validation = validateWorkloadInput(candidate);
  if (!validation.ok) {
    return NextResponse.json(
      { error: "Validation failed", details: validation.details },
      { status: 400 }
    );
  }

  const estimate = runEstimate(validation.data);
  const securityEvidence =
    "securityEvidence" in body && isPlainObject(body.securityEvidence)
      ? body.securityEvidence
      : undefined;

  try {
    const saved = await saveScenario(
      estimate.workload.name,
      estimate.workload,
      estimate,
      securityEvidence
    );

    return NextResponse.json(
      {
        id: saved.id,
        url: `/scenario/${saved.id}`,
        name: saved.name,
        workload: saved.workload,
        estimate: saved.estimate,
        createdAt: saved.createdAt,
      },
      { status: 201 }
    );
  } catch (err) {
    if (err instanceof DatabaseConfigError) {
      return NextResponse.json({ error: err.message }, { status: err.statusCode });
    }
    return NextResponse.json(
      { error: "Failed to save scenario" },
      { status: 500 }
    );
  }
}
