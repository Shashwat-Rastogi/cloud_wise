import { NextRequest, NextResponse } from "next/server";
import { parseWorkloadWithAi } from "@/lib/ai-parser";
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
      { error: "Please enter a workload description (3 to 1000 characters)." },
      { status: 400 }
    );
  }

  const prompt = body.prompt;
  if (
    typeof prompt !== "string" ||
    prompt.trim().length < 3 ||
    prompt.length > 1000
  ) {
    return NextResponse.json(
      { error: "Please enter a workload description (3 to 1000 characters)." },
      { status: 400 }
    );
  }

  const result = await parseWorkloadWithAi(prompt);
  return NextResponse.json(result, { status: 200 });
}
