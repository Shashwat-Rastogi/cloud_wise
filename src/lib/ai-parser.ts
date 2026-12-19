import { TRAFFIC_TEMPLATES, type IaasSizeKey } from "@/config/cloudwise";
import { normalizeWorkload } from "@/lib/cloudwise-engine";
import type { WorkloadInput } from "@/lib/types";
import {
  isPlainObject,
  validateWorkloadInput,
  WORKLOAD_LIMITS,
} from "@/lib/validation";

export interface AiParseResult {
  workload: Required<WorkloadInput>;
  source: "huggingface" | "fallback";
  notes: string;
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function parseIntFromGroup(raw: string): number {
  return Number(raw.replace(/,/g, ""));
}

function to24Hour(hourValue: number, meridiem?: string): number {
  if (!meridiem) {
    return clamp(hourValue, 0, 23);
  }
  const lower = meridiem.toLowerCase();
  if (lower === "am") {
    return hourValue === 12 ? 0 : clamp(hourValue, 0, 11);
  }
  // pm
  return hourValue === 12 ? 12 : clamp(hourValue < 12 ? hourValue + 12 : hourValue, 12, 23);
}

interface TimeWindow {
  startHour: number;
  endHour: number;
}

function extractTimeWindows(prompt: string): TimeWindow[] {
  const windows: TimeWindow[] = [];
  const regex =
    /\b(\d{1,2})(?::\d{2})?\s*(am|pm)?\s*(?:-|–|—|\bto\b)\s*(\d{1,2})(?::\d{2})?\s*(am|pm)?\b(?!\s*(?:users|students|people|gb|rps|req\/s|requests|months|days|hrs|hours))/gi;

  let match: RegExpExecArray | null;
  while ((match = regex.exec(prompt)) !== null) {
    const startRaw = parseInt(match[1], 10);
    const startMeridiem = match[2];
    const endRaw = parseInt(match[3], 10);
    const endMeridiem = match[4];

    // If neither has am/pm, only treat as 24h hours if both are valid 0..24 and start >= 6 or end >= 13 or explicitly colon-formatted
    const hasMeridiem = Boolean(startMeridiem || endMeridiem);
    if (!hasMeridiem) {
      if (startRaw > 23 || endRaw > 24 || startRaw === endRaw) {
        continue;
      }
      // Require plausible 24-hour clock style (e.g. 19-22, 09-17, or 9-17)
      if (endRaw <= 12 && startRaw <= 12) {
        continue;
      }
    }

    if (hasMeridiem && (startRaw < 1 || startRaw > 12 || endRaw < 1 || endRaw > 12)) {
      continue;
    }

    let startHour: number;
    let endHour: number;

    if (!startMeridiem && endMeridiem) {
      endHour = to24Hour(endRaw, endMeridiem);
      if (endMeridiem.toLowerCase() === "pm") {
        if (startRaw === 12) {
          startHour = 12;
        } else if (startRaw < endRaw) {
          startHour = startRaw + 12;
        } else {
          startHour = to24Hour(startRaw, "am");
        }
      } else {
        startHour = to24Hour(startRaw, "am");
      }
    } else if (startMeridiem && !endMeridiem) {
      startHour = to24Hour(startRaw, startMeridiem);
      endHour = to24Hour(endRaw, startMeridiem);
    } else {
      startHour = to24Hour(startRaw, startMeridiem);
      endHour = to24Hour(endRaw, endMeridiem);
    }

    windows.push({ startHour, endHour });
  }

  return windows;
}

function isHourInWindow(hour: number, win: TimeWindow): boolean {
  if (win.startHour === win.endHour) {
    return hour === win.startHour;
  }
  if (win.startHour < win.endHour) {
    return hour >= win.startHour && hour < win.endHour;
  }
  // Overnight wrap (e.g. 10pm-2am => 22..2)
  return hour >= win.startHour || hour < win.endHour;
}

function detectArchetypeKey(
  lower: string
): "exam-portal" | "food-delivery" | "college-erp" | "steady-saas" | "default" {
  if (/\b(?:exam|result|results|admission|hall\s*ticket|grade)\b/i.test(lower)) {
    return "exam-portal";
  }
  if (/\b(?:food|delivery|canteen|mess|meal|lunch|dinner|order)\b/i.test(lower)) {
    return "food-delivery";
  }
  if (/\b(?:erp|college|attendance|timetable|university)\b/i.test(lower)) {
    return "college-erp";
  }
  if (/\b(?:24\/7|steady|constant|around\s*the\s*clock|always[- ]on|portal)\b/i.test(lower)) {
    return "steady-saas";
  }
  return "default";
}

function detectIaasSize(lower: string): IaasSizeKey {
  if (/\b(?:vm\s*large|large\s*vm|8\s*vcpu)\b/i.test(lower)) {
    return "large";
  }
  if (/\b(?:vm\s*small|small\s*vm|2\s*vcpu)\b/i.test(lower)) {
    return "small";
  }
  return "medium";
}

export function parseWorkloadPrompt(prompt: string): Required<WorkloadInput> {
  const cleanPrompt = prompt.trim();
  const lower = cleanPrompt.toLowerCase();

  const archetypeKey = detectArchetypeKey(lower);
  const template =
    archetypeKey === "default"
      ? TRAFFIC_TEMPLATES["college-erp"]
      : TRAFFIC_TEMPLATES[archetypeKey];

  // Extract explicit metrics (supporting comma-formatted numbers like "2,000 students")
  const usersMatch = cleanPrompt.match(
    /(\d[\d,]*)\s*(?:users|students|people|concurrent(?:\s+users)?|learners|customers)/i
  );
  const storageMatch =
    cleanPrompt.match(
      /(\d[\d,]*)\s*gb\s*(?:of\s+)?(?:storage|disk|db|database|ssd)/i
    ) ??
    cleanPrompt.match(
      /(?:storage|disk|db|database)\s*(?:of\s*)?(\d[\d,]*)\s*gb/i
    );
  const dataOutMatch =
    cleanPrompt.match(
      /(\d[\d,]*)\s*gb\s*(?:of\s+)?(?:data[- ]?out|egress|transfer|bandwidth|outbound)/i
    ) ??
    cleanPrompt.match(
      /(?:data[- ]?out|egress|transfer|bandwidth)\s*(?:of\s*)?(\d[\d,]*)\s*gb/i
    );
  const rpsMatch = cleanPrompt.match(
    /(\d[\d,]*)\s*(?:rps|req\/s|requests(?:\s*per\s*second)?)/i
  );

  const users = clamp(
    usersMatch ? parseIntFromGroup(usersMatch[1]) : template.users,
    1,
    WORKLOAD_LIMITS.maxUsers
  );
  const storageGb = clamp(
    storageMatch ? parseIntFromGroup(storageMatch[1]) : template.storageGb,
    0,
    WORKLOAD_LIMITS.maxStorageGb
  );
  const dataOutGb = clamp(
    dataOutMatch ? parseIntFromGroup(dataOutMatch[1]) : template.dataOutGb,
    0,
    WORKLOAD_LIMITS.maxDataOutGb
  );

  // Explicit keyword flags
  const needsOsControl =
    /\b(?:os\s*control|root|kernel|custom\s*os|vm|iaas)\b/i.test(lower);
  const dataMustStayOnCampus =
    /\b(?:campus|on[- ]?campus|on[- ]?premise|on[- ]?prem|private|local\s*only)\b/i.test(
      lower
    );
  const proactiveBuffer = /\b(?:standby|proactive|buffer)\b/i.test(lower);
  const iaasSize = detectIaasSize(lower);

  // Build 24-hour curve from archetype + any explicit time windows
  let hourlyRps = [...template.hourlyRps];
  const windows = extractTimeWindows(cleanPrompt);

  if (windows.length > 0) {
    const baseline = archetypeKey === "steady-saas" ? 60 : 20;
    const peakShape = archetypeKey === "exam-portal" ? 500 : 320;
    const shoulderShape = Math.round(peakShape * 0.45);

    hourlyRps = Array.from({ length: 24 }, (_, hour) => {
      const inWindow = windows.some((w) => isHourInWindow(hour, w));
      if (inWindow) {
        return peakShape;
      }
      const prevHour = (hour + 23) % 24;
      const nextHour = (hour + 1) % 24;
      const nearWindow = windows.some(
        (w) => isHourInWindow(prevHour, w) || isHourInWindow(nextHour, w)
      );
      if (nearWindow) {
        return shoulderShape;
      }
      return baseline;
    });
  }

  // Scale curve to match explicit peak RPS or user count ratio
  const currentPeak = Math.max(...hourlyRps, 1);
  if (rpsMatch) {
    const targetPeak = clamp(
      parseIntFromGroup(rpsMatch[1]),
      1,
      WORKLOAD_LIMITS.maxHourlyRps
    );
    const scale = targetPeak / currentPeak;
    hourlyRps = hourlyRps.map((v) =>
      clamp(Math.round(v * scale), 0, WORKLOAD_LIMITS.maxHourlyRps)
    );
  } else if (usersMatch) {
    const userRatio = clamp(users / Math.max(template.users, 1), 0.25, 25);
    hourlyRps = hourlyRps.map((v) =>
      clamp(Math.round(v * userRatio), 0, WORKLOAD_LIMITS.maxHourlyRps)
    );
  }

  const name =
    archetypeKey === "default"
      ? cleanPrompt.slice(0, 80) || "Custom Workload"
      : template.name;

  return normalizeWorkload({
    name,
    users,
    hourlyRps,
    storageGb,
    dataOutGb,
    needsOsControl,
    dataMustStayOnCampus,
    iaasSize,
    proactiveBuffer,
  });
}

function clampWorkloadToLimits(raw: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = { ...raw };

  if (typeof result.users === "number" && Number.isFinite(result.users)) {
    result.users = clamp(Math.round(result.users), 1, WORKLOAD_LIMITS.maxUsers);
  }
  if (typeof result.storageGb === "number" && Number.isFinite(result.storageGb)) {
    result.storageGb = clamp(result.storageGb, 0, WORKLOAD_LIMITS.maxStorageGb);
  }
  if (typeof result.dataOutGb === "number" && Number.isFinite(result.dataOutGb)) {
    result.dataOutGb = clamp(result.dataOutGb, 0, WORKLOAD_LIMITS.maxDataOutGb);
  }
  if (Array.isArray(result.hourlyRps) && result.hourlyRps.length === 24) {
    result.hourlyRps = result.hourlyRps.map((v) =>
      typeof v === "number" && Number.isFinite(v)
        ? clamp(Math.round(v), 0, WORKLOAD_LIMITS.maxHourlyRps)
        : 0
    );
  }
  if (typeof result.name === "string") {
    result.name = result.name.trim().slice(0, 120);
  }
  return result;
}

function extractJsonObject(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : text.trim();
  const firstBrace = candidate.indexOf("{");
  const lastBrace = candidate.lastIndexOf("}");
  if (firstBrace === -1 || lastBrace <= firstBrace) {
    throw new Error("No JSON object found in model output");
  }
  return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
}

export async function parseWorkloadWithAi(
  prompt: string
): Promise<AiParseResult> {
  const apiKey = process.env.HUGGINGFACE_API_KEY?.trim();
  if (!apiKey) {
    return {
      workload: parseWorkloadPrompt(prompt),
      source: "fallback",
      notes: "Parsed with deterministic rule-based parser.",
    };
  }

  try {
    const response = await fetch(
      "https://router.huggingface.co/v1/chat/completions",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: "Qwen/Qwen2.5-7B-Instruct",
          temperature: 0.1,
          max_tokens: 500,
          messages: [
            {
              role: "system",
              content:
                'Convert the user cloud workload description into a single strict JSON object with keys: "name" (string <=120 chars), "users" (integer >0), "hourlyRps" (array of 24 non-negative integers for hours 0..23), "storageGb" (number >=0), "dataOutGb" (number >=0), "needsOsControl" (boolean), "dataMustStayOnCampus" (boolean), "iaasSize" ("small"|"medium"|"large"), "proactiveBuffer" (boolean). Output JSON only.',
            },
            {
              role: "user",
              content: prompt.trim(),
            },
          ],
        }),
        signal: AbortSignal.timeout(8000),
      }
    );

    if (!response.ok) {
      throw new Error(`Hugging Face API returned HTTP ${response.status}`);
    }

    const payload = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = payload.choices?.[0]?.message?.content;
    if (!content) {
      throw new Error("Empty Hugging Face response");
    }

    const extracted = extractJsonObject(content);
    if (!isPlainObject(extracted)) {
      throw new Error("Model output is not a JSON object");
    }

    const clamped = clampWorkloadToLimits(extracted);
    const validated = validateWorkloadInput(clamped);
    if (!validated.ok) {
      throw new Error(`Model JSON failed validation: ${validated.details.join("; ")}`);
    }

    return {
      workload: normalizeWorkload(validated.data),
      source: "huggingface",
      notes: "Parsed with Hugging Face Inference API",
    };
  } catch {
    return {
      workload: parseWorkloadPrompt(prompt),
      source: "fallback",
      notes:
        "Hugging Face Inference API unavailable; parsed with deterministic rule-based parser.",
    };
  }
}
