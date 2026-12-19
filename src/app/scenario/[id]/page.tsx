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
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-2xl rounded-2xl border border-amber-300 bg-amber-50 p-6 text-amber-950 shadow-sm">
          <h1 className="text-lg font-bold">Database Configuration Required</h1>
          <p className="mt-2 text-sm text-amber-900">{configErrorMessage}</p>
          <p className="mt-2 text-xs text-amber-800">
            Set <code className="rounded bg-amber-100 px-1 py-0.5">DATABASE_URL</code>{" "}
            in your environment variables to load persisted scenarios in strict
            database mode.
          </p>
          <div className="mt-4">
            <Link
              href="/"
              className="inline-flex items-center rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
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
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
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
