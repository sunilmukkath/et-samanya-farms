import { DayReport } from "@/components/admin/DayReport";
import { ShareNote } from "@/components/admin/ShareNote";
import { canPersistFarmData, listAnimals, listObservations, listTasks, listWorkers } from "@/db/queries";
import { dayFacts, dayHasEntries, daySummaryText } from "@/lib/day-summary";
import { dayLabel, istDateKey, istDayStart } from "@/lib/farm-day";
import { getRuntimeFarm } from "@/lib/profile";
import { dueTasks } from "@/lib/work";

export const dynamic = "force-dynamic";

export default async function TodayPage() {
  const persist = canPersistFarmData();
  const runtime = await getRuntimeFarm();
  const key = istDateKey();
  const [workers, animals, tasks, rows] = persist
    ? await Promise.all([
        listWorkers(),
        listAnimals(),
        listTasks(true),
        listObservations({ since: istDayStart(key), limit: 200 }),
      ])
    : [[], [], [], []];
  const facts = dayFacts(rows, tasks, key);
  const filed = dayHasEntries(facts);
  const summary = filed ? daySummaryText(facts, runtime.shortName) : null;
  const herd = animals.filter((animal) => animal.status === "active");
  const due = dueTasks(tasks, key);
  const goats = runtime.modules.includes("animals");
  const animalLabel = runtime.defaultAnimalKind === "Goat" ? "Goats" : runtime.defaultAnimalKind || "Animals";

  return (
    <div className="mx-auto max-w-xl px-4 py-5">
      <p className="font-tamil text-base text-clay">இன்றைய அறிக்கை</p>
      <h1 className="font-display text-4xl leading-tight">Today&apos;s report</h1>
      <p className="mt-1 text-sm text-ink-soft">
        {dayLabel(key)} · one screen for the whole day. Fill what you know and save. It keeps on the phone if there is no signal.
      </p>

      {summary ? (
        <details className="mt-4 rounded-[1.75rem] bg-cream px-5 py-4">
          <summary className="cursor-pointer list-none">
            <span className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">Already saved today</span>
            <span className="mt-1 block text-base font-semibold text-leaf-deep">
              {facts.workers.length + facts.extraHelpers} workers
              {facts.problems.length ? ` · ${facts.problems.length} problem${facts.problems.length === 1 ? "" : "s"}` : ""} · see the summary
            </span>
          </summary>
          <pre className="mt-3 whitespace-pre-wrap font-sans text-sm leading-relaxed text-ink">{summary}</pre>
          <ShareNote
            title=""
            text={summary}
            label="Share on WhatsApp"
            className="tap mt-3 flex w-full items-center justify-center rounded-full bg-leaf-deep text-base font-semibold text-cream"
          />
          <p className="mt-2 text-center text-xs text-muted">You pick who gets it. Nothing is sent by itself.</p>
        </details>
      ) : null}

      {persist ? (
        <DayReport
          dateKey={key}
          dateLabel={dayLabel(key)}
          farmName={runtime.shortName}
          workers={workers.map((worker) => ({ id: worker.id, name: worker.name }))}
          dueTasks={due.map((task) => ({
            id: task.id,
            title: task.title,
            assignee: task.assignee,
            overdue: task.overdue,
          }))}
          herdCount={herd.length}
          animalLabel={animalLabel}
          tankLevels={runtime.pondLevels}
          showGoats={goats}
        />
      ) : (
        <p className="mt-4 rounded-3xl border border-line bg-white px-4 py-6 text-sm text-ink-soft">
          Saving needs the farm database. Add DATABASE_URL on Vercel.
        </p>
      )}
    </div>
  );
}
