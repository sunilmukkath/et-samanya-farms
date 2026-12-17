import type { ObservationRow, TaskRow } from "@/db/schema";
import { dayLabel, istDateKey } from "./farm-day.ts";

type Row = Pick<ObservationRow, "domain" | "occurredAt" | "details" | "note" | "photoUrl">;

export type DayFacts = {
  dateKey: string;
  workers: { name: string; half: boolean }[];
  extraHelpers: number;
  workDone: string[];
  goats: { seen: number | null; sick: number | null; feedKg: number | null; notes: string[] };
  animalEvents: string[];
  water: { pumpOn: boolean | null; minutes: number | null; tank: string | null; rainMm: number | null };
  problems: string[];
  otherNotes: number;
  photos: number;
  jobsDone: string[];
};

function sameDay(row: Row, key: string) {
  const reportDate = row.details?.reportDate;
  if (typeof reportDate === "string" && reportDate) return reportDate === key;
  return istDateKey(new Date(row.occurredAt)) === key;
}

/** Everything filed for one farm day, pulled into one place. */
export function dayFacts(rows: Row[], tasks: Pick<TaskRow, "title" | "completedAt">[], key: string): DayFacts {
  const facts: DayFacts = {
    dateKey: key,
    workers: [],
    extraHelpers: 0,
    workDone: [],
    goats: { seen: null, sick: null, feedKg: null, notes: [] },
    animalEvents: [],
    water: { pumpOn: null, minutes: null, tank: null, rainMm: null },
    problems: [],
    otherNotes: 0,
    photos: 0,
    jobsDone: [],
  };
  const today = rows
    .filter((row) => sameDay(row, key))
    .sort((a, b) => new Date(a.occurredAt).getTime() - new Date(b.occurredAt).getTime());
  const names = new Map<string, boolean>();

  for (const row of today) {
    const d = row.details ?? {};
    if (row.photoUrl) facts.photos += 1;
    if (Array.isArray(d.photos)) facts.photos += d.photos.length;

    if (row.domain === "activity" && Array.isArray(d.workers)) {
      for (const worker of d.workers) {
        if (worker?.name) names.set(worker.name, worker.day === "half");
      }
      if (typeof d.attendees === "number") {
        facts.extraHelpers = Math.max(facts.extraHelpers, d.attendees - d.workers.length);
      }
      if (row.note) facts.workDone.push(row.note);
      continue;
    }
    if (row.domain === "activity" && (d.activityType === "Problem" || d.problem)) {
      facts.problems.push(d.problem || row.note || "");
      continue;
    }
    if (row.domain === "animals") {
      if (d.animalEvent && !["Check", "Feed"].includes(d.animalEvent)) {
        const extra =
          d.animalEvent === "Kidding" && d.kidsBorn
            ? ` (${d.kidsBorn} kid${d.kidsBorn === 1 ? "" : "s"})`
            : d.product
              ? ` (${d.product})`
              : d.weightKg
                ? ` (${d.weightKg} kg)`
                : "";
        facts.animalEvents.push(`${d.animalEvent}${extra}`);
      }
      if (typeof d.animalCount === "number") facts.goats.seen = d.animalCount;
      if (typeof d.sickCount === "number") facts.goats.sick = d.sickCount;
      if (typeof d.feedKg === "number") facts.goats.feedKg = (facts.goats.feedKg ?? 0) + d.feedKg;
      if (row.note) facts.goats.notes.push(row.note);
      continue;
    }
    if (row.domain === "rain") {
      if (typeof d.pumpOn === "boolean") facts.water.pumpOn = d.pumpOn;
      if (typeof d.irrigationMinutes === "number") {
        facts.water.minutes = (facts.water.minutes ?? 0) + d.irrigationMinutes;
      }
      if (d.tankLevel) facts.water.tank = d.tankLevel;
      if (typeof d.rainMm === "number") facts.water.rainMm = d.rainMm;
      continue;
    }
    facts.otherNotes += 1;
  }

  facts.workers = [...names.entries()].map(([name, half]) => ({ name, half }));
  facts.problems = facts.problems.filter(Boolean);
  facts.jobsDone = tasks
    .filter((task) => task.completedAt && istDateKey(new Date(task.completedAt)) === key)
    .map((task) => task.title);
  return facts;
}

export function dayHasEntries(facts: DayFacts) {
  return Boolean(
    facts.workers.length ||
      facts.extraHelpers ||
      facts.workDone.length ||
      facts.goats.seen != null ||
      facts.goats.sick != null ||
      facts.goats.feedKg != null ||
      facts.goats.notes.length ||
      facts.animalEvents.length ||
      facts.water.pumpOn != null ||
      facts.water.minutes != null ||
      facts.water.tank ||
      facts.water.rainMm != null ||
      facts.problems.length ||
      facts.otherNotes ||
      facts.jobsDone.length,
  );
}

/** Plain text for WhatsApp. Short lines, no formatting that WhatsApp would mangle. */
export function daySummaryText(facts: DayFacts, farmName: string): string {
  const lines: string[] = [`${farmName} · ${dayLabel(facts.dateKey)}`];

  const people = facts.workers.length + facts.extraHelpers;
  if (people) {
    const named = facts.workers.map((worker) => (worker.half ? `${worker.name} (half day)` : worker.name));
    if (facts.extraHelpers) named.push(`${facts.extraHelpers} other${facts.extraHelpers === 1 ? "" : "s"}`);
    lines.push(`Workers: ${people} · ${named.join(", ")}`);
  } else {
    lines.push("Workers: none marked");
  }
  if (facts.workDone.length) lines.push(`Work done: ${facts.workDone.join(". ")}`);

  const goat: string[] = [];
  if (facts.goats.seen != null) goat.push(`${facts.goats.seen} seen`);
  if (facts.goats.sick != null) goat.push(facts.goats.sick ? `${facts.goats.sick} sick` : "none sick");
  if (facts.goats.feedKg != null) goat.push(`feed ${facts.goats.feedKg} kg`);
  if (facts.animalEvents.length) goat.push(facts.animalEvents.join(", "));
  if (goat.length) lines.push(`Goats: ${goat.join(", ")}`);
  if (facts.goats.notes.length) lines.push(`Goat note: ${facts.goats.notes.join(". ")}`);

  const water: string[] = [];
  if (facts.water.pumpOn != null) {
    water.push(facts.water.pumpOn ? `pump ran${facts.water.minutes ? ` ${facts.water.minutes} min` : ""}` : "pump off");
  } else if (facts.water.minutes) {
    water.push(`pump ${facts.water.minutes} min`);
  }
  if (facts.water.tank) water.push(`tank ${facts.water.tank.toLowerCase()}`);
  if (facts.water.rainMm != null) water.push(`rain ${facts.water.rainMm} mm`);
  if (water.length) lines.push(`Water: ${water.join(", ")}`);

  lines.push(facts.problems.length ? `Problems: ${facts.problems.join(". ")}` : "Problems: none");
  if (facts.jobsDone.length) lines.push(`Jobs done: ${facts.jobsDone.join(", ")}`);
  if (facts.otherNotes) lines.push(`Other notes: ${facts.otherNotes}`);
  if (facts.photos) lines.push(`Photos: ${facts.photos} in the farm app`);
  return lines.join("\n");
}
