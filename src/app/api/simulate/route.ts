import { NextRequest, NextResponse } from "next/server";
import { runBlastLabSimulation } from "@/lib/blast-lab";
import type { BlastLabConfig } from "@/lib/intelligence-types";
import { isPlainObject } from "@/lib/validation";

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

  const configCandidate = isPlainObject(body.config)
    ? (body.config as Partial<BlastLabConfig>)
    : (body as Partial<BlastLabConfig>);

  if (
    configCandidate.concurrentUsers !== undefined &&
    (typeof configCandidate.concurrentUsers !== "number" ||
      !Number.isFinite(configCandidate.concurrentUsers) ||
      configCandidate.concurrentUsers < 100 ||
      configCandidate.concurrentUsers > 800)
  ) {
    return NextResponse.json(
      {
        error: "Validation failed",
        details: ["concurrentUsers must be between 100 and 800."],
      },
      { status: 400 }
    );
  }

  const overrideHourly = Array.isArray(body.hourlyRps)
    ? (body.hourlyRps as number[])
    : undefined;

  if (
    overrideHourly !== undefined &&
    (overrideHourly.length !== 24 ||
      overrideHourly.some(
        (v) => typeof v !== "number" || !Number.isFinite(v) || v < 0
      ))
  ) {
    return NextResponse.json(
      {
        error: "Validation failed",
        details: ["hourlyRps override must contain 24 non-negative numbers."],
      },
      { status: 400 }
    );
  }

  const result = runBlastLabSimulation(configCandidate, overrideHourly);
  return NextResponse.json(result, { status: 200 });
}
