import Link from "next/link";
import { ArrowLeft, Cpu, Layers, ShieldCheck, Sparkles, Clock } from "lucide-react";
import {
  ABES_RATE_CARD,
  STUDENT_META,
  SYSTEM_PARAMS,
} from "@/config/cloudwise";
import { ScaleDelayDiagram } from "@/components/ScaleDelayDiagram";
import { Reveal } from "@/components/MotionPrimitives";
import {
  SCALE_MODEL_ASSUMPTIONS,
  SLA_BREACH_DISCLAIMER,
} from "@/lib/feasibility";

function formatInr(amount: number): string {
  return `₹${new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: 2,
  }).format(amount)}`;
}

const SERVICE_RULES = [
  {
    id: "S1",
    title: "OS-Level Control → IaaS",
    condition: "needsOsControl == true",
    outcome: "Service Model: IaaS",
    rationale:
      "Full virtual machine, custom kernel, and root OS configuration are required.",
  },
  {
    id: "S2",
    title: "Small Turnkey Workload → SaaS",
    condition: "needsOsControl == false AND users <= 100 AND peakRps <= 50",
    outcome: "Service Model: SaaS",
    rationale:
      "Small user base (≤ 100) and light traffic (≤ 50 req/s) fit predictable per-user subscriptions without managing servers.",
  },
  {
    id: "S3",
    title: "Managed Elastic App → PaaS",
    condition: "Otherwise (needsOsControl == false)",
    outcome: "Service Model: PaaS",
    rationale:
      "Variable or larger workloads without OS lock-in benefit from managed runtime auto-scaling.",
  },
] as const;

const DEPLOYMENT_RULES = [
  {
    id: "D1",
    title: "On-Campus + High Peak → Hybrid",
    condition: "dataMustStayOnCampus == true AND peakRps > 280",
    outcome: "Deployment Model: Hybrid",
    rationale:
      "Sensitive data stays on campus while traffic bursts above a single on-premise server's 70% capacity (280 req/s) spill into public cloud.",
  },
  {
    id: "D2",
    title: "On-Campus + Moderate Peak → Private",
    condition: "dataMustStayOnCampus == true AND peakRps <= 280",
    outcome: "Deployment Model: Private",
    rationale:
      "Campus residency is enforced and peak demand fits within one on-premise server at 70% target utilisation.",
  },
  {
    id: "D3",
    title: "Institution Scale → Community",
    condition: "dataMustStayOnCampus == false AND users >= 1,000",
    outcome: "Deployment Model: Community",
    rationale:
      "Large academic/institutional user bases (≥ 1,000 users) without campus lock-in fit shared community cloud infrastructure.",
  },
  {
    id: "D4",
    title: "Unrestricted Elastic Workload → Public",
    condition: "Otherwise",
    outcome: "Deployment Model: Public",
    rationale:
      "No campus residency constraint; public cloud maximizes elasticity and pay-as-you-go savings.",
  },
] as const;

