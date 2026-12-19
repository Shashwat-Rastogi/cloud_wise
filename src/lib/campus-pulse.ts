import { TRAFFIC_TEMPLATES } from "@/config/cloudwise";
import { calculateInstancesNeeded } from "@/lib/cloudwise-engine";
import type {
  CampusPulseMetrics,
  CampusPulseProfile,
} from "@/lib/intelligence-types";
import type { WorkloadInput } from "@/lib/types";

export const CAMPUS_PULSE_DISCLOSURE =
  "Synthetic workload profile — not measured ABES infrastructure telemetry.";

export const CAMPUS_PULSE_PROFILES: CampusPulseProfile[] = [
  {
    key: "college-erp",
    name: TRAFFIC_TEMPLATES["college-erp"].name,
    category: "Administration",
    description: TRAFFIC_TEMPLATES["college-erp"].description,
    characteristics:
      "Predictable 9 AM–5 PM faculty and student office-hour plateau with steep morning login ramp and near-zero overnight demand.",
    users: TRAFFIC_TEMPLATES["college-erp"].users,
    storageGb: TRAFFIC_TEMPLATES["college-erp"].storageGb,
    dataOutGb: TRAFFIC_TEMPLATES["college-erp"].dataOutGb,
    needsOsControl: TRAFFIC_TEMPLATES["college-erp"].needsOsControl,
    dataMustStayOnCampus: TRAFFIC_TEMPLATES["college-erp"].dataMustStayOnCampus,
    iaasSize: "medium",
    hourlyRps: [...TRAFFIC_TEMPLATES["college-erp"].hourlyRps],
  },
  {
    key: "exam-portal",
    name: TRAFFIC_TEMPLATES["exam-portal"].name,
    category: "Academic",
    description: TRAFFIC_TEMPLATES["exam-portal"].description,
    characteristics:
      "High-kurtosis morning surge when mark sheets publish (9 AM–12 PM), testing 1-hour scale-up lag and PDF egress.",
    users: TRAFFIC_TEMPLATES["exam-portal"].users,
    storageGb: TRAFFIC_TEMPLATES["exam-portal"].storageGb,
    dataOutGb: TRAFFIC_TEMPLATES["exam-portal"].dataOutGb,
    needsOsControl: TRAFFIC_TEMPLATES["exam-portal"].needsOsControl,
    dataMustStayOnCampus: TRAFFIC_TEMPLATES["exam-portal"].dataMustStayOnCampus,
    iaasSize: "medium",
    hourlyRps: [...TRAFFIC_TEMPLATES["exam-portal"].hourlyRps],
  },
  {
    key: "semester-registration",
    name: "Semester Registration",
    category: "Administration",
    description:
      "Dual-window elective & seat-locking rush at 10 AM and 3 PM with high transactional concurrency.",
    characteristics:
      "Bimodal spikes during slot opening windows (10 AM & 3 PM) while campus residency protects student records.",
    users: 1800,
    storageGb: 75,
    dataOutGb: 110,
    needsOsControl: false,
    dataMustStayOnCampus: true,
    iaasSize: "medium",
    hourlyRps: [
      12, 10, 8, 8, 10, 15, 30, 75, 165, 390, 560, 420,
      210, 160, 310, 480, 350, 190, 110, 70, 50, 35, 22, 15,
    ],
  },
  {
    key: "lms-assignment",
    name: "LMS Assignment Submission",
    category: "Academic",
    description:
      "Deadlines cluster between 8 PM and midnight, driving late-evening upload spikes and steady storage growth.",
    characteristics:
      "Inverted evening curve peaking sharply between 21:00 and 23:00 ahead of 11:59 PM submission cutoffs.",
    users: 1600,
    storageGb: 240,
    dataOutGb: 140,
    needsOsControl: false,
    dataMustStayOnCampus: false,
    iaasSize: "medium",
    hourlyRps: [
      65, 25, 15, 10, 10, 12, 20, 35, 60, 85, 95, 100,
      110, 115, 125, 140, 165, 200, 260, 340, 450, 520, 490, 310,
    ],
  },
  {
    key: "online-attendance",
    name: "Online Attendance",
    category: "Academic",
    description:
      "Hourly top-of-the-hour classroom check-in micro-bursts across lecture periods (9 AM–4 PM).",
    characteristics:
      "Oscillating daytime attendance pulses every lecture transition between 09:00 and 16:00.",
    users: 2200,
    storageGb: 45,
    dataOutGb: 40,
    needsOsControl: false,
    dataMustStayOnCampus: true,
    iaasSize: "small",
    hourlyRps: [
      5, 5, 4, 4, 5, 10, 25, 60, 195, 310, 260, 295,
      210, 280, 250, 240, 130, 55, 30, 20, 15, 12, 8, 6,
    ],
  },
  {
    key: "steady-saas",
    name: TRAFFIC_TEMPLATES["steady-saas"].name,
    category: "Campus Life",
    description: TRAFFIC_TEMPLATES["steady-saas"].description,
    characteristics:
      "Low-variance continuous demand ideal for evaluating Reserved vs On-Demand capacity.",
    users: TRAFFIC_TEMPLATES["steady-saas"].users,
    storageGb: TRAFFIC_TEMPLATES["steady-saas"].storageGb,
    dataOutGb: TRAFFIC_TEMPLATES["steady-saas"].dataOutGb,
    needsOsControl: TRAFFIC_TEMPLATES["steady-saas"].needsOsControl,
    dataMustStayOnCampus: TRAFFIC_TEMPLATES["steady-saas"].dataMustStayOnCampus,
    iaasSize: "small",
    hourlyRps: [...TRAFFIC_TEMPLATES["steady-saas"].hourlyRps],
  },
  {
    key: "food-delivery",
    name: TRAFFIC_TEMPLATES["food-delivery"].name,
    category: "Campus Life",
    description: TRAFFIC_TEMPLATES["food-delivery"].description,
    characteristics:
      "Sharp lunch (12–2 PM) and dinner (7–10 PM) bursts creating large idle periods at night.",
    users: TRAFFIC_TEMPLATES["food-delivery"].users,
    storageGb: TRAFFIC_TEMPLATES["food-delivery"].storageGb,
    dataOutGb: TRAFFIC_TEMPLATES["food-delivery"].dataOutGb,
    needsOsControl: TRAFFIC_TEMPLATES["food-delivery"].needsOsControl,
    dataMustStayOnCampus: TRAFFIC_TEMPLATES["food-delivery"].dataMustStayOnCampus,
    iaasSize: "medium",
    hourlyRps: [...TRAFFIC_TEMPLATES["food-delivery"].hourlyRps],
  },
];

