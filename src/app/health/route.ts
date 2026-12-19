import { NextResponse } from "next/server";
import { execSync } from "node:child_process";
import { STUDENT_META } from "@/config/cloudwise";

export const dynamic = "force-dynamic";

function resolveCommitSha(): string {
  const fromEnv =
    process.env.VERCEL_GIT_COMMIT_SHA || process.env.NEXT_PUBLIC_COMMIT_SHA;
  if (fromEnv && fromEnv.trim().length > 0) {
    return fromEnv.trim().slice(0, 7);
  }
  try {
    return execSync("git rev-parse --short HEAD", {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return "local";
  }
}

export async function GET() {
  return NextResponse.json({
    roll_no: STUDENT_META.rollNo,
    problem: STUDENT_META.problem,
    commit: resolveCommitSha(),
  });
}
