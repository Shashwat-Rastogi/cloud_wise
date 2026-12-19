import type { IaasSizeKey } from "@/config/cloudwise";
import type {
  CostOptionBreakdown,
  DecisionRuleMatch,
  DeploymentModel,
  EstimateResponse,
  ServiceModel,
  WorkloadInput,
} from "@/lib/types";

export const CLOUDWISE_CONFIG_VERSION = "abes-2026-v1.0";
export const CLOUDWISE_ENGINE_VERSION = "cloudwise-engine-v2.0";

// --- Module 2: Campus Pulse ---
export interface CampusPulseProfile {
  key: string;
  name: string;
  category: "Academic" | "Administration" | "Campus Life";
  description: string;
  characteristics: string;
  users: number;
  storageGb: number;
  dataOutGb: number;
  needsOsControl: boolean;
  dataMustStayOnCampus: boolean;
  iaasSize: IaasSizeKey;
  hourlyRps: number[];
}

export interface CampusPulseMetrics {
  avgRps: number;
  peakRps: number;
  peakHours: number[];
  variabilityStdDev: number;
  peakToAvgRatio: number;
  estimatedMonthlyRequests: number;
  storageGb: number;
  dataOutGb: number;
  disclosure: string;
}

// --- Module 1: Blast Lab ---
export type BlastTrafficPattern =
  | "normal"
  | "flash-crowd"
  | "gradual-increase"
  | "exam-result"
  | "registration-deadline"
  | "unexpected-burst"
  | "traffic-collapse";

export interface BlastLabConfig {
  concurrentUsers: number; // 100..800
  requestsPerActiveUserPerMin: number; // e.g. 1..60
  activeUserPercent: number; // 1..100
  spikeIntensity: number; // multiplier e.g. 1..5
  spikeDurationHours: number; // 1..12
  simulationStartHour: number; // 0..23
  pattern: BlastTrafficPattern;
  iaasSize: IaasSizeKey;
  storageGb: number;
  dataOutGb: number;
  baseWorkloadName?: string;
}

export interface BlastLabHourlyPoint {
  hour: number;
  offeredRps: number;
  requiredInstances: number;
  activeInstances: number;
  pendingInstances: number;
  fixedPeakInstances: number;
  availableCapacityRps: number;
  headroomRps: number;
  capacityDeficitRps: number;
  capacityDeficitPercent: number;
  slaBreach: boolean;
  formulaNote: string;
}

export interface BlastStrategyComparison {
  id: "fixed-peak" | "auto-elasticity" | "elasticity-buffer" | "mixed-plan";
  label: string;
  monthlyCostInr: number;
  peakCapacityRps: number;
  wastePercent: number;
  slaBreachHours: number;
  notes: string;
}

export interface BlastLabResult {
  config: BlastLabConfig;
  assumptionFormula: string;
  baselineSteadyRps: number;
  peakOfferedRps: number;
  hourly: BlastLabHourlyPoint[];
  peakRequiredInstances: number;
  fixedPeakInstances: number;
  highestDeficitRps: number;
  highestDeficitHour: number | null;
  slaBreachHours: number[];
  overProvisioningWastePercent: number;
  elasticitySavingsInr: number;
  firstFailureExplanation: string;
  strategies: BlastStrategyComparison[];
  syntheticHourlyRps: number[];
}

// --- Module 3: Decision DNA ---
export interface DecisionAlternativeAnalysis {
  kind: "service" | "deployment";
  option: string;
  selected: boolean;
  reason: string;
}

export interface DecisionDnaTrace {
  inputsSnapshot: Required<WorkloadInput> & { peakRps: number; avgRps: number };
  constraintsEvaluated: Array<{
    name: string;
    value: string;
    impact: string;
  }>;
  rulesEvaluated: DecisionRuleMatch[];
  triggeredRules: DecisionRuleMatch[];
  selectedServiceModel: ServiceModel;
  selectedDeploymentModel: DeploymentModel;
  alternatives: DecisionAlternativeAnalysis[];
  influentialInputs: string[];
}

