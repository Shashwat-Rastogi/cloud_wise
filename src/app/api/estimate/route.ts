import { NextRequest, NextResponse } from "next/server";
import { runEstimate } from "@/lib/cloudwise-engine";
import { validateWorkloadInput } from "@/lib/validation";

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const validation = validateWorkloadInput(body);
  if (!validation.ok) {
    return NextResponse.json(
      { error: "Validation failed", details: validation.details },
      { status: 400 }
    );
  }

  const estimate = runEstimate(validation.data);
  return NextResponse.json(estimate, { status: 200 });
}