export function computeCampusPulseMetrics(
  workload: Pick<WorkloadInput, "hourlyRps" | "storageGb" | "dataOutGb">
): CampusPulseMetrics {
  const hourly = Array.from({ length: 24 }, (_, idx) =>
    Math.max(0, Number(workload.hourlyRps[idx] ?? 0) || 0)
  );
  const sumRps = hourly.reduce((acc, v) => acc + v, 0);
  const avgRps = Math.round((sumRps / 24) * 100) / 100;
  const peakRps = Math.max(...hourly, 0);
  const peakHours = hourly
    .map((v, idx) => ({ v, idx }))
    .filter((item) => item.v === peakRps && peakRps > 0)
    .map((item) => item.idx);

  const variance =
    hourly.reduce((acc, v) => acc + Math.pow(v - avgRps, 2), 0) / 24;
  const variabilityStdDev = Math.round(Math.sqrt(variance) * 100) / 100;
  const peakToAvgRatio =
    avgRps > 0 ? Math.round((peakRps / avgRps) * 100) / 100 : 0;

  // Documented deterministic repetition assumption: 3,600 seconds/hr × 30 days/month
  const estimatedMonthlyRequests = Math.round(sumRps * 3600 * 30);

  return {
    avgRps,
    peakRps,
    peakHours,
    variabilityStdDev,
    peakToAvgRatio,
    estimatedMonthlyRequests,
    storageGb: workload.storageGb,
    dataOutGb: workload.dataOutGb,
    disclosure: CAMPUS_PULSE_DISCLOSURE,
  };
}

export function getCampusProfileWorkload(profileKey: string): WorkloadInput {
  const found =
    CAMPUS_PULSE_PROFILES.find((p) => p.key === profileKey) ??
    CAMPUS_PULSE_PROFILES[0];
  return {
    name: found.name,
    users: found.users,
    hourlyRps: [...found.hourlyRps],
    storageGb: found.storageGb,
    dataOutGb: found.dataOutGb,
    needsOsControl: found.needsOsControl,
    dataMustStayOnCampus: found.dataMustStayOnCampus,
    iaasSize: found.iaasSize,
    proactiveBuffer: false,
  };
}

export { calculateInstancesNeeded };
