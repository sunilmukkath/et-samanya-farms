import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { attendanceBetween, attendanceTotals } from "./attendance.ts";
import { dayFacts, dayHasEntries, daySummaryText } from "./day-summary.ts";
import { addDays, istDateKey, weekStartKey } from "./farm-day.ts";
import { dueTasks } from "./work.ts";

const at = (iso: string) => new Date(iso);

describe("farm days", () => {
  it("uses India time for the date", () => {
    assert.equal(istDateKey(at("2026-12-17T19:00:00Z")), "2026-12-18");
    assert.equal(istDateKey(at("2026-12-17T18:00:00Z")), "2026-12-17");
  });
  it("starts the week on Monday", () => {
    assert.equal(weekStartKey("2026-12-17"), "2026-12-14");
    assert.equal(weekStartKey("2026-12-20"), "2026-12-14");
    assert.equal(weekStartKey("2026-12-21"), "2026-12-21");
    assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  });
});

describe("attendance", () => {
  const workers = [
    { id: "w1", name: "Ravi", dailyRate: 500 },
    { id: "w2", name: "Selvi", dailyRate: 400 },
    { id: "w3", name: "Kumar", dailyRate: null },
  ];
  const labour = (iso: string, list: { workerId: string; name: string; day: "full" | "half"; rate?: number | null }[]) => ({
    domain: "activity" as const,
    occurredAt: at(iso),
    details: { activityType: "Labour", workers: list, reportDate: istDateKey(at(iso)) },
  });
  const rows = [
    labour("2026-12-15T05:00:00Z", [
      { workerId: "w1", name: "Ravi", day: "full", rate: 500 },
      { workerId: "w2", name: "Selvi", day: "half", rate: 400 },
    ]),
    // Same day marked again later: Ravi becomes half, counted once.
    labour("2026-12-15T11:00:00Z", [{ workerId: "w1", name: "Ravi", day: "half", rate: 500 }]),
    labour("2026-12-16T05:00:00Z", [
      { workerId: "w1", name: "Ravi", day: "full", rate: 500 },
      { workerId: "w3", name: "Kumar", day: "full" },
    ]),
    // Last week: left out.
    labour("2026-12-10T05:00:00Z", [{ workerId: "w1", name: "Ravi", day: "full", rate: 500 }]),
  ];

  it("adds up days and money for the week", () => {
    const lines = attendanceBetween(rows, workers, "2026-12-14", "2026-12-20");
    const ravi = lines.find((line) => line.workerId === "w1");
    const selvi = lines.find((line) => line.workerId === "w2");
    const kumar = lines.find((line) => line.workerId === "w3");
    assert.deepEqual([ravi?.days, ravi?.owed, ravi?.half], [1.5, 750, 1]);
    assert.deepEqual([selvi?.days, selvi?.owed], [0.5, 200]);
    assert.deepEqual([kumar?.days, kumar?.owed], [1, null]);
    assert.deepEqual(attendanceTotals(lines), { people: 3, days: 3, owed: 950 });
  });
});

describe("day summary", () => {
  const key = "2026-12-17";
  const rows = [
    {
      domain: "activity" as const,
      occurredAt: at("2026-12-17T06:00:00Z"),
      note: "Weeded the north belt",
      photoUrl: "https://example.test/a.jpg",
      details: {
        reportDate: key,
        activityType: "Labour",
        attendees: 3,
        workers: [
          { workerId: "w1", name: "Ravi", day: "full" as const },
          { workerId: "w2", name: "Selvi", day: "half" as const },
        ],
        photos: ["https://example.test/b.jpg"],
      },
    },
    {
      domain: "animals" as const,
      occurredAt: at("2026-12-17T06:00:00Z"),
      note: null,
      photoUrl: null,
      details: { reportDate: key, animalCount: 24, sickCount: 1, feedKg: 12 },
    },
    {
      domain: "rain" as const,
      occurredAt: at("2026-12-17T06:00:00Z"),
      note: null,
      photoUrl: null,
      details: { reportDate: key, pumpOn: true, irrigationMinutes: 40, tankLevel: "Ok" },
    },
    {
      domain: "activity" as const,
      occurredAt: at("2026-12-17T06:00:00Z"),
      note: "Gate fence broken",
      photoUrl: null,
      details: { reportDate: key, activityType: "Problem", problem: "Gate fence broken" },
    },
  ];
  const tasks = [
    { title: "Deworm the goats", completedAt: at("2026-12-17T07:00:00Z") },
    { title: "Old job", completedAt: at("2026-12-10T07:00:00Z") },
  ];

  it("pulls the day together", () => {
    const facts = dayFacts(rows, tasks, key);
    assert.equal(dayHasEntries(facts), true);
    assert.equal(facts.extraHelpers, 1);
    assert.equal(facts.photos, 2);
    assert.deepEqual(facts.jobsDone, ["Deworm the goats"]);
    const text = daySummaryText(facts, "Samanya");
    assert.match(text, /Workers: 3 · Ravi, Selvi \(half day\), 1 other/);
    assert.match(text, /Goats: 24 seen, 1 sick, feed 12 kg/);
    assert.match(text, /Water: pump ran 40 min, tank ok/);
    assert.match(text, /Problems: Gate fence broken/);
    assert.match(text, /Jobs done: Deworm the goats/);
  });

  it("says when nothing was filed", () => {
    assert.equal(dayHasEntries(dayFacts([], [], key)), false);
  });
});

describe("jobs due", () => {
  it("lists overdue and undated jobs, not later ones", () => {
    const base = { source: "human" as const, domain: null, treeId: null, plotId: null, animalId: null, completedObservationId: null, assignee: null, note: null, createdBy: null, createdAt: at("2026-12-01T00:00:00Z") };
    const tasks = [
      { ...base, id: "a", title: "Late", dueAt: at("2026-12-15T00:00:00+05:30"), completedAt: null },
      { ...base, id: "b", title: "Later", dueAt: at("2026-12-20T00:00:00+05:30"), completedAt: null },
      { ...base, id: "c", title: "Any day", dueAt: null, completedAt: null },
      { ...base, id: "d", title: "Done", dueAt: null, completedAt: at("2026-12-16T00:00:00Z") },
    ];
    const due = dueTasks(tasks, "2026-12-17");
    assert.deepEqual(due.map((task) => [task.title, task.overdue]), [["Late", true], ["Any day", false]]);
  });
});
