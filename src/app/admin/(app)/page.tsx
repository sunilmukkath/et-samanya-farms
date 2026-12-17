import {
  booksSnapshot,
  canPersistFarmData,
  listAlerts,
  listAnimals,
  listObservations,
  listStudies,
  listStudyNotes,
  listTasks,
  listWorkers,
} from "@/db/queries";
import { formatInr } from "@/lib/accounts";
import { redirect } from "next/navigation";
import { currentFirstName, currentRole } from "@/lib/admin";
import { attendanceBetween, attendanceTotals } from "@/lib/attendance";
import { studyDue } from "@/lib/research";
import { finishTreeCountAction } from "@/app/admin/actions";
import { dayFacts, dayHasEntries } from "@/lib/day-summary";
import { addDays, dayLabel, istDateKey, istDayStart, weekStartKey } from "@/lib/farm-day";
import { loadFieldStart } from "@/lib/field-start";
import { phiHolds, phiLabel } from "@/lib/phi";
import { getRuntimeFarm } from "@/lib/profile";
import { getFarmWeather, todayRainMm, weatherLabel } from "@/lib/weather";
import { dueTasks } from "@/lib/work";
import Link from "next/link";

export const dynamic = "force-dynamic";

const card = "mt-4 block rounded-[1.75rem] bg-white px-5 py-4 shadow-[var(--shadow)]";

function istHour(now = new Date()) {
  return Number(
    new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: "Asia/Kolkata" }).format(now),
  );
}

