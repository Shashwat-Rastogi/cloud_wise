import { TRAFFIC_TEMPLATES } from "@/config/cloudwise";
import { normalizeWorkload } from "@/lib/cloudwise-engine";
import type { SecurityEvidenceInput } from "@/lib/intelligence-types";
import {
  DEFAULT_SECURITY_EVIDENCE,
  normalizeSecurityEvidence,
} from "@/lib/security-sentinel";
import type { WorkloadInput } from "@/lib/types";

const ACTIVE_WORKLOAD_KEY = "cloudwise_active_workload_v2";
const ACTIVE_SECURITY_KEY = "cloudwise_active_security_v2";
const ACTIVE_SCENARIO_ID_KEY = "cloudwise_active_scenario_id_v2";

export function getDefaultCloudWiseWorkload(): Required<WorkloadInput> {
  const preset = TRAFFIC_TEMPLATES["food-delivery"];
  return normalizeWorkload({
    name: preset.name,
    users: preset.users,
    hourlyRps: [...preset.hourlyRps],
    storageGb: preset.storageGb,
    dataOutGb: preset.dataOutGb,
    needsOsControl: preset.needsOsControl,
    dataMustStayOnCampus: preset.dataMustStayOnCampus,
    iaasSize: "medium",
    proactiveBuffer: false,
  });
}

export function loadActiveWorkload(): Required<WorkloadInput> {
  if (typeof window === "undefined") return getDefaultCloudWiseWorkload();
  try {
    const raw = window.sessionStorage.getItem(ACTIVE_WORKLOAD_KEY);
    if (!raw) return getDefaultCloudWiseWorkload();
    const parsed = JSON.parse(raw) as WorkloadInput;
    if (Array.isArray(parsed.hourlyRps) && parsed.hourlyRps.length === 24) {
      return normalizeWorkload(parsed);
    }
  } catch {
    // ignore storage parse issues
  }
  return getDefaultCloudWiseWorkload();
}

export function saveActiveWorkload(
  workload: WorkloadInput,
  scenarioId?: string
): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(
      ACTIVE_WORKLOAD_KEY,
      JSON.stringify(normalizeWorkload(workload))
    );
    if (scenarioId !== undefined) {
      if (scenarioId) {
        window.sessionStorage.setItem(ACTIVE_SCENARIO_ID_KEY, scenarioId);
      } else {
        window.sessionStorage.removeItem(ACTIVE_SCENARIO_ID_KEY);
      }
    }
  } catch {
    // ignore storage restrictions
  }
}

export function loadActiveScenarioId(): string | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    return window.sessionStorage.getItem(ACTIVE_SCENARIO_ID_KEY) || undefined;
  } catch {
    return undefined;
  }
}

export function loadActiveSecurityEvidence(): SecurityEvidenceInput {
  if (typeof window === "undefined") return { ...DEFAULT_SECURITY_EVIDENCE };
  try {
    const raw = window.sessionStorage.getItem(ACTIVE_SECURITY_KEY);
    if (!raw) return { ...DEFAULT_SECURITY_EVIDENCE };
    return normalizeSecurityEvidence(JSON.parse(raw) as Partial<SecurityEvidenceInput>);
  } catch {
    return { ...DEFAULT_SECURITY_EVIDENCE };
  }
}

export function saveActiveSecurityEvidence(
  ev: Partial<SecurityEvidenceInput>
): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(
      ACTIVE_SECURITY_KEY,
      JSON.stringify(normalizeSecurityEvidence(ev))
    );
  } catch {
    // ignore
  }
}
