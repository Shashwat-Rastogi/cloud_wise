import Link from "next/link";
import { notFound } from "next/navigation";
import CloudWiseDashboard from "@/components/CloudWiseDashboard";
import {
  DatabaseConfigError,
  getScenarioById,
  type SavedScenarioRecord,
} from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function ScenarioPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  let record: SavedScenarioRecord | null = null;
  let configErrorMessage: string | null = null;

  try {
    record = await getScenarioById(id);
  } catch (err) {
    if (err instanceof DatabaseConfigError) {
      configErrorMessage = err.message;
    } else {
      throw err;
    }
  }

  if (configErrorMessage) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-2xl rounded-2xl border border-[#B97A58]/50 bg-[#FBF9F5] p-8 text-[#202332] shadow-xs">
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#B97A58]">
            PERSISTENCE NOTICE
          </p>
          <h1 className="mt-1.5 font-serif text-3xl tracking-tight">
            Database Configuration Required
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[#747783]">
            {configErrorMessage}
          </p>
          <p className="mt-2 text-xs text-[#747783]">
            Set{" "}
            <code className="rounded border border-[#E7E4DE] bg-[#EFECE4] px-1.5 py-0.5 font-mono text-[#202332]">
              DATABASE_URL
            </code>{" "}
            in your environment variables to load persisted scenarios in strict
            database mode.
          </p>
          <div className="mt-5">
            <Link
              href="/"
              className="inline-flex items-center rounded-full bg-[#202332] px-5 py-2.5 text-xs font-semibold text-[#F6F3ED] transition-colors hover:bg-[#2f3449]"
            >
              Back to CloudWise Advisor
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (!record) {
    notFound();
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <CloudWiseDashboard
        key={record.id}
        initialWorkload={record.workload}
        initialEstimate={record.estimate}
        scenarioId={record.id}
        scenarioName={record.name}
        createdAt={record.createdAt}
      />
    </div>
  );
}
