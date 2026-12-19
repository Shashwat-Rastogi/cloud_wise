/**
 * Centralized CloudWise system parameters and ABES Cloud rate card.
 * Every calculation across the recommendation engine, cost comparator,
 * elasticity simulator, and REST API reads from this single config file.
 */

export const STUDENT_META = {
  rollNo: "2500320101060",
  name: "Shashwat Rastogi",
  githubUsername: "Shashwat-Rastogi",
  problem: 2,
  appName: "CloudWise",
} as const;

export const SYSTEM_PARAMS = {
  targetUtilisation: 0.7, // 70% per instance
  minimumInstances: 1, // at every hour
  scaleUpDelayHours: 1, // 1 hour: a new instance serves traffic only from the next hour
  hoursPerDay: 24,
  daysPerMonth: 30,
  hoursPerMonth: 720, // 30 * 24
} as const;

export type IaasSizeKey = "small" | "medium" | "large";

export const ABES_RATE_CARD = {
  iaas: {
    small: {
      key: "small" as const,
      label: "IaaS VM Small (2 vCPU, 4 GB)",
      shortLabel: "VM Small",
      vcpu: 2,
      ramGb: 4,
      pricePerHour: 4,
      capacityRps: 100,
    },
    medium: {
      key: "medium" as const,
      label: "IaaS VM Medium (4 vCPU, 8 GB)",
      shortLabel: "VM Medium",
      vcpu: 4,
      ramGb: 8,
      pricePerHour: 8,
      capacityRps: 200,
    },
    large: {
      key: "large" as const,
      label: "IaaS VM Large (8 vCPU, 16 GB)",
      shortLabel: "VM Large",
      vcpu: 8,
      ramGb: 16,
      pricePerHour: 16,
      capacityRps: 400,
    },
  },
  reservedIaasDiscount: 0.4, // 40% off, charged for all 720 hours of the month
  paas: {
    label: "PaaS App Instance",
    pricePerHour: 6,
    capacityRps: 150,
  },
  saas: {
    label: "SaaS Subscription",
    pricePerUserPerMonth: 150,
  },
  onPremise: {
    label: "On-Premise Server (= VM Large)",
    oneTimeCost: 240000,
    amortizationMonths: 36,
    monthlyPowerAndUpkeep: 3000,
    capacityRps: 400,
  },
  storagePerGbMonth: 2, // ₹2 per GB-month
  dataTransferPerGb: 5, // ₹5 per GB
} as const;

export const TRAFFIC_TEMPLATES: Record<
  string,
  {
    name: string;
    description: string;
    users: number;
    storageGb: number;
    dataOutGb: number;
    needsOsControl: boolean;
    dataMustStayOnCampus: boolean;
    hourlyRps: number[];
  }
> = {
  "college-erp": {
    name: "College ERP",
    description: "Heavy daytime campus hours (9 AM – 5 PM), quiet overnight.",
    users: 1200,
    storageGb: 120,
    dataOutGb: 80,
    needsOsControl: false,
    dataMustStayOnCampus: true,
    hourlyRps: [
      10, 8, 6, 5, 8, 15, 35, 90, 180, 260, 280, 240,
      190, 230, 250, 220, 160, 110, 70, 50, 40, 30, 20, 12,
    ],
  },
  "food-delivery": {
    name: "Food Delivery",
    description: "Sharp lunch (12–2 PM) and dinner (7–10 PM) spikes.",
    users: 800,
    storageGb: 60,
    dataOutGb: 150,
    needsOsControl: false,
    dataMustStayOnCampus: false,
    hourlyRps: [
      20, 15, 10, 8, 10, 15, 25, 45, 70, 85, 110, 220,
      340, 310, 140, 90, 100, 150, 260, 410, 440, 320, 150, 55,
    ],
  },
  "exam-portal": {
    name: "Exam & Result Day",
    description: "Extreme morning burst (9 AM – 1 PM) when results go live.",
    users: 2500,
    storageGb: 90,
    dataOutGb: 300,
    needsOsControl: true,
    dataMustStayOnCampus: false,
    hourlyRps: [
      15, 12, 10, 10, 12, 20, 40, 110, 320, 540, 620, 480,
      300, 180, 120, 95, 80, 65, 50, 40, 35, 25, 20, 15,
    ],
  },
  "steady-saas": {
    name: "24/7 Student Portal",
    description: "Steady traffic around the clock with mild evening bump.",
    users: 350,
    storageGb: 40,
    dataOutGb: 45,
    needsOsControl: false,
    dataMustStayOnCampus: false,
    hourlyRps: [
      75, 70, 65, 65, 70, 80, 90, 105, 120, 130, 135, 130,
      125, 130, 135, 140, 145, 150, 155, 160, 150, 130, 105, 85,
    ],
  },
};
