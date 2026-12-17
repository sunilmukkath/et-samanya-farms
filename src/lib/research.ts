import type { ObservationRow, StudyNoteRow, StudyRow } from "../db/schema.ts";
import { addDays, istDateKey } from "./farm-day.ts";

export const studyTopics = [
  { value: "water", label: "Water" },
  { value: "trees", label: "Trees" },
  { value: "soil", label: "Soil" },
  { value: "animals", label: "Goats and animals" },
  { value: "crops", label: "Crops and harvest" },
  { value: "other", label: "Other" },
] as const;

export type StudyTopic = (typeof studyTopics)[number]["value"];

export const verdictLabels = { works: "Works", mixed: "Mixed", doesnt: "Doesn't work" } as const;

export function topicLabel(value: string) {
  return studyTopics.find((item) => item.value === value)?.label ?? "Other";
}

const domainLabels: Record<string, string> = {
  trees: "Trees",
  plants: "Plants",
  soil: "Soil",
  rain: "Water and rain",
  harvest: "Harvest",
  animals: "Goats and animals",
  plant_health: "Pests and spraying",
  stay: "Visitors and stays",
  activity: "Work done",
  kit: "Kit and tools",
};

export function domainLabel(domain: string) {
  return domainLabels[domain] ?? domain;
}

/** "2026-12" for a date key or a Date, in farm time. */
export function monthKey(value: string | Date = new Date()) {
  const key = typeof value === "string" ? value : istDateKey(value);
  return key.slice(0, 7);
}

export function previousMonth(key: string) {
  const [year, month] = key.split("-").map(Number);
  return month === 1 ? `${year - 1}-12` : `${year}-${String(month - 1).padStart(2, "0")}`;
}

export function nextMonth(key: string) {
  const [year, month] = key.split("-").map(Number);
  return month === 12 ? `${year + 1}-01` : `${year}-${String(month + 1).padStart(2, "0")}`;
}

export function isMonthKey(value: string | undefined): value is string {
  return Boolean(value && /^\d{4}-(0[1-9]|1[0-2])$/.test(value));
}

export function monthLabel(key: string) {
  const [year, month] = key.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, 15)).toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function monthDays(key: string) {
  const first = `${key}-01`;
  const days: string[] = [];
  for (let day = first; day.startsWith(key); day = addDays(day, 1)) days.push(day);
  return days;
}

export type MonthSummary = {
  month: string;
  entries: number;
  daysWithEntries: number;
  reportDays: number;
  byDomain: { domain: string; label: string; count: number }[];
  perDay: { day: string; count: number }[];
  rainMm: number | null;
  irrigationMinutes: number | null;
  harvest: { crop: string; unit: string; quantity: number }[];
  problems: number;
  workerDays: number;
};

/** Adds up a month of farm records for the research page. */
export function monthSummary(rows: ObservationRow[], month: string): MonthSummary {
  const inMonth = rows.filter((row) => monthKey(row.occurredAt) === month);
  const days = monthDays(month);
  const perDayCount = new Map<string, number>(days.map((day) => [day, 0]));
  const domains = new Map<string, number>();
  const reports = new Set<string>();
  let rain = 0;
  let rainSeen = false;
  let irrigation = 0;
  let irrigationSeen = false;
  let problems = 0;
  let workerDays = 0;
  const harvest = new Map<string, { crop: string; unit: string; quantity: number }>();

  for (const row of inMonth) {
    const day = istDateKey(row.occurredAt);
    perDayCount.set(day, (perDayCount.get(day) ?? 0) + 1);
    domains.set(row.domain, (domains.get(row.domain) ?? 0) + 1);
    const details = row.details ?? {};
    if (details.reportId) reports.add(day);
    if (typeof details.rainMm === "number") {
      rain += details.rainMm;
      rainSeen = true;
    }
    if (typeof details.irrigationMinutes === "number") {
      irrigation += details.irrigationMinutes;
      irrigationSeen = true;
    }
    if (
      details.activityType === "Problem" ||
      details.problem ||
      details.severity === "stressed" ||
      details.severity === "dead"
    ) {
      problems += 1;
    }
    for (const worker of details.workers ?? []) workerDays += worker.day === "half" ? 0.5 : 1;
    if (row.domain === "harvest" && details.crop && typeof details.quantity === "number") {
      const unit = details.unit ?? "";
      const key = `${details.crop.toLowerCase()}|${unit}`;
      const current = harvest.get(key) ?? { crop: details.crop, unit, quantity: 0 };
      current.quantity += details.quantity;
      harvest.set(key, current);
    }
  }

  const perDay = days.map((day) => ({ day, count: perDayCount.get(day) ?? 0 }));
  return {
    month,
    entries: inMonth.length,
    daysWithEntries: perDay.filter((item) => item.count > 0).length,
    reportDays: reports.size,
    byDomain: [...domains.entries()]
      .map(([domain, count]) => ({ domain, label: domainLabel(domain), count }))
      .sort((a, b) => b.count - a.count),
    perDay,
    rainMm: rainSeen ? Math.round(rain * 10) / 10 : null,
    irrigationMinutes: irrigationSeen ? irrigation : null,
    harvest: [...harvest.values()].sort((a, b) => b.quantity - a.quantity),
    problems,
    workerDays,
  };
}

/** Days since the last note on a study, or since it started when there are none. */
export function daysSinceLastNote(study: Pick<StudyRow, "startedOn">, notes: Pick<StudyNoteRow, "occurredAt">[], today = istDateKey()) {
  const last = notes.length ? istDateKey(notes[0].occurredAt) : study.startedOn;
  const a = Date.parse(`${last}T00:00:00Z`);
  const b = Date.parse(`${today}T00:00:00Z`);
  return Math.max(0, Math.round((b - a) / 86_400_000));
}

/** A running study is due a look when its check gap has passed since the last note. */
export function studyDue(
  study: Pick<StudyRow, "startedOn" | "status" | "checkEveryDays">,
  notes: Pick<StudyNoteRow, "occurredAt">[],
  today = istDateKey(),
) {
  if (study.status !== "running" || !study.checkEveryDays) return false;
  return daysSinceLastNote(study, notes, today) >= study.checkEveryDays;
}
