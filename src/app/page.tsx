import CloudWiseDashboard from "@/components/CloudWiseDashboard";
import { IntroExperience } from "@/components/IntroExperience";

export default function HomePage() {
  return (
    <>
      <IntroExperience />
      <div className="mx-auto max-w-7xl space-y-8 px-4 py-10 sm:px-6 lg:px-8">
        <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E7E4DE] pb-6">
          <div>
            <p className="font-mono text-[11px] font-medium uppercase tracking-[0.18em] text-[#B97A58]">
              ABES CLOUD WORKLOAD ENGINE · DETERMINISTIC ADVISORY
            </p>
            <h1 className="mt-1.5 font-serif text-4xl leading-none tracking-tight text-[#202332] sm:text-5xl">
              CloudWise Workload Advisor
            </h1>
            <p className="mt-2.5 max-w-2xl text-sm leading-relaxed text-[#747783]">
              Model your 24-hour traffic curve, compare 30-day ABES Cloud vs
              48-Month On-Premise TCO, inspect simulated capacity-related SLA
              breaches, and export scenario reports.
            </p>
          </div>
          <div className="flex items-center gap-2 rounded-full border border-[#E7E4DE] bg-[#FBF9F5] px-3.5 py-1.5 font-mono text-[11px] text-[#747783]">
            <span className="h-2 w-2 rounded-full bg-[#91A697]" />
            <span>LIVE SIMULATOR · ₹ INR RATE CARD</span>
          </div>
        </header>

        <CloudWiseDashboard />
      </div>
    </>
  );
}