export interface CounterfactualScenarioInput {
  id: string;
  label: string;
  description: string;
  patch: Partial<WorkloadInput>;
}

export interface CounterfactualResult {
  original: {
    serviceModel: ServiceModel;
    deploymentModel: DeploymentModel;
    cheapestOptionLabel: string;
    cheapestMonthlyCost: number;
    triggeredRuleIds: string[];
  };
  modified: {
    serviceModel: ServiceModel;
    deploymentModel: DeploymentModel;
    cheapestOptionLabel: string;
    cheapestMonthlyCost: number;
    triggeredRuleIds: string[];
  };
  changedInputs: Array<{ field: string; from: string; to: string }>;
  changedRules: string[];
  architectureChanged: boolean;
  explanation: string;
  modifiedEstimate: EstimateResponse;
}

// --- Module 4: FinOps Intelligence & What-If Explorer ---
export interface FinOpsUnitEconomics {
  selectedPlanLabel: string;
  totalMonthlyCostInr: number;
  estimatedMonthlyRequests: number;
  costPer1000RequestsInr: number;
  computeCostInr: number;
  storageCostInr: number;
  transferCostInr: number;
  computeSharePercent: number;
  storageSharePercent: number;
  transferSharePercent: number;
  reservedCapacityCostInr: number;
  onDemandBurstCostInr: number;
  idleCapacityCostInr: number;
  estimatedProvisioningWasteInr: number;
  elasticitySavingsInr: number;
  mixedPlanSavingsInr: number;
  assumptions: string[];
}

export interface FinOpsCostDriver {
  driver: string;
  monthlyCostInr: number;
  sharePercent: number;
  explanation: string;
}

export interface FinOpsEfficiencyIndicator {
  id: string;
  label: string;
  valuePercent: number;
  formula: string;
  definition: string;
}

export interface FinOpsBreakEvenDistinction {
  initialCapexOutlayInr: number;
  monthlyUpkeepOpExInr: number;
  amortizationMonths: number;
  amortizedMonthlyEquivalentInr: number;
  horizonMonths: number;
  cloudOptionLabel: string;
  cloudMonthlyCostInr: number;
  breakEvenMonth: number | null;
  cashFlowMonth12OnPremInr: number;
  cashFlowMonth12CloudInr: number;
  cashFlowMonth36OnPremInr: number;
  cashFlowMonth36CloudInr: number;
}

export interface FinOpsIntelligenceResult {
  unitEconomics: FinOpsUnitEconomics;
  costDrivers: FinOpsCostDriver[];
  avoidableSpendNotes: string[];
  peakCostHours: Array<{ hour: number; rps: number; hourlyComputeInr: number }>;
  efficiencyIndicators: FinOpsEfficiencyIndicator[];
  breakEvenDistinction: FinOpsBreakEvenDistinction;
}

export type SensitivityVariable =
  | "users"
  | "traffic-scale"
  | "storageGb"
  | "dataOutGb"
  | "peak-intensity"
  | "iaasSize";

export interface SensitivityPoint {
  label: string;
  factorOrValue: string;
  totalMonthlyCostInr: number;
  deltaInr: number;
  deltaPercent: number;
  serviceModel: ServiceModel;
  deploymentModel: DeploymentModel;
}

export interface SensitivityAnalysisResult {
  baselineCostInr: number;
  variable: SensitivityVariable;
  points: SensitivityPoint[];
  mostInfluentialDrivers: Array<{
    variable: string;
    costSwingInr: number;
    summary: string;
  }>;
}

// --- Module 5: Security Sentinel ---
export type SecurityStatus = "PASS" | "NEEDS ATTENTION" | "UNKNOWN";

export interface SecurityEvidenceInput {
  iamRbacConfigured: boolean | null;
  mfaEnforcedForAdmins: boolean | null;
  secretsInEnvOnly: boolean | null;
  encryptionAtRestEnabled: boolean | null;
  tlsInTransitEnabled: boolean | null;
  apiValidationActive: boolean | null;
  rateLimitingConfigured: boolean | null;
  automatedBackupsConfigured: boolean | null;
  networkIsolationConfigured: boolean | null;
}

