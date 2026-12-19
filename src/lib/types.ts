import type { IaasSizeKey } from "@/config/cloudwise";

export type AnalysingOptionKey =
  | "iaas-small"
  | "iaas-medium"
  | "iaas-large"
  | "paas";

export type OnPremSizingMode = "match-selected" | "match-peak" | "custom";

export interface WorkloadInput {
  name?: string;
  users: number;
  hourlyRps: number[]; // 24 values (hour 0..23)
  storageGb: number;
  dataOutGb: number;
  needsOsControl: boolean;
  dataMustStayOnCampus: boolean;
  iaasSize?: IaasSizeKey; // defaults to "medium"
  proactiveBuffer?: boolean; // optional +1 standby instance for SLA safety
  analysingOption?: AnalysingOptionKey;
  onPremSizingMode?: OnPremSizingMode;
  onPremCustomServers?: number;
}

export type ServiceModel = "IaaS" | "PaaS" | "SaaS";
export type DeploymentModel = "Public" | "Private" | "Hybrid" | "Community";

export interface DecisionRuleMatch {
  id: string;
  title: string;
  condition: string;
  outcome: string;
  matched: boolean;
}

export interface RecommendationResult {
  serviceModel: ServiceModel;
  deploymentModel: DeploymentModel;
  reasons: string[];
  rulesEvaluated: DecisionRuleMatch[];
}

export interface CostOptionBreakdown {
  id: string;
  label: string;
  category: "IaaS On-Demand" | "IaaS Reserved" | "PaaS" | "SaaS" | "On-Premise";
  computeCost: number;
  storageCost: number;
  transferCost: number;
  totalMonthlyCost: number;
  notes: string;
}

export interface HourlySimulationRow {
  hour: number; // 0..23
  rps: number;
  neededInstances: number;
  activeInstances: number; // reflects 1-hour scale-up delay
  fixedPeakInstances: number;
  capacityProvidedRps: number;
  slaBreach: boolean;
  unservedRps: number;
}

export interface ElasticitySummary {
  instanceLabel: string;
  instanceCapacityRps: number;
  effectiveCapacityPerInstance: number; // capacity * 0.70
  hourly: HourlySimulationRow[];
  fixedPeakInstances: number;
  totalDynamicInstanceHours: number;
  totalFixedInstanceHours: number;
  overProvisioningWastePercent: number;
  moneySavedPerMonth: number;
  slaBreachHours: number[];
  totalSlaBreachHours: number;
}

export interface BreakEvenPoint {
  month: number;
  cloudCumulative: number;
  onPremiseCumulative: number;
}

export interface MixedPlanResult {
  iaasSize: IaasSizeKey;
  available?: boolean;
  unavailableReason?: string;
  reservedBaseCount: number;
  reservedMonthlyCost: number;
  onDemandBurstMonthlyCost: number;
  storageCost: number;
  transferCost: number;
  totalMonthlyCost: number;
  savingsVsPureOnDemand: number;
  savingsVsPureReserved: number;
}

export interface BreakEvenSensitivityPoint {
  label: string;
  multiplier: number;
  peakRps: number;
  serversUsed: number;
  breakEvenMonth: number | null;
}

export interface EstimateResponse {
  workload: Required<WorkloadInput>;
  analysingOption?: AnalysingOptionKey;
  recommendation: RecommendationResult;
  costs: CostOptionBreakdown[];
  cheapestOptionId: string;
  elasticity: ElasticitySummary;
  breakEven: {
    breakEvenMonth: number | null; // null if cloud stays cheaper within 48 months
    horizonMonths: number;
    cloudOptionLabel: string;
    serversUsed?: number;
    sizingMode?: OnPremSizingMode;
    sizingAssumptionText?: string;
    sensitivity?: BreakEvenSensitivityPoint[];
    series: BreakEvenPoint[];
  };
  mixedPlan: MixedPlanResult;
}
