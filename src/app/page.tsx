import CloudWiseDashboard from "@/components/CloudWiseDashboard";

export default function HomePage() {
  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            CloudWise Workload Advisor
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Model your 24-hour traffic curve, compare 30-day ABES Cloud vs
            On-Premise TCO, simulate 1-hour elasticity SLA breaches, and export
            scenario reports.
          </p>
        </div>
      </div>

      <CloudWiseDashboard />
    </div>
  );
}