export interface SecurityControlFinding {
  id: number;
  control: string;
  category: string;
  status: SecurityStatus;
  reason: string;
  architecturalImpact: string;
  recommendedMitigation: string;
  evidenceNeeded: string;
}

export interface SecurityAssessmentResult {
  architectureLabel: string;
  findings: SecurityControlFinding[];
  counts: {
    pass: number;
    needsAttention: number;
    unknown: number;
  };
  summary: string;
  disclaimer: string;
}

// --- Module 6: Architecture Blueprint ---
export interface BlueprintNode {
  id: string;
  label: string;
  sublabel: string;
  zone: "external" | "campus" | "public-cloud" | "managed-saas";
  serviceModel: string;
  explanation: string;
}

export interface BlueprintEdge {
  from: string;
  to: string;
  label: string;
  encryptedHint: string;
}

export interface ArchitectureBlueprint {
  title: string;
  serviceModel: ServiceModel;
  deploymentModel: DeploymentModel;
  nodes: BlueprintNode[];
  edges: BlueprintEdge[];
  boundaries: Array<{ id: string; label: string; zone: BlueprintNode["zone"] }>;
}

// --- Part 3: CloudWise Engineering Verdict ---
export interface EngineeringVerdictReport {
  verdictId: string;
  scenarioId?: string;
  workloadFingerprint: string;
  configVersion: string;
  engineVersion: string;
  generatedAt: string;
  outdated?: boolean;

  executiveSummary: {
    workloadName: string;
    scenarioId?: string;
    recommendedServiceModel: ServiceModel;
    recommendedDeploymentModel: DeploymentModel;
    recommendedComputeStrategy: string;
    estimatedMonthlyCostInr: number;
    keyFindings: string[];
    primaryEngineeringRisk: string;
  };
  architectureVerdict: {
    whyRecommended: string[];
    influencingConstraints: string[];
    rejectedAlternatives: DecisionAlternativeAnalysis[];
    designTradeOffs: string[];
    compatibleWithRequirements: boolean;
    triggeredRuleIds: string[];
  };
  capacityVerdict: {
    peakRequiredInstances: number;
    effectiveCapacityPerInstanceRps: number;
    totalPeakCapacityRps: number;
    highestCapacityDeficitRps: number;
    mostProblematicHour: number | null;
    mostProblematicHourExplanation: string;
    slaBreachHours: number[];
    pendingActivationNote: string;
    overProvisioningWastePercent: number;
    bufferEffectivenessNote: string;
  };
  financialVerdict: {
    monthlyTotalCostInr: number;
    cheapestOption: CostOptionBreakdown;
    costPer1000RequestsInr: number;
    cheapestFeasiblePlan: string;
    savingsVsFixedPeakInr: number;
    mixedPlanSummary: string;
    largestCostDriver: string;
    breakEvenSummary: string;
    estimateDisclaimer: string;
  };
  securityVerdict: {
    passCount: number;
    needsAttentionCount: number;
    unknownCount: number;
    criticalConcerns: SecurityControlFinding[];
    recommendedMitigations: string[];
    missingEvidenceControls: string[];
  };
  scalabilityVerdict: {
    currentCapacityLimitRps: number;
    firstLikelyBottleneck: string;
    trafficGrowthReaction: string;
    costImplications: string;
    simulationLimitations: string[];
  };
  engineeringTradeOffs: Array<{
    dimension: string;
    tradeOff: string;
  }>;
  finalRecommendation: {
    selectedArchitecture: string;
    selectedProvisioningStrategy: string;
    estimatedMonthlyCostInr: number;
    mainOperationalConcern: string;
    mainFinancialAdvantage: string;
    highestPrioritySecurityImprovement: string;
    recommendedNextAction: string;
  };
  assumptionsAndLimitations: string[];
  blueprint: ArchitectureBlueprint;
  decisionDna: DecisionDnaTrace;
  finOps: FinOpsIntelligenceResult;
  security: SecurityAssessmentResult;
  blastLab: BlastLabResult;
}
