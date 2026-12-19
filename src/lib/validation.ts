import type { IaasSizeKey } from "@/config/cloudwise";
import type {
  AnalysingOptionKey,
  OnPremSizingMode,
  WorkloadInput,
} from "@/lib/types";

export const WORKLOAD_LIMITS = {
  maxUsers: 10_000_000,
  maxHourlyRps: 1_000_000,
  maxStorageGb: 10_000_000,
  maxDataOutGb: 10_000_000,
} as const;

export const VALID_IAAS_SIZES: readonly IaasSizeKey[] = [
  "small",
  "medium",
  "large",
] as const;

export const VALID_ANALYSING_OPTIONS: readonly AnalysingOptionKey[] = [
  "iaas-small",
  "iaas-medium",
  "iaas-large",
  "paas",
] as const;

export const VALID_ON_PREM_SIZING_MODES: readonly OnPremSizingMode[] = [
  "match-selected",
  "match-peak",
  "custom",
] as const;

export type ValidationResult =
  | { ok: true; data: WorkloadInput }
  | { ok: false; error: string; details: string[] };

export function isPlainObject(
  value: unknown
): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function validateWorkloadInput(raw: unknown): ValidationResult {
  if (!isPlainObject(raw)) {
    return {
      ok: false,
      error: "Request body must be a plain JSON object.",
      details: ["Workload payload must be a non-null plain JSON object."],
    };
  }

  const details: string[] = [];

  // users
  if (
    typeof raw.users !== "number" ||
    !Number.isFinite(raw.users) ||
    raw.users <= 0 ||
    raw.users > WORKLOAD_LIMITS.maxUsers
  ) {
    details.push(
      `users must be a finite number greater than 0 and at most ${WORKLOAD_LIMITS.maxUsers}.`
    );
  }

  // hourlyRps
  if (!Array.isArray(raw.hourlyRps) || raw.hourlyRps.length !== 24) {
    details.push("hourlyRps must be an array of exactly 24 numbers.");
  } else {
    const invalidHours: number[] = [];
    for (let i = 0; i < 24; i++) {
      const v = raw.hourlyRps[i];
      if (
        typeof v !== "number" ||
        !Number.isFinite(v) ||
        v < 0 ||
        v > WORKLOAD_LIMITS.maxHourlyRps
      ) {
        invalidHours.push(i);
      }
    }
    if (invalidHours.length > 0) {
      details.push(
        `hourlyRps entries must be finite numbers between 0 and ${WORKLOAD_LIMITS.maxHourlyRps} (invalid hour indices: ${invalidHours.join(", ")}).`
      );
    }
  }

  // storageGb
  if (
    typeof raw.storageGb !== "number" ||
    !Number.isFinite(raw.storageGb) ||
    raw.storageGb < 0 ||
    raw.storageGb > WORKLOAD_LIMITS.maxStorageGb
  ) {
    details.push(
      `storageGb must be a finite number between 0 and ${WORKLOAD_LIMITS.maxStorageGb}.`
    );
  }

  // dataOutGb
  if (
    typeof raw.dataOutGb !== "number" ||
    !Number.isFinite(raw.dataOutGb) ||
    raw.dataOutGb < 0 ||
    raw.dataOutGb > WORKLOAD_LIMITS.maxDataOutGb
  ) {
    details.push(
      `dataOutGb must be a finite number between 0 and ${WORKLOAD_LIMITS.maxDataOutGb}.`
    );
  }

  // boolean flags
  if (typeof raw.needsOsControl !== "boolean") {
    details.push("needsOsControl must be a boolean.");
  }

  if (typeof raw.dataMustStayOnCampus !== "boolean") {
    details.push("dataMustStayOnCampus must be a boolean.");
  }

  // optional fields
  if (
    raw.iaasSize !== undefined &&
    (typeof raw.iaasSize !== "string" ||
      !VALID_IAAS_SIZES.includes(raw.iaasSize as IaasSizeKey))
  ) {
    details.push('iaasSize must be one of "small", "medium", or "large".');
  }

  if (
    raw.proactiveBuffer !== undefined &&
    typeof raw.proactiveBuffer !== "boolean"
  ) {
    details.push("proactiveBuffer must be a boolean when provided.");
  }

  if (
    raw.analysingOption !== undefined &&
    (typeof raw.analysingOption !== "string" ||
      !VALID_ANALYSING_OPTIONS.includes(raw.analysingOption as AnalysingOptionKey))
  ) {
    details.push(
      'analysingOption must be one of "iaas-small", "iaas-medium", "iaas-large", or "paas".'
    );
  }

  if (
    raw.onPremSizingMode !== undefined &&
    (typeof raw.onPremSizingMode !== "string" ||
      !VALID_ON_PREM_SIZING_MODES.includes(raw.onPremSizingMode as OnPremSizingMode))
  ) {
    details.push(
      'onPremSizingMode must be one of "match-selected", "match-peak", or "custom".'
    );
  }

  if (
    raw.onPremCustomServers !== undefined &&
    (typeof raw.onPremCustomServers !== "number" ||
      !Number.isFinite(raw.onPremCustomServers) ||
      raw.onPremCustomServers < 1 ||
      raw.onPremCustomServers > 1000)
  ) {
    details.push(
      "onPremCustomServers must be a finite number between 1 and 1000."
    );
  }

  let trimmedName: string | undefined;
  if (raw.name !== undefined) {
    if (typeof raw.name !== "string") {
      details.push("name must be a string when provided.");
    } else {
      trimmedName = raw.name.trim();
      if (trimmedName.length > 120) {
        details.push("name must be 120 characters or fewer.");
      }
    }
  }

  if (details.length > 0) {
    return {
      ok: false,
      error: "Validation failed",
      details,
    };
  }

  const data: WorkloadInput = {
    users: raw.users as number,
    hourlyRps: [...(raw.hourlyRps as number[])],
    storageGb: raw.storageGb as number,
    dataOutGb: raw.dataOutGb as number,
    needsOsControl: raw.needsOsControl as boolean,
    dataMustStayOnCampus: raw.dataMustStayOnCampus as boolean,
    ...(raw.iaasSize !== undefined
      ? { iaasSize: raw.iaasSize as IaasSizeKey }
      : {}),
    ...(raw.proactiveBuffer !== undefined
      ? { proactiveBuffer: raw.proactiveBuffer as boolean }
      : {}),
    ...(raw.analysingOption !== undefined
      ? { analysingOption: raw.analysingOption as AnalysingOptionKey }
      : {}),
    ...(raw.onPremSizingMode !== undefined
      ? { onPremSizingMode: raw.onPremSizingMode as OnPremSizingMode }
      : {}),
    ...(raw.onPremCustomServers !== undefined
      ? { onPremCustomServers: Math.round(raw.onPremCustomServers as number) }
      : {}),
    ...(trimmedName !== undefined ? { name: trimmedName } : {}),
  };

  return { ok: true, data };
}
