import { NextRequest, NextResponse } from "next/server";
import { DatabaseConfigError, getScenarioById } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const cleanId = typeof id === "string" ? id.trim() : "";

  if (!cleanId) {
    return NextResponse.json({ error: "Scenario not found" }, { status: 404 });
  }

  try {
    const scenario = await getScenarioById(cleanId);
    if (!scenario) {
      return NextResponse.json(
        { error: "Scenario not found" },
        { status: 404 }
      );
    }
    return NextResponse.json({ scenario }, { status: 200 });
  } catch (err) {
    if (err instanceof DatabaseConfigError) {
      return NextResponse.json({ error: err.message }, { status: err.statusCode });
    }
    return NextResponse.json(
      { error: "Failed to fetch scenario" },
      { status: 500 }
    );
  }
}