export default function HowWeDecidePage() {
  const targetPct = Math.round(SYSTEM_PARAMS.targetUtilisation * 100);
  const reservedPct = Math.round(ABES_RATE_CARD.reservedIaasDiscount * 100);
  const iaasSizes = [
    ABES_RATE_CARD.iaas.small,
    ABES_RATE_CARD.iaas.medium,
    ABES_RATE_CARD.iaas.large,
  ];
  const onPremAmortizedMonthly =
    ABES_RATE_CARD.onPremise.oneTimeCost /
      ABES_RATE_CARD.onPremise.amortizationMonths +
    ABES_RATE_CARD.onPremise.monthlyPowerAndUpkeep;

  return (
    <div className="mx-auto max-w-6xl space-y-12 px-4 py-10 sm:px-6 lg:px-8">
      {/* Editorial Page Header */}
      <header className="flex flex-col justify-between gap-6 border-b border-[#E7E4DE] pb-8 sm:flex-row sm:items-end">
        <div className="max-w-2xl">
          <p className="font-mono text-[11px] font-medium uppercase tracking-[0.18em] text-[#B97A58]">
            TRANSPARENT DECISION RULEBOOK · CLOUDWISE
          </p>
          <h1 className="mt-2 font-serif text-4xl leading-none tracking-tight text-[#202332] sm:text-5xl">
            How We Decide
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[#747783] sm:text-base">
            Every recommendation, instance count, simulated capacity-related SLA
            breach flag, and rupee estimate in {STUDENT_META.appName} comes directly
            from deterministic rules and{" "}
            <code className="rounded border border-[#E7E4DE] bg-[#FBF9F5] px-1.5 py-0.5 font-mono text-xs font-medium text-[#202332]">
              src/config/cloudwise.ts
            </code>{" "}
            — zero black-box weights.
          </p>
        </div>

        <Link
          href="/"
          className="group inline-flex items-center gap-2 self-start rounded-full border border-[#E7E4DE] bg-[#FBF9F5] px-4 py-2 text-xs font-semibold text-[#202332] transition-all duration-200 hover:border-[#202332] hover:bg-white"
        >
          <ArrowLeft
            className="h-3.5 w-3.5 transition-transform duration-200 group-hover:-translate-x-0.5"
            aria-hidden="true"
          />
          <span>Back to Advisor</span>
        </Link>
      </header>

      {/* Section 01: Asymmetric System Parameters */}
      <Reveal>
        <section aria-labelledby="system-params-heading" className="space-y-6">
          <div className="flex items-baseline justify-between border-b border-[#E7E4DE] pb-3">
            <div>
              <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#747783]">
                01 / INVARIANT CONSTANTS
              </span>
              <h2
                id="system-params-heading"
                className="mt-1 font-serif text-2xl tracking-tight text-[#202332] sm:text-3xl"
              >
                System Parameters &amp; Sizing Mechanics
              </h2>
            </div>
            <span className="hidden font-mono text-[11px] text-[#747783] sm:inline">
              ABES CLOUD SPECIFICATION
            </span>
          </div>

          {/* Deliberately varied 4 parameter cards */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-12">
            {/* 1. Target Utilisation — Midnight Ink anchor card (4 cols) */}
            <div className="flex flex-col justify-between rounded-2xl border border-[#202332] bg-[#202332] p-6 text-[#F6F3ED] transition-transform duration-200 hover:-translate-y-0.5 lg:col-span-4">
              <div>
                <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.16em] text-[#A39BC8]">
                  <span>Target Utilisation</span>
                  <span>HEADROOM 30%</span>
                </div>
                <p className="mt-3 font-serif text-5xl leading-none tracking-tight text-[#F6F3ED] tabular-nums">
                  {targetPct}%
                </p>
              </div>
              <div className="mt-5 space-y-2">
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#F6F3ED]/15">
                  <div
                    className="h-full rounded-full bg-[#A39BC8]"
                    style={{ width: `${targetPct}%` }}
                  />
                </div>
                <p className="text-xs leading-relaxed text-[#F6F3ED]/75">
                  Effective capacity per instance is{" "}
                  <span className="font-mono text-[#F6F3ED]">
                    capacity × 0.70
                  </span>{" "}
                  to reserve 30% CPU burst margin.
                </p>
              </div>
            </div>

            {/* 2. Minimum Instances — Minimalist numeric card (2 cols) */}
            <div className="cw-card flex flex-col justify-between rounded-2xl p-6 lg:col-span-2">
              <div>
                <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#747783]">
                  Min Instances
                </span>
                <p className="mt-3 font-serif text-5xl leading-none text-[#202332] tabular-nums">
                  {SYSTEM_PARAMS.minimumInstances}
                </p>
              </div>
              <div className="mt-4 border-t border-[#E7E4DE] pt-3">
                <div className="mb-1.5 flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#91A697]" />
                  <span className="font-mono text-[10px] text-[#3D5A45]">
                    ALWAYS WARM
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-[#747783]">
                  Floor active at every hour, even at 0 req/s.
                </p>
              </div>
            </div>

            {/* 3. Scale-Up Delay — Antique Copper accent rule card (3 cols) */}
            <div className="cw-card flex flex-col justify-between rounded-2xl border-l-2 border-l-[#B97A58] p-6 lg:col-span-3">
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#B97A58]">
                    Scale-Up Delay
                  </span>
                  <span className="rounded-full bg-[#B97A58]/12 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#B97A58]">
                    +1h LAG
                  </span>
                </div>
                <p className="mt-3 font-serif text-4xl leading-none text-[#202332] tabular-nums">
                  {SYSTEM_PARAMS.scaleUpDelayHours}{" "}
                  <span className="text-2xl text-[#747783]">hour</span>
                </p>
              </div>
              <p className="mt-4 border-t border-[#E7E4DE] pt-3 text-xs leading-relaxed text-[#747783]">
                Newly provisioned instances join routing and serve traffic only
                from the <strong className="text-[#202332]">next hour</strong>.
              </p>
            </div>

            {/* 4. Billing Month — Eucalyptus accent card (3 cols) */}
            <div className="cw-card flex flex-col justify-between rounded-2xl border-t-2 border-t-[#91A697] p-6 lg:col-span-3">
              <div>
                <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#3D5A45]">
                  Billing Month
                </span>
                <p className="mt-3 font-serif text-4xl leading-none text-[#202332] tabular-nums">
                  {SYSTEM_PARAMS.hoursPerMonth}{" "}
                  <span className="text-2xl text-[#747783]">hrs</span>
                </p>
              </div>
              <div className="mt-4 border-t border-[#E7E4DE] pt-3">
                <span className="inline-block rounded bg-[#EFECE4] px-2 py-0.5 font-mono text-[11px] font-medium text-[#202332] tabular-nums">
                  {SYSTEM_PARAMS.hoursPerDay} hrs/day ×{" "}
                  {SYSTEM_PARAMS.daysPerMonth} days
                </span>
                <p className="mt-1.5 text-xs text-[#747783]">
                  Standardized 30-day cycle across all plans.
                </p>
              </div>
            </div>
          </div>

          {/* Instance Sizing Formula + Scale-Up Delay & SLA Breaches */}
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Technical Formula Panel */}
            <div className="cw-formula-panel rounded-2xl border border-[#E7E4DE] bg-[#FBF9F5] p-6 lg:col-span-5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#202332]">
                  <Cpu className="h-4 w-4 text-[#A39BC8]" aria-hidden="true" />
                  Instance Sizing Formula
                </span>
                <span className="font-mono text-[10px] text-[#747783]">
                  EQ. 01
                </span>
              </div>

              <div className="mt-4 rounded-xl border border-[#E7E4DE] bg-[#202332] px-4 py-4 font-mono text-xs leading-relaxed text-[#F6F3ED] sm:text-sm">
                <span className="text-[#A39BC8]">needed</span>(h) = max(
                <span className="text-[#91A697]">
                  {SYSTEM_PARAMS.minimumInstances}
                </span>
                , ceil(rps(h) / (capacity ×{" "}
                <span className="text-[#B97A58]">
                  {SYSTEM_PARAMS.targetUtilisation.toFixed(2)}
                </span>
                )))
              </div>

              {/* Worked Example Panel */}
              <div className="mt-4 rounded-xl border border-[#E7E4DE] bg-[#F6F3ED] p-4">
                <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#747783]">
                  Worked Example
                </p>
                <dl className="mt-2.5 space-y-2 text-xs">
                  <div className="flex items-center justify-between border-b border-[#E7E4DE] pb-1.5">
                    <dt className="text-[#747783]">VM Medium capacity</dt>
                    <dd className="font-mono font-medium text-[#202332]">
                      {ABES_RATE_CARD.iaas.medium.capacityRps} req/s
                    </dd>
                  </div>
                  <div className="flex items-center justify-between border-b border-[#E7E4DE] pb-1.5">
                    <dt className="text-[#747783]">
                      Effective capacity ({targetPct}%)
                    </dt>
                    <dd className="font-mono font-medium text-[#202332]">
                      {Math.round(
                        ABES_RATE_CARD.iaas.medium.capacityRps *
                          SYSTEM_PARAMS.targetUtilisation
                      )}{" "}
                      req/s
                    </dd>
                  </div>
                  <div className="flex items-center justify-between pt-0.5">
                    <dt className="font-semibold text-[#202332]">
                      At 320 req/s
                    </dt>
                    <dd className="rounded bg-[#EFECE4] px-2 py-0.5 font-mono font-semibold text-[#B97A58]">
                      ceil(320 / 140) = 3 instances
                    </dd>
                  </div>
                </dl>
              </div>
            </div>

            {/* Scale-up Delay & SLA Breaches Panel */}
            <div className="cw-formula-panel rounded-2xl border border-[#E7E4DE] bg-[#FBF9F5] p-6 lg:col-span-7">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#202332]">
                  <Clock
                    className="h-4 w-4 text-[#B97A58]"
                    aria-hidden="true"
                  />
                  {SYSTEM_PARAMS.scaleUpDelayHours}-Hour Scale-Up Delay &amp; Simulated Capacity-Related SLA Breaches
                </span>
                <span className="font-mono text-[10px] text-[#747783]">
                  EQ. 02
                </span>
              </div>

              <div className="mt-4 rounded-xl border border-[#E7E4DE] bg-[#202332] px-4 py-4 font-mono text-xs leading-relaxed text-[#F6F3ED] sm:text-sm">
                <span className="text-[#91A697]">active</span>(h) = h === 0 ?{" "}
                needed(0) : min(needed(h),{" "}
                <span className="text-[#B97A58]">needed(h - 1)</span>)
              </div>

              <p className="mt-3 text-xs leading-relaxed text-[#747783]">
                When demand surges from hour{" "}
                <code className="font-mono text-[#202332]">h - 1</code> to hour{" "}
                <code className="font-mono text-[#202332]">h</code>, extra
                instances require 1 hour to boot and join the load balancer. Any
                hour where{" "}
                <code className="font-mono text-[#202332]">
                  active(h) &lt; needed(h)
                </code>{" "}
                is flagged as a{" "}
                <span className="font-semibold text-[#B97A58]">
                  simulated capacity-related SLA breach
                </span>
                . Only scale-up incurs this 1-hour delay; scale-down reduces
                capacity immediately when calculated demand decreases.
              </p>

              {/* Animated 4-hour delay timeline diagram */}
              <ScaleDelayDiagram />

              <div className="mt-3 rounded-lg border border-[#E7E4DE] bg-[#F6F3ED] px-3 py-2.5 text-[11px] leading-relaxed text-[#747783]">
                <p className="mb-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#202332]">
                  Modelling Assumptions (Canonical Assignment Model)
                </p>
                <ul className="grid gap-1 sm:grid-cols-2">
                  {SCALE_MODEL_ASSUMPTIONS.map((item) => (
                    <li key={item.label}>
                      <strong className="text-[#202332]">{item.label}:</strong>{" "}
                      {item.detail}
                    </li>
                  ))}
                </ul>
              </div>

              <p className="mt-2.5 rounded-lg border border-[#E7E4DE] bg-[#F6F3ED] px-3 py-2 text-[11px] leading-relaxed text-[#747783]">
                {SLA_BREACH_DISCLAIMER}
              </p>

              {/* Distinct Proactive +1 Standby Buffer callout */}
              <div className="mt-4 flex items-start gap-3 rounded-xl border border-[#91A697]/60 bg-[#91A697]/12 px-4 py-3">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#91A697] text-[10px] font-bold text-[#FBF9F5]">
                  +1
                </span>
                <div className="text-xs leading-relaxed text-[#202332]">
                  <span className="font-semibold">
                    Optional Proactive +1 Standby Buffer:
                  </span>{" "}
                  <span className="text-[#747783]">
                    Keeps one warm extra instance online every hour to absorb
                    sudden spikes and mitigate scale-up lag at predictable
                    marginal cost.
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>
      </Reveal>

      {/* Section 02: Service Model Rules */}
      <Reveal delayMs={60}>
        <section aria-labelledby="service-rules-heading" className="space-y-4">
          <div className="flex items-center justify-between border-b border-[#E7E4DE] pb-3">
            <div>
              <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#747783]">
                02 / SERVICE TAXONOMY
              </span>
              <h2
                id="service-rules-heading"
                className="mt-1 flex items-center gap-2 font-serif text-2xl tracking-tight text-[#202332] sm:text-3xl"
              >
                <Layers className="h-5 w-5 text-[#A39BC8]" aria-hidden="true" />
                Service Model Decision Rules (S1–S3)
              </h2>
            </div>
          </div>

          <div className="cw-card overflow-hidden rounded-2xl">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-[#E7E4DE] text-left text-sm">
                <thead className="bg-[#EFECE4]/70 font-mono text-[11px] font-medium uppercase tracking-wider text-[#747783]">
                  <tr>
                    <th scope="col" className="px-5 py-3.5">
                      Rule
                    </th>
                    <th scope="col" className="px-5 py-3.5">
                      Condition
                    </th>
                    <th scope="col" className="px-5 py-3.5">
                      Outcome
                    </th>
                    <th scope="col" className="px-5 py-3.5">
                      Explanation
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7E4DE]/70">
                  {SERVICE_RULES.map((rule) => (
                    <tr
                      key={rule.id}
                      className="transition-colors hover:bg-[#F6F3ED]/70"
                    >
                      <td className="whitespace-nowrap px-5 py-4 align-top">
                        <span className="inline-flex items-center rounded border border-[#A39BC8]/50 bg-[#A39BC8]/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-[#202332]">
                          {rule.id}
                        </span>
                        <p className="mt-1.5 font-semibold text-[#202332]">
                          {rule.title}
                        </p>
                      </td>
                      <td className="px-5 py-4 align-top">
                        <code className="inline-block rounded border border-[#E7E4DE] bg-[#F6F3ED] px-2.5 py-1 font-mono text-xs text-[#202332]">
                          {rule.condition}
                        </code>
                      </td>
                      <td className="whitespace-nowrap px-5 py-4 align-top font-mono text-xs font-semibold text-[#3D5A45]">
                        {rule.outcome}
                      </td>
                      <td className="px-5 py-4 align-top text-xs leading-relaxed text-[#747783]">
                        {rule.rationale}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </Reveal>

      {/* Section 03: Deployment Model Rules */}
      <Reveal delayMs={80}>
        <section
          aria-labelledby="deployment-rules-heading"
          className="space-y-4"
        >
          <div className="flex items-center justify-between border-b border-[#E7E4DE] pb-3">
            <div>
              <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#747783]">
                03 / TOPOLOGY PLACEMENT
              </span>
              <h2
                id="deployment-rules-heading"
                className="mt-1 flex items-center gap-2 font-serif text-2xl tracking-tight text-[#202332] sm:text-3xl"
              >
                <ShieldCheck
                  className="h-5 w-5 text-[#91A697]"
                  aria-hidden="true"
                />
                Deployment Model Decision Rules (D1–D4)
              </h2>
            </div>
          </div>

          <div className="cw-card overflow-hidden rounded-2xl">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-[#E7E4DE] text-left text-sm">
                <thead className="bg-[#EFECE4]/70 font-mono text-[11px] font-medium uppercase tracking-wider text-[#747783]">
                  <tr>
                    <th scope="col" className="px-5 py-3.5">
                      Rule
                    </th>
                    <th scope="col" className="px-5 py-3.5">
                      Condition
                    </th>
                    <th scope="col" className="px-5 py-3.5">
                      Outcome
                    </th>
                    <th scope="col" className="px-5 py-3.5">
                      Explanation
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7E4DE]/70">
                  {DEPLOYMENT_RULES.map((rule) => (
                    <tr
                      key={rule.id}
                      className="transition-colors hover:bg-[#F6F3ED]/70"
                    >
                      <td className="whitespace-nowrap px-5 py-4 align-top">
                        <span className="inline-flex items-center rounded border border-[#91A697]/60 bg-[#91A697]/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-[#202332]">
                          {rule.id}
                        </span>
                        <p className="mt-1.5 font-semibold text-[#202332]">
                          {rule.title}
                        </p>
                      </td>
                      <td className="px-5 py-4 align-top">
                        <code className="inline-block rounded border border-[#E7E4DE] bg-[#F6F3ED] px-2.5 py-1 font-mono text-xs text-[#202332]">
                          {rule.condition}
                        </code>
                      </td>
                      <td className="whitespace-nowrap px-5 py-4 align-top font-mono text-xs font-semibold text-[#B97A58]">
                        {rule.outcome}
                      </td>
                      <td className="px-5 py-4 align-top text-xs leading-relaxed text-[#747783]">
                        {rule.rationale}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </Reveal>

      {/* Section 04: Complete ABES Cloud Rate Card */}
      <Reveal delayMs={100}>
        <section aria-labelledby="rate-card-heading" className="space-y-4">
          <div className="flex items-center justify-between border-b border-[#E7E4DE] pb-3">
            <div>
              <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#747783]">
                04 / FICTIONAL RATE CARD
              </span>
              <h2
                id="rate-card-heading"
                className="mt-1 font-serif text-2xl tracking-tight text-[#202332] sm:text-3xl"
              >
                Complete ABES Cloud Rate Card (Simulated INR)
              </h2>
            </div>
          </div>

          <div className="cw-card overflow-hidden rounded-2xl">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-[#E7E4DE] text-left text-sm">
                <thead className="bg-[#EFECE4]/70 font-mono text-[11px] font-medium uppercase tracking-wider text-[#747783]">
                  <tr>
                    <th scope="col" className="px-5 py-3.5">
                      Service / Tier
                    </th>
                    <th scope="col" className="px-5 py-3.5">
                      Specs
                    </th>
                    <th scope="col" className="px-5 py-3.5 text-right">
                      Raw Capacity
                    </th>
                    <th scope="col" className="px-5 py-3.5 text-right">
                      Effective ({targetPct}%)
                    </th>
                    <th scope="col" className="px-5 py-3.5 text-right">
                      Rate
                    </th>
                    <th scope="col" className="px-5 py-3.5">
                      Billing Rule
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7E4DE]/70">
                  {iaasSizes.map((vm) => (
                    <tr
                      key={vm.key}
                      className="transition-colors hover:bg-[#F6F3ED]/70"
                    >
                      <td className="px-5 py-3.5 font-semibold text-[#202332]">
                        {vm.label}
                      </td>
                      <td className="px-5 py-3.5 font-mono text-xs text-[#747783] tabular-nums">
                        {vm.vcpu} vCPU · {vm.ramGb} GB RAM
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono text-xs text-[#202332] tabular-nums">
                        {vm.capacityRps} req/s
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono text-xs font-semibold text-[#5F578A] tabular-nums">
                        {Math.round(
                          vm.capacityRps * SYSTEM_PARAMS.targetUtilisation
                        )}{" "}
                        req/s
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono text-sm font-semibold text-[#202332] tabular-nums">
                        {formatInr(vm.pricePerHour)}/hr
                      </td>
                      <td className="px-5 py-3.5 text-xs text-[#747783]">
                        On-Demand hourly ({SYSTEM_PARAMS.daysPerMonth} days/mo)
                      </td>
                    </tr>
                  ))}

                  <tr className="bg-[#A39BC8]/10 transition-colors hover:bg-[#A39BC8]/16">
                    <td className="px-5 py-3.5 font-semibold text-[#202332]">
                      Reserved IaaS ({reservedPct}% Discount)
                    </td>
                    <td className="px-5 py-3.5 text-xs text-[#747783]">
                      Selected VM tier (Small / Medium / Large)
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono text-xs text-[#202332] tabular-nums">
                      100 / 200 / 400 req/s
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono text-xs font-semibold text-[#5F578A] tabular-nums">
                      70 / 140 / 280 req/s
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono text-xs font-semibold text-[#202332] tabular-nums">
                      {formatInr(
                        ABES_RATE_CARD.iaas.small.pricePerHour *
                          (1 - ABES_RATE_CARD.reservedIaasDiscount)
                      )}{" "}
                      /{" "}
                      {formatInr(
                        ABES_RATE_CARD.iaas.medium.pricePerHour *
                          (1 - ABES_RATE_CARD.reservedIaasDiscount)
                      )}{" "}
                      /{" "}
                      {formatInr(
                        ABES_RATE_CARD.iaas.large.pricePerHour *
                          (1 - ABES_RATE_CARD.reservedIaasDiscount)
                      )}
                      /hr
                    </td>
                    <td className="px-5 py-3.5 text-xs text-[#747783]">
                      {reservedPct}% off On-Demand; billed for all{" "}
                      {SYSTEM_PARAMS.hoursPerMonth} hrs/month at peak instance
                      count
                    </td>
                  </tr>

                  <tr className="transition-colors hover:bg-[#F6F3ED]/70">
                    <td className="px-5 py-3.5 font-semibold text-[#202332]">
                      {ABES_RATE_CARD.paas.label}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-[#747783]">
                      Managed Auto-Scaling Runtime
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono text-xs text-[#202332] tabular-nums">
                      {ABES_RATE_CARD.paas.capacityRps} req/s
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono text-xs font-semibold text-[#5F578A] tabular-nums">
                      {Math.round(
                        ABES_RATE_CARD.paas.capacityRps *
                          SYSTEM_PARAMS.targetUtilisation
                      )}{" "}
                      req/s
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono text-sm font-semibold text-[#202332] tabular-nums">
                      {formatInr(ABES_RATE_CARD.paas.pricePerHour)}/hr
                    </td>
                    <td className="px-5 py-3.5 text-xs text-[#747783]">
                      Elastic hourly instance billing
                    </td>
                  </tr>

                  <tr className="transition-colors hover:bg-[#F6F3ED]/70">
                    <td className="px-5 py-3.5 font-semibold text-[#202332]">
                      {ABES_RATE_CARD.saas.label}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-[#747783]">
                      Turnkey Hosted Application
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono text-xs text-[#747783]">
                      —
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono text-xs text-[#747783]">
                      —
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono text-sm font-semibold text-[#202332] tabular-nums">
                      {formatInr(ABES_RATE_CARD.saas.pricePerUserPerMonth)}
                      /user/mo
                    </td>
                    <td className="px-5 py-3.5 text-xs text-[#747783]">
                      Flat per-user monthly subscription + storage &amp; transfer
                    </td>
                  </tr>

                  <tr className="transition-colors hover:bg-[#F6F3ED]/70">
                    <td className="px-5 py-3.5 font-semibold text-[#202332]">
                      {ABES_RATE_CARD.onPremise.label}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-[#747783]">
                      Campus Hardware CapEx + Upkeep
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono text-xs text-[#202332] tabular-nums">
                      {ABES_RATE_CARD.onPremise.capacityRps} req/s
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono text-xs font-semibold text-[#5F578A] tabular-nums">
                      {Math.round(
                        ABES_RATE_CARD.onPremise.capacityRps *
                          SYSTEM_PARAMS.targetUtilisation
                      )}{" "}
                      req/s
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono text-sm font-semibold text-[#202332] tabular-nums">
                      {formatInr(onPremAmortizedMonthly)}/mo
                    </td>
                    <td className="px-5 py-3.5 text-xs text-[#747783]">
                      {formatInr(ABES_RATE_CARD.onPremise.oneTimeCost)} ÷{" "}
                      {ABES_RATE_CARD.onPremise.amortizationMonths} mo +{" "}
                      {formatInr(
                        ABES_RATE_CARD.onPremise.monthlyPowerAndUpkeep
                      )}
                      /mo upkeep per server (₹0 cloud storage/egress)
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="grid gap-4 border-t border-[#E7E4DE] bg-[#F6F3ED]/80 px-5 py-4 sm:grid-cols-2">
              <div className="flex items-center justify-between rounded-xl border border-[#E7E4DE] bg-[#FBF9F5] px-4 py-3">
                <div>
                  <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#747783]">
                    Cloud Storage
                  </p>
                  <p className="mt-0.5 text-xs text-[#747783]">
                    Applied to all cloud options (IaaS / PaaS / SaaS)
                  </p>
                </div>
                <span className="font-mono text-sm font-semibold text-[#202332] tabular-nums">
                  {formatInr(ABES_RATE_CARD.storagePerGbMonth)}/GB-mo
                </span>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-[#E7E4DE] bg-[#FBF9F5] px-4 py-3">
                <div>
                  <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#747783]">
                    Data Transfer (Egress)
                  </p>
                  <p className="mt-0.5 text-xs text-[#747783]">
                    Applied to outbound data on all cloud options
                  </p>
                </div>
                <span className="font-mono text-sm font-semibold text-[#202332] tabular-nums">
                  {formatInr(ABES_RATE_CARD.dataTransferPerGb)}/GB
                </span>
              </div>
            </div>
          </div>
        </section>
      </Reveal>

      {/* Section 05: Mixed Plan & Break-Even Methodology */}
      <Reveal delayMs={120}>
        <section className="grid gap-5 md:grid-cols-2">
          <div className="cw-card rounded-2xl p-6">
            <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#B97A58]">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              Mixed Reserved + On-Demand Optimizer
            </div>
            <p className="mt-3 text-xs leading-relaxed text-[#747783]">
              For the selected IaaS VM size, CloudWise sweeps{" "}
              <code className="rounded bg-[#EFECE4] px-1.5 py-0.5 font-mono text-[#202332]">
                reservedBase
              </code>{" "}
              from <code className="font-mono text-[#202332]">0</code> up to{" "}
              <code className="font-mono text-[#202332]">peakInstances</code>.
              Base instances run 720 hrs/month at the {reservedPct}%
              discounted reserved rate, while any hourly demand above{" "}
              <code className="font-mono text-[#202332]">reservedBase</code>{" "}
              bursts onto on-demand instances. The split with the lowest total
              monthly cost is selected.
            </p>
          </div>

          <div className="cw-card rounded-2xl p-6">
            <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#3D5A45]">
              <Clock className="h-4 w-4 text-[#91A697]" aria-hidden="true" />
              48-Month Break-Even Horizon
            </div>
            <p className="mt-3 text-xs leading-relaxed text-[#747783]">
              CloudWise compares cumulative spend over months{" "}
              <code className="font-mono text-[#202332]">1..48</code> between
              the cheapest cloud option (monthly recurring fee × month) and
              On-Premise hardware (upfront{" "}
              <span className="font-mono font-semibold text-[#202332] tabular-nums">
                {formatInr(ABES_RATE_CARD.onPremise.oneTimeCost)}
              </span>{" "}
              per server +{" "}
              <span className="font-mono font-semibold text-[#202332] tabular-nums">
                {formatInr(ABES_RATE_CARD.onPremise.monthlyPowerAndUpkeep)}
              </span>
              /mo upkeep). The first month where On-Premise cumulative cost
              drops at or below Cloud is reported as the break-even month.
            </p>
          </div>
        </section>
      </Reveal>
    </div>
  );
}
