import Link from "next/link";
import {
  ArrowLeft,
  Calculator,
  Clock,
  Cpu,
  Database,
  Layers,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import {
  ABES_RATE_CARD,
  STUDENT_META,
  SYSTEM_PARAMS,
} from "@/config/cloudwise";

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
    <div className="mx-auto max-w-6xl space-y-10 px-4 py-8 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
            Transparent Decision Rulebook · {STUDENT_META.appName}
          </p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-900">
            How We Decide
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-slate-600">
            Every recommendation, instance count, SLA breach flag, and rupee
            estimate in {STUDENT_META.appName} comes directly from deterministic
            rules and{" "}
            <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs font-semibold text-slate-800">
              src/config/cloudwise.ts
            </code>
            — zero black-box weights.
          </p>
        </div>
        <Link
          href="/"
          className="inline-flex items-center gap-2 self-start rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow-xs transition-colors hover:bg-slate-50"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Advisor
        </Link>
      </div>

      {/* System Parameters & Instance Formula */}
      <section aria-labelledby="system-params-heading" className="space-y-4">
        <div className="flex items-center gap-2">
          <Calculator className="h-5 w-5 text-indigo-600" aria-hidden="true" />
          <h2
            id="system-params-heading"
            className="text-xl font-bold text-slate-900"
          >
            System Parameters &amp; Instance Sizing Formula
          </h2>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Target Utilisation
            </p>
            <p className="mt-1 text-2xl font-bold text-indigo-600 tabular-nums">
              {targetPct}%
            </p>
            <p className="mt-1 text-xs text-slate-600">
              Effective capacity per instance is{" "}
              <span className="font-semibold">capacity × 0.70</span> to keep
              30% CPU headroom.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Minimum Instances
            </p>
            <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
              {SYSTEM_PARAMS.minimumInstances}
            </p>
            <p className="mt-1 text-xs text-slate-600">
              At least {SYSTEM_PARAMS.minimumInstances} active instance runs
              every hour, even when traffic is 0 req/s.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Scale-Up Delay
            </p>
            <p className="mt-1 text-2xl font-bold text-amber-600 tabular-nums">
              {SYSTEM_PARAMS.scaleUpDelayHours} hour
            </p>
            <p className="mt-1 text-xs text-slate-600">
              Newly provisioned instances serve traffic only from the{" "}
              <span className="font-semibold">next hour</span>.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Billing Month
            </p>
            <p className="mt-1 text-2xl font-bold text-emerald-600 tabular-nums">
              {SYSTEM_PARAMS.hoursPerMonth} hrs
            </p>
            <p className="mt-1 text-xs text-slate-600 tabular-nums">
              {SYSTEM_PARAMS.hoursPerDay} hrs/day × {SYSTEM_PARAMS.daysPerMonth}{" "}
              days/month.
            </p>
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-5">
            <div className="flex items-center gap-2 text-sm font-bold text-indigo-950">
              <Cpu className="h-4 w-4 text-indigo-600" aria-hidden="true" />
              Instance Sizing Formula
            </div>
            <div className="mt-3 rounded-lg border border-indigo-200 bg-white px-4 py-3 font-mono text-sm font-semibold text-indigo-900">
              needed(h) = max({SYSTEM_PARAMS.minimumInstances}, ceil(rps(h) /
              (capacity × {SYSTEM_PARAMS.targetUtilisation.toFixed(2)})))
            </div>
            <p className="mt-3 text-xs leading-relaxed text-slate-700">
              <strong>Example:</strong> On a{" "}
              <span className="font-semibold">VM Medium</span> (capacity{" "}
              {ABES_RATE_CARD.iaas.medium.capacityRps} req/s), effective
              capacity at {targetPct}% utilisation is{" "}
              <span className="font-semibold tabular-nums">
                {Math.round(
                  ABES_RATE_CARD.iaas.medium.capacityRps *
                    SYSTEM_PARAMS.targetUtilisation
                )}{" "}
                req/s
              </span>
              . At 320 req/s,{" "}
              <code className="rounded bg-white px-1 py-0.5 font-mono">
                ceil(320 / 140) = 3 instances
              </code>
              .
            </p>
          </div>

          <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-5">
            <div className="flex items-center gap-2 text-sm font-bold text-amber-950">
              <Clock className="h-4 w-4 text-amber-600" aria-hidden="true" />
              {SYSTEM_PARAMS.scaleUpDelayHours}-Hour Scale-Up Delay &amp; SLA
              Breaches
            </div>
            <div className="mt-3 rounded-lg border border-amber-200 bg-white px-4 py-3 font-mono text-xs font-semibold text-amber-950 sm:text-sm">
              active(h) = h === 0 ? needed(0) : min(needed(h), needed(h - 1))
            </div>
            <p className="mt-3 text-xs leading-relaxed text-slate-700">
              When traffic jumps sharply from hour{" "}
              <code className="font-mono">h - 1</code> to hour{" "}
              <code className="font-mono">h</code>, extra instances take 1 hour
              to boot and join the load balancer. If{" "}
              <code className="font-mono">active(h) &lt; needed(h)</code>,
              hour <code className="font-mono">h</code> is flagged as an{" "}
              <span className="font-semibold text-rose-700">SLA breach</span>.
              Enabling the optional{" "}
              <span className="font-semibold">Proactive +1 Standby Buffer</span>{" "}
              keeps <code className="font-mono">+1</code> warm instance online
              every hour to absorb sudden spikes.
            </p>
          </div>
        </div>
      </section>

      {/* Service Model Rules (S1-S3) */}
      <section aria-labelledby="service-rules-heading" className="space-y-4">
        <div className="flex items-center gap-2">
          <Layers className="h-5 w-5 text-indigo-600" aria-hidden="true" />
          <h2
            id="service-rules-heading"
            className="text-xl font-bold text-slate-900"
          >
            Service Model Decision Rules (S1–S3)
          </h2>
        </div>

        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
              <tr>
                <th scope="col" className="px-4 py-3">
                  Rule
                </th>
                <th scope="col" className="px-4 py-3">
                  Condition
                </th>
                <th scope="col" className="px-4 py-3">
                  Outcome
                </th>
                <th scope="col" className="px-4 py-3">
                  Explanation
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {SERVICE_RULES.map((rule) => (
                <tr key={rule.id} className="hover:bg-slate-50/70">
                  <td className="whitespace-nowrap px-4 py-3.5 align-top">
                    <span className="inline-flex items-center rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-bold text-indigo-700">
                      {rule.id}
                    </span>
                    <p className="mt-1 font-semibold text-slate-900">
                      {rule.title}
                    </p>
                  </td>
                  <td className="px-4 py-3.5 align-top">
                    <code className="rounded bg-slate-100 px-2 py-1 text-xs font-medium text-slate-800">
                      {rule.condition}
                    </code>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3.5 align-top font-semibold text-emerald-700">
                    {rule.outcome}
                  </td>
                  <td className="px-4 py-3.5 align-top text-xs leading-relaxed text-slate-600">
                    {rule.rationale}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Deployment Model Rules (D1-D4) */}
      <section aria-labelledby="deployment-rules-heading" className="space-y-4">
        <div className="flex items-center gap-2">
          <ShieldCheck
            className="h-5 w-5 text-emerald-600"
            aria-hidden="true"
          />
          <h2
            id="deployment-rules-heading"
            className="text-xl font-bold text-slate-900"
          >
            Deployment Model Decision Rules (D1–D4)
          </h2>
        </div>

        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
              <tr>
                <th scope="col" className="px-4 py-3">
                  Rule
                </th>
                <th scope="col" className="px-4 py-3">
                  Condition
                </th>
                <th scope="col" className="px-4 py-3">
                  Outcome
                </th>
                <th scope="col" className="px-4 py-3">
                  Explanation
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {DEPLOYMENT_RULES.map((rule) => (
                <tr key={rule.id} className="hover:bg-slate-50/70">
                  <td className="whitespace-nowrap px-4 py-3.5 align-top">
                    <span className="inline-flex items-center rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-700">
                      {rule.id}
                    </span>
                    <p className="mt-1 font-semibold text-slate-900">
                      {rule.title}
                    </p>
                  </td>
                  <td className="px-4 py-3.5 align-top">
                    <code className="rounded bg-slate-100 px-2 py-1 text-xs font-medium text-slate-800">
                      {rule.condition}
                    </code>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3.5 align-top font-semibold text-indigo-700">
                    {rule.outcome}
                  </td>
                  <td className="px-4 py-3.5 align-top text-xs leading-relaxed text-slate-600">
                    {rule.rationale}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Complete ABES Cloud Rate Card */}
      <section aria-labelledby="rate-card-heading" className="space-y-4">
        <div className="flex items-center gap-2">
          <Database className="h-5 w-5 text-indigo-600" aria-hidden="true" />
          <h2
            id="rate-card-heading"
            className="text-xl font-bold text-slate-900"
          >
            Complete ABES Cloud Rate Card (Simulated INR)
          </h2>
        </div>

        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
                <tr>
                  <th scope="col" className="px-4 py-3">
                    Service / Tier
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Specs
                  </th>
                  <th scope="col" className="px-4 py-3 text-right">
                    Raw Capacity
                  </th>
                  <th scope="col" className="px-4 py-3 text-right">
                    Effective ({targetPct}%)
                  </th>
                  <th scope="col" className="px-4 py-3 text-right">
                    Rate
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Billing Rule
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {iaasSizes.map((vm) => (
                  <tr key={vm.key} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-semibold text-slate-900">
                      {vm.label}
                    </td>
                    <td className="px-4 py-3 text-slate-600 tabular-nums">
                      {vm.vcpu} vCPU · {vm.ramGb} GB RAM
                    </td>
                    <td className="px-4 py-3 text-right text-slate-700 tabular-nums">
                      {vm.capacityRps} req/s
                    </td>
                    <td className="px-4 py-3 text-right font-medium text-indigo-700 tabular-nums">
                      {Math.round(
                        vm.capacityRps * SYSTEM_PARAMS.targetUtilisation
                      )}{" "}
                      req/s
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-slate-900 tabular-nums">
                      {formatInr(vm.pricePerHour)}/hr
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      On-Demand hourly ({SYSTEM_PARAMS.daysPerMonth} days/mo)
                    </td>
                  </tr>
                ))}

                <tr className="bg-indigo-50/30 hover:bg-indigo-50/50">
                  <td className="px-4 py-3 font-semibold text-slate-900">
                    Reserved IaaS ({reservedPct}% Discount)
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    Selected VM tier (Small / Medium / Large)
                  </td>
                  <td className="px-4 py-3 text-right text-slate-700 tabular-nums">
                    100 / 200 / 400 req/s
                  </td>
                  <td className="px-4 py-3 text-right font-medium text-indigo-700 tabular-nums">
                    70 / 140 / 280 req/s
                  </td>
                  <td className="px-4 py-3 text-right font-semibold text-slate-900 tabular-nums">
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
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {reservedPct}% off On-Demand; billed for all{" "}
                    {SYSTEM_PARAMS.hoursPerMonth} hrs/month at peak instance
                    count
                  </td>
                </tr>

                <tr className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-semibold text-slate-900">
                    {ABES_RATE_CARD.paas.label}
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    Managed Auto-Scaling Runtime
                  </td>
                  <td className="px-4 py-3 text-right text-slate-700 tabular-nums">
                    {ABES_RATE_CARD.paas.capacityRps} req/s
                  </td>
                  <td className="px-4 py-3 text-right font-medium text-indigo-700 tabular-nums">
                    {Math.round(
                      ABES_RATE_CARD.paas.capacityRps *
                        SYSTEM_PARAMS.targetUtilisation
                    )}{" "}
                    req/s
                  </td>
                  <td className="px-4 py-3 text-right font-semibold text-slate-900 tabular-nums">
                    {formatInr(ABES_RATE_CARD.paas.pricePerHour)}/hr
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    Elastic hourly instance billing
                  </td>
                </tr>

                <tr className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-semibold text-slate-900">
                    {ABES_RATE_CARD.saas.label}
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    Turnkey Hosted Application
                  </td>
                  <td className="px-4 py-3 text-right text-slate-500">—</td>
                  <td className="px-4 py-3 text-right text-slate-500">—</td>
                  <td className="px-4 py-3 text-right font-semibold text-slate-900 tabular-nums">
                    {formatInr(ABES_RATE_CARD.saas.pricePerUserPerMonth)}
                    /user/mo
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    Flat per-user monthly subscription + storage &amp; transfer
                  </td>
                </tr>

                <tr className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-semibold text-slate-900">
                    {ABES_RATE_CARD.onPremise.label}
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    Campus Hardware CapEx + Upkeep
                  </td>
                  <td className="px-4 py-3 text-right text-slate-700 tabular-nums">
                    {ABES_RATE_CARD.onPremise.capacityRps} req/s
                  </td>
                  <td className="px-4 py-3 text-right font-medium text-indigo-700 tabular-nums">
                    {Math.round(
                      ABES_RATE_CARD.onPremise.capacityRps *
                        SYSTEM_PARAMS.targetUtilisation
                    )}{" "}
                    req/s
                  </td>
                  <td className="px-4 py-3 text-right font-semibold text-slate-900 tabular-nums">
                    {formatInr(onPremAmortizedMonthly)}/mo
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {formatInr(ABES_RATE_CARD.onPremise.oneTimeCost)} ÷{" "}
                    {ABES_RATE_CARD.onPremise.amortizationMonths} mo +{" "}
                    {formatInr(ABES_RATE_CARD.onPremise.monthlyPowerAndUpkeep)}
                    /mo upkeep per server (₹0 cloud storage/egress)
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="grid gap-4 border-t border-slate-200 bg-slate-50/70 px-4 py-4 sm:grid-cols-2">
            <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-4 py-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Cloud Storage
                </p>
                <p className="text-xs text-slate-600">
                  Applied to all cloud options (IaaS / PaaS / SaaS)
                </p>
              </div>
              <span className="text-base font-bold text-slate-900 tabular-nums">
                {formatInr(ABES_RATE_CARD.storagePerGbMonth)}/GB-mo
              </span>
            </div>

            <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-4 py-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Data Transfer (Egress)
                </p>
                <p className="text-xs text-slate-600">
                  Applied to outbound data on all cloud options
                </p>
              </div>
              <span className="text-base font-bold text-slate-900 tabular-nums">
                {formatInr(ABES_RATE_CARD.dataTransferPerGb)}/GB
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Mixed Plan & Break-Even Methodology */}
      <section className="grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Sparkles className="h-4 w-4 text-indigo-600" aria-hidden="true" />
            Mixed Reserved + On-Demand Optimizer
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-600">
            For the selected IaaS VM size, CloudWise sweeps{" "}
            <code className="rounded bg-slate-100 px-1 py-0.5 font-mono">
              reservedBase
            </code>{" "}
            from <code className="font-mono">0</code> up to{" "}
            <code className="font-mono">peakInstances</code>. Base instances
            run 720 hrs/month at the {reservedPct}% discounted reserved rate,
            while any hourly demand above{" "}
            <code className="font-mono">reservedBase</code> bursts onto
            on-demand instances. The split with the lowest total monthly cost is
            selected.
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Clock className="h-4 w-4 text-emerald-600" aria-hidden="true" />
            48-Month Break-Even Horizon
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-600">
            CloudWise compares cumulative spend over months{" "}
            <code className="font-mono">1..48</code> between the cheapest cloud
            option (monthly recurring fee × month) and On-Premise hardware
            (upfront{" "}
            <span className="font-semibold tabular-nums">
              {formatInr(ABES_RATE_CARD.onPremise.oneTimeCost)}
            </span>{" "}
            per server +{" "}
            <span className="font-semibold tabular-nums">
              {formatInr(ABES_RATE_CARD.onPremise.monthlyPowerAndUpkeep)}
            </span>
            /mo upkeep). The first month where On-Premise cumulative cost drops
            at or below Cloud is reported as the break-even month.
          </p>
        </div>
      </section>
    </div>
  );
}
