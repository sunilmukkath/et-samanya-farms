import assert from "node:assert/strict";
import { test } from "node:test";
import type { ObservationRow } from "../db/schema.ts";
import { monthDays, monthSummary, nextMonth, previousMonth, studyDue } from "./research.ts";

function row(domain: string, iso: string, details: Record<string, unknown> = {}): ObservationRow {
  return {
    id: crypto.randomUUID(),
    domain,
    occurredAt: new Date(iso),
    note: null,
    photoUrl: null,
    lat: null,
    lng: null,
    accuracyM: null,
    weather: null,
    details,
    treeId: null,
    plotId: null,
    animalId: null,
    plantStandId: null,
    source: null,
    createdBy: null,
    createdAt: new Date(iso),
  } as ObservationRow;
}

test("months step across the year end", () => {
  assert.equal(previousMonth("2027-01"), "2026-12");
  assert.equal(nextMonth("2026-12"), "2027-01");
  assert.equal(monthDays("2027-02").length, 28);
  assert.equal(monthDays("2026-12").length, 31);
});

test("a month of records adds up rain, harvest, reports and worker days", () => {
  const rows = [
    row("rain", "2026-12-02T03:00:00Z", { rainMm: 12.5 }),
    row("rain", "2026-12-03T03:00:00Z", { rainMm: 4 }),
    row("harvest", "2026-12-04T05:00:00Z", { crop: "Banana", quantity: 10, unit: "kg" }),
    row("harvest", "2026-12-05T05:00:00Z", { crop: "banana", quantity: 5, unit: "kg" }),
    row("activity", "2026-12-05T12:00:00Z", {
      reportId: "r1",
      workers: [
        { name: "A", day: "full" },
        { name: "B", day: "half" },
      ],
    }),
    // 31 Dec 20:00 UTC is 1 Jan in farm time, so it belongs to January.
    row("rain", "2026-12-31T20:00:00Z", { rainMm: 50 }),
  ];
  const summary = monthSummary(rows, "2026-12");
  assert.equal(summary.entries, 5);
  assert.equal(summary.rainMm, 16.5);
  assert.deepEqual(summary.harvest, [{ crop: "Banana", unit: "kg", quantity: 15 }]);
  assert.equal(summary.reportDays, 1);
  assert.equal(summary.workerDays, 1.5);
  assert.equal(summary.daysWithEntries, 4);
  assert.equal(summary.byDomain[0].domain, "rain");
  assert.equal(monthSummary(rows, "2027-01").rainMm, 50);
});

test("a running study is due a look after its gap", () => {
  const study = { startedOn: "2026-12-01", status: "running" as const, checkEveryDays: 7 };
  assert.equal(studyDue(study, [], "2026-12-05"), false);
  assert.equal(studyDue(study, [], "2026-12-08"), true);
  assert.equal(studyDue(study, [{ occurredAt: new Date("2026-12-07T06:00:00Z") }], "2026-12-08"), false);
  assert.equal(studyDue({ ...study, status: "done" as const }, [], "2026-12-30"), false);
});
