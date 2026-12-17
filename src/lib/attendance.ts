import type { ObservationRow, WorkerDay, WorkerRow } from "@/db/schema";
import { istDateKey } from "./farm-day.ts";

export type AttendanceLine = {
  key: string;
  workerId: string | null;
  name: string;
  full: number;
  half: number;
  /** Full days plus half days counted as 0.5. */
  days: number;
  /** Rupees for these days, or null when nobody set a rate. */
  owed: number | null;
};

type Row = Pick<ObservationRow, "domain" | "occurredAt" | "details">;

function dayOf(row: Row) {
  const reportDate = row.details?.reportDate;
  return typeof reportDate === "string" && reportDate ? reportDate : istDateKey(new Date(row.occurredAt));
}

/**
 * Who came, and what is owed, between two India-time days (both included).
 * A worker marked twice on the same day counts once, from the latest entry.
 */
export function attendanceBetween(
  rows: Row[],
  workers: Pick<WorkerRow, "id" | "name" | "dailyRate">[],
  fromKey: string,
  toKey: string,
): AttendanceLine[] {
  const byWorker = new Map(workers.map((worker) => [worker.id, worker]));
  const seen = new Map<string, { entry: WorkerDay; at: number }>();
  for (const row of rows) {
    if (row.domain !== "activity") continue;
    const list = row.details?.workers;
    if (!Array.isArray(list) || !list.length) continue;
    const day = dayOf(row);
    if (day < fromKey || day > toKey) continue;
    const at = new Date(row.occurredAt).getTime();
    for (const entry of list) {
      if (!entry?.name) continue;
      const who = entry.workerId || `name:${entry.name.trim().toLowerCase()}`;
      const key = `${day}|${who}`;
      const prev = seen.get(key);
      if (!prev || at >= prev.at) seen.set(key, { entry, at });
    }
  }

  const lines = new Map<string, AttendanceLine & { priced: boolean }>();
  for (const [key, { entry }] of seen) {
    const who = key.split("|")[1];
    const worker = entry.workerId ? byWorker.get(entry.workerId) : undefined;
    const line =
      lines.get(who) ??
      ({
        key: who,
        workerId: entry.workerId ?? null,
        name: worker?.name ?? entry.name,
        full: 0,
        half: 0,
        days: 0,
        owed: 0,
        priced: false,
      } as AttendanceLine & { priced: boolean });
    const share = entry.day === "half" ? 0.5 : 1;
    if (entry.day === "half") line.half += 1;
    else line.full += 1;
    line.days += share;
    const rate = entry.rate ?? worker?.dailyRate ?? null;
    if (rate != null) {
      line.owed = (line.owed ?? 0) + rate * share;
      line.priced = true;
    }
    lines.set(who, line);
  }

  return [...lines.values()]
    .map(({ priced, ...line }) => ({ ...line, owed: priced ? Math.round(line.owed ?? 0) : null }))
    .sort((a, b) => b.days - a.days || a.name.localeCompare(b.name));
}

export function attendanceTotals(lines: AttendanceLine[]) {
  const owed = lines.some((line) => line.owed != null)
    ? lines.reduce((sum, line) => sum + (line.owed ?? 0), 0)
    : null;
  return {
    people: lines.length,
    days: lines.reduce((sum, line) => sum + line.days, 0),
    owed,
  };
}
