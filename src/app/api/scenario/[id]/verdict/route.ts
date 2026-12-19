import { NextRequest, NextResponse } from "next/server";
import { DatabaseConfigError, getScenarioVerdictById } from "@/lib/db";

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
    const result = await getScenarioVerdictById(cleanId);
    if (!result) {
      return NextResponse.json(
        { error: "Scenario not found" },
        { status: 404 }
      );
    }
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    if (err instanceof DatabaseConfigError) {
      return NextResponse.json(
        { error: err.message },
        { status: err.statusCode }
      );
    }
    return NextResponse.json(
      { error: "Failed to build scenario verdict" },
      { status: 500 }
    );
  }
}