function greeting(hour: number) {
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

export default async function AdminHomePage() {
  const persist = canPersistFarmData();
  const role = await currentRole();
  const operator = role === "operator";
  const runtime = await getRuntimeFarm();
  if (!runtime.onboardedAt) redirect(operator ? "/admin/setup" : "/admin/today");
  const today = istDateKey();
  const hour = istHour();
  const [name, start, weather, tasks, recent, todayRows, workers, animals, studies, studyNotes] = await Promise.all([
    currentFirstName(),
    loadFieldStart(),
    getFarmWeather().catch(() => null),
    persist ? listTasks(true) : Promise.resolve([]),
    persist ? listObservations({ limit: 80 }) : Promise.resolve([]),
    persist ? listObservations({ since: istDayStart(today), limit: 200 }) : Promise.resolve([]),
    persist ? listWorkers() : Promise.resolve([]),
    persist ? listAnimals() : Promise.resolve([]),
    persist ? listStudies() : Promise.resolve([]),
    persist ? listStudyNotes(undefined, 1000) : Promise.resolve([]),
  ]);

  const facts = dayFacts(todayRows, tasks, today);
  const filed = dayHasEntries(facts);
  const due = dueTasks(tasks, today);
  const rainToday = todayRainMm(weather);
  const holds = phiHolds(recent);
  const running = studies.filter((study) => study.status === "running");
  const studiesDue = running.filter((study) =>
    studyDue(
      study,
      studyNotes.filter((note) => note.studyId === study.id),
      today,
    ),
  );
  const weatherLine = [
    weather?.tempC != null ? `${Math.round(weather.tempC)}°` : null,
    weather ? weatherLabel(weather.code) : null,
    rainToday ? `${rainToday.toFixed(1)} mm rain` : null,
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <div className="texture grain">
      <div className="mx-auto max-w-xl px-4 py-6 pb-8">
        <h1 className="font-display text-4xl leading-tight">
          {greeting(hour)}
          {name ? `, ${name}` : ""}
        </h1>
        <p className="mt-1 text-sm text-ink-soft">
          {dayLabel(today)}
          {weatherLine ? ` · ${weatherLine}` : ""}
        </p>

        <Link
          href="/admin/today"
          className={`mt-5 block rounded-[1.75rem] px-5 py-5 ${filed ? "bg-white shadow-[var(--shadow)]" : "bg-leaf-deep text-cream"}`}
        >
          <p className={`text-xs font-semibold uppercase tracking-[0.18em] ${filed ? "text-muted" : "text-sun"}`}>
            Today&apos;s report <span className="font-tamil normal-case tracking-normal">· இன்றைய அறிக்கை</span>
          </p>
          {filed ? (
            <>
              <p className="mt-1 font-display text-3xl leading-tight">Saved for today</p>
              <p className="mt-1 text-sm text-ink-soft">
                {facts.workers.length + facts.extraHelpers} workers
                {facts.problems.length ? ` · ${facts.problems.length} problem${facts.problems.length === 1 ? "" : "s"}` : " · no problems"}
                {facts.photos ? ` · ${facts.photos} photos` : ""}. Open it to add more.
              </p>
            </>
          ) : (
            <>
              <p className="mt-1 font-display text-3xl leading-tight">
                {hour >= 18 ? "Send today's report" : "Start today's report"}
              </p>
              <p className="mt-2 text-sm text-sand">
                {hour >= 18 ? "It was due at 6 pm. It still helps to send it now." : "Due by 6 pm. Who came, work done, animals, water, problems and photos."}
              </p>
              <span className="tap mt-4 flex items-center justify-center rounded-full bg-cream text-lg font-semibold text-leaf-deep">
                Open the report
              </span>
            </>
          )}
        </Link>

        <section className={card}>
          <div className="flex items-baseline justify-between">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">
              Jobs today <span className="font-tamil normal-case tracking-normal">· வேலைகள்</span>
            </p>
            <Link href="/admin/tasks" className="text-sm font-semibold text-leaf-deep">
              All jobs
            </Link>
          </div>
          {due.length ? (
            <ul className="mt-2 space-y-1.5">
              {due.slice(0, 3).map((task) => (
                <li key={task.id} className="flex items-baseline justify-between gap-3 text-base">
                  <span>{task.title}</span>
                  <span className={`shrink-0 text-xs font-semibold ${task.overdue ? "text-clay" : "text-muted"}`}>
                    {task.overdue && task.dueKey ? `was ${dayLabel(task.dueKey)}` : task.assignee ?? "today"}
                  </span>
                </li>
              ))}
              {due.length > 3 ? <li className="text-sm text-muted">and {due.length - 3} more on the jobs list</li> : null}
            </ul>
          ) : (
            <p className="mt-1 text-base">Nothing due today.</p>
          )}
        </section>

        {running.length ? (
          <Link href="/admin/research" className={card}>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">This week · Research</p>
            <p className="mt-1 text-base">
              {studiesDue.length
                ? `${studiesDue.length} ${studiesDue.length === 1 ? "study is" : "studies are"} due a look: ${studiesDue
                    .slice(0, 2)
                    .map((study) => study.title)
                    .join(", ")}`
                : `${running.length} ${running.length === 1 ? "study" : "studies"} running. Nothing due today.`}
            </p>
          </Link>
        ) : null}

        {holds.length ? (
          <Link href="/admin/log?domain=plant_health&view=past" className="mt-4 block rounded-[1.75rem] bg-cream px-5 py-4">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">Wait to pick</p>
            <p className="mt-1 text-base">{holds.map((hold) => `${hold.crop}: ${phiLabel(hold.until)}`).join(" · ")}</p>
          </Link>
        ) : null}

        {operator ? (
          <OperatorSummary
            persist={persist}
            today={today}
            start={start}
            workers={workers}
            herdCount={animals.filter((animal) => animal.status === "active").length}
            goatModule={runtime.modules.includes("animals")}
            goatLabel={runtime.defaultAnimalKind === "Goat" ? "Add the goats" : "Add the animals"}
            everFiledDay={recent.some((row) => row.details?.reportId) || filed}
          />
        ) : null}

        <div className="mt-6 grid grid-cols-2 gap-2">
          <Link href="/admin/log" className="tap flex items-center justify-center rounded-full border border-line bg-white text-base font-semibold">
            Quick note
          </Link>
          <Link
            href={operator ? "/admin/team" : "/admin/workers"}
            className="tap flex items-center justify-center rounded-full border border-line bg-white text-base font-semibold"
          >
            {operator ? "Team" : "Workers"}
          </Link>
        </div>
      </div>
    </div>
  );
}

/** Operators only: the week at a glance and the farm setup jobs that used to sit on Home. */
async function OperatorSummary({
  persist,
  today,
  start,
  workers,
  herdCount,
  goatModule,
  goatLabel,
  everFiledDay,
}: {
  persist: boolean;
  today: string;
  start: Awaited<ReturnType<typeof loadFieldStart>>;
  workers: Awaited<ReturnType<typeof listWorkers>>;
  herdCount: number;
  goatModule: boolean;
  goatLabel: string;
  everFiledDay: boolean;
}) {
  const week = weekStartKey(today);
  const [books, alerts, weekRows] = persist
    ? await Promise.all([booksSnapshot(), listAlerts(false), listObservations({ domain: "activity", since: istDayStart(week), limit: 400 })])
    : [null, [], []];
  const totals = attendanceTotals(attendanceBetween(weekRows, workers, week, addDays(week, 6)));

  const setupJobs = [
    {
      done: start.fence,
      label: "Walk the outer fence",
      hint: start.fence && start.acres ? `${start.acres} acres from the GPS walk` : "The phone records the path.",
      href: "/admin/map?walk=fence",
    },
    {
      done: start.step === "ready",
      label: "Count the trees and saplings",
      hint: start.sections.length ? `${start.trees} trees so far in ${start.sections.length} belts` : "Photograph each belt and confirm the count.",
      href: "/admin/map?count=1",
    },
    { done: workers.length > 0, label: "Add the workers", hint: `${workers.length} on the list`, href: "/admin/workers" },
    ...(goatModule ? [{ done: herdCount > 0, label: goatLabel, hint: `${herdCount} in the herd`, href: "/admin/animals" }] : []),
    { done: everFiledDay, label: "Send the first day's report", hint: "Who came, work done, water and photos", href: "/admin/today" },
  ];
  const left = setupJobs.filter((item) => !item.done);

  return (
    <>
      <section className={card}>
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">This week on the farm · only you see this</p>
        <ul className="mt-2 space-y-1.5 text-base">
          <li className="flex justify-between gap-3">
            <Link href="/admin/workers" className="font-semibold text-leaf-deep">Attendance</Link>
            <span>
              {totals.people} people · {totals.days} days
              {totals.owed != null ? ` · ${formatInr(totals.owed * 100)} owed` : ""}
            </span>
          </li>
          {books ? (
            <li className="flex justify-between gap-3">
              <Link href="/admin/books" className="font-semibold text-leaf-deep">Money this month</Link>
              <span>
                In {formatInr(books.monthIn ?? 0)} · Out {formatInr(books.monthOut ?? 0)}
              </span>
            </li>
          ) : null}
          {alerts[0] ? (
            <li className="flex justify-between gap-3">
              <Link href="/admin/nodes" className="font-semibold text-leaf-deep">Sensors</Link>
              <span className="text-clay">{alerts[0].title}</span>
            </li>
          ) : null}
        </ul>
      </section>

      {left.length ? (
        <details className={card}>
          <summary className="cursor-pointer text-base font-semibold">
            Farm setup: {left.length} of {setupJobs.length} left
          </summary>
          <ol className="mt-3 space-y-2">
            {setupJobs.map((item) => (
              <li key={item.label}>
                <Link href={item.href} className="flex items-start gap-3 rounded-2xl bg-cream px-3 py-2.5">
                  <span
                    className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                      item.done ? "bg-leaf-deep text-cream" : "border-2 border-line bg-white"
                    }`}
                    aria-hidden
                  >
                    {item.done ? "✓" : ""}
                  </span>
                  <span className="min-w-0">
                    <span className={`block text-base font-semibold ${item.done ? "text-muted line-through" : ""}`}>{item.label}</span>
                    <span className="block text-sm text-ink-soft">{item.hint}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ol>
          {start.step === "count" && start.sections.length ? (
            <form action={finishTreeCountAction} className="mt-3">
              <button type="submit" className="tap w-full rounded-full border border-line text-sm font-semibold">
                The planted trees are all counted
              </button>
            </form>
          ) : null}
        </details>
      ) : null}
    </>
  );
}
