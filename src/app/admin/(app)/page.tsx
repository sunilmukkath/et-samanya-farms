import {
  booksSnapshot,
  canPersistFarmData,
  dashboardStats,
  emptyDashboardStats,
  latestReadings,
  listAlerts,
  listAnimals,
  listDevices,
  listObservations,
  listTasks,
  listWorkers,
} from "@/db/queries";
import { formatInr } from "@/lib/accounts";
import { redirect } from "next/navigation";
import { currentRole } from "@/lib/admin";
import { OnFarmWater } from "@/components/admin/OnFarmWater";
import { WeatherStrip } from "@/components/admin/WeatherStrip";
import { finishTreeCountAction } from "@/app/admin/actions";
import { dayFacts, dayHasEntries } from "@/lib/day-summary";
import { dayLabel, istDateKey, istDayStart } from "@/lib/farm-day";
import { loadFieldStart } from "@/lib/field-start";
import { phiHolds, phiLabel } from "@/lib/phi";
import { getRuntimeFarm } from "@/lib/profile";
import { onFarmWater } from "@/lib/water";
import { getFarmWeather, todayRainMm, weatherLabel } from "@/lib/weather";
import { dueTasks } from "@/lib/work";
import Link from "next/link";

export const dynamic = "force-dynamic";

const card = "mt-4 block rounded-[1.75rem] bg-white px-5 py-4 shadow-[var(--shadow)]";

export default async function AdminHomePage() {
  const persist = canPersistFarmData();
  const role = await currentRole();
  const operator = role === "operator";
  const runtime = await getRuntimeFarm();
  if (!runtime.onboardedAt) redirect(operator ? "/admin/setup" : "/admin/today");
  const today = istDateKey();
  const [start, weather, stats, tasks, recent, todayRows, workers, animals] = await Promise.all([
    loadFieldStart(),
    getFarmWeather(),
    persist ? dashboardStats() : Promise.resolve(emptyDashboardStats()),
    persist ? listTasks(true) : Promise.resolve([]),
    persist ? listObservations({ limit: 80 }) : Promise.resolve([]),
    persist ? listObservations({ since: istDayStart(today), limit: 200 }) : Promise.resolve([]),
    persist ? listWorkers() : Promise.resolve([]),
    persist ? listAnimals() : Promise.resolve([]),
  ]);
  const books = persist && operator ? await booksSnapshot() : null;
  const devices = persist && operator ? await listDevices() : [];
  const readings = persist && devices.length ? await latestReadings() : [];
  const alerts = persist && operator ? await listAlerts(false) : [];

  const facts = dayFacts(todayRows, tasks, today);
  const filed = dayHasEntries(facts);
  const due = dueTasks(tasks, today);
  const rainToday = todayRainMm(weather);
  const watch = (stats.healthCounts.watch ?? 0) + (stats.healthCounts.stressed ?? 0);
  const water = onFarmWater(recent);
  const holds = phiHolds(recent);
  const herd = animals.filter((animal) => animal.status === "active");
  const goatModule = runtime.modules.includes("animals");
  const noisyNodes = devices.filter((device) => device.status === "stale" || device.status === "error");
  const showNodes = operator && Boolean(alerts[0] || noisyNodes.length);
  const everFiledDay = recent.some((row) => row.details?.reportId);

  const firstWeek = [
    {
      done: start.fence,
      label: "Walk the outer fence",
      tamil: "வேலியைச் சுற்றி நடக்கவும்",
      hint: start.fence && start.acres ? `${start.acres} acres from the GPS walk` : "The phone records the path. Acres come from that walk.",
      href: "/admin/map?walk=fence",
    },
    {
      done: start.step === "ready",
      label: "Count the trees and saplings",
      tamil: "மரங்களை எண்ணவும்",
      hint: start.sections.length ? `${start.trees} trees so far in ${start.sections.length} belts` : "Photograph each belt and confirm the count.",
      href: "/admin/map?count=1",
    },
    {
      done: workers.length > 0,
      label: "Add the workers",
      tamil: "பணியாளர்களைச் சேர்க்கவும்",
      hint: workers.length ? `${workers.length} on the list` : "Once, so you can tick who came each day.",
      href: "/admin/workers",
    },
    ...(goatModule
      ? [
          {
            done: herd.length > 0,
            label: runtime.defaultAnimalKind === "Goat" ? "Add the goats" : "Add the animals",
            tamil: "ஆடுகளைச் சேர்க்கவும்",
            hint: herd.length ? `${herd.length} in the herd` : "Add them all at once with a tag prefix.",
            href: "/admin/animals",
          },
        ]
      : []),
    {
      done: everFiledDay || filed,
      label: "Send the first day's report",
      tamil: "முதல் நாள் அறிக்கை",
      hint: "Who came, work done, goats, water, problems, photos.",
      href: "/admin/today",
    },
  ];
  const firstWeekLeft = firstWeek.filter((item) => !item.done);

  return (
    <div className="texture grain">
      <div className="mx-auto max-w-xl px-4 py-5 pb-8">
        <p className="mb-3 text-sm text-muted">
          {dayLabel(today)} · {runtime.location.village || runtime.shortName}
          {role === "staff" ? <span className="font-tamil"> · பணியாளர்</span> : null}
        </p>

        <Link
          href="/admin/today"
          className={`block rounded-[1.75rem] px-5 py-5 ${filed ? "bg-white shadow-[var(--shadow)]" : "bg-leaf-deep text-cream"}`}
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
                {facts.photos ? ` · ${facts.photos} photos` : ""}. Open it to add more or share on WhatsApp.
              </p>
            </>
          ) : (
            <>
              <p className="mt-1 font-display text-4xl leading-tight">Start today&apos;s report</p>
              <p className="mt-2 text-sm text-sand">Who came, work done, goats, water, problems and photos. One screen.</p>
              <span className="tap mt-4 flex items-center justify-center rounded-full bg-cream text-lg font-semibold text-leaf-deep">
                Open the report
              </span>
            </>
          )}
        </Link>

        <section className={card}>
          <div className="flex items-baseline justify-between">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">
              Jobs due <span className="font-tamil normal-case tracking-normal">· வேலைகள்</span>
            </p>
            <Link href="/admin/tasks" className="text-sm font-semibold text-leaf-deep">
              Work list
            </Link>
          </div>
          {due.length ? (
            <ul className="mt-2 space-y-1.5">
              {due.slice(0, 4).map((task) => (
                <li key={task.id} className="flex items-baseline justify-between gap-3 text-base">
                  <span>{task.title}</span>
                  <span className={`shrink-0 text-xs font-semibold ${task.overdue ? "text-clay" : "text-muted"}`}>
                    {task.overdue && task.dueKey ? `was ${dayLabel(task.dueKey)}` : task.assignee ?? "today"}
                  </span>
                </li>
              ))}
              {due.length > 4 ? <li className="text-sm text-muted">and {due.length - 4} more</li> : null}
            </ul>
          ) : (
            <p className="mt-1 text-base">Nothing due today.</p>
          )}
        </section>

        {firstWeekLeft.length ? (
          <section className={card}>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">
              First week checklist <span className="font-tamil normal-case tracking-normal">· முதல் வாரம்</span>
            </p>
            <p className="mt-1 text-sm text-ink-soft">
              {firstWeek.length - firstWeekLeft.length} of {firstWeek.length} done. Do them in any order; nothing else waits on them.
            </p>
            <ol className="mt-3 space-y-2">
              {firstWeek.map((item) => (
                <li key={item.label}>
                  <Link
                    href={item.href}
                    className={`flex items-start gap-3 rounded-2xl px-3 py-2.5 ${item.done ? "bg-cream/60" : "bg-cream"}`}
                  >
                    <span
                      className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                        item.done ? "bg-leaf-deep text-cream" : "border-2 border-line bg-white"
                      }`}
                      aria-hidden
                    >
                      {item.done ? "✓" : ""}
                    </span>
                    <span className="min-w-0">
                      <span className={`block text-base font-semibold ${item.done ? "text-muted line-through" : ""}`}>
                        {item.label} <span className="font-tamil text-xs font-normal text-clay">{item.tamil}</span>
                      </span>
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
          </section>
        ) : null}

        <section className="mt-4 rounded-[1.75rem] bg-leaf-deep px-5 py-4 text-cream">
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-sun">Weather</p>
              <p className="mt-1 font-display text-4xl leading-none">
                {weather?.tempC != null ? `${Math.round(weather.tempC)}°` : "—"}
              </p>
            </div>
            <p className="text-right text-sm text-sand">
              {weatherLabel(weather?.code)}
              <br />
              {rainToday != null ? `${rainToday.toFixed(1)} mm rain today` : "No rain data"}
              {weather?.humidity != null ? ` · ${weather.humidity}%` : ""}
            </p>
          </div>
          {weather?.week.length ? <WeatherStrip days={weather.week} todayDate={weather.todayDate} /> : null}
          <Link href="/admin/weather" className="mt-3 inline-block text-sm font-semibold text-sun">
            Week, month, and year
          </Link>
        </section>

        {goatModule && herd.length ? (
          <Link href="/admin/animals" className={card}>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">
              {runtime.defaultAnimalKind === "Goat" ? "Goats" : "Animals"}
            </p>
            <p className="mt-1 font-display text-2xl">{herd.length} in the herd</p>
            <p className="text-sm text-ink-soft">
              {facts.goats.seen != null ? `${facts.goats.seen} seen today` : "Not counted today"}
              {facts.goats.sick ? ` · ${facts.goats.sick} sick` : ""}
            </p>
          </Link>
        ) : null}

        <OnFarmWater water={water} />

        {holds.length ? (
          <Link href="/admin/log?domain=plant_health&view=past" className="mt-4 block rounded-[1.75rem] bg-cream px-5 py-4">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">Wait to pick</p>
            <p className="mt-1 text-base">{holds.map((hold) => `${hold.crop}: ${phiLabel(hold.until)}`).join(" · ")}</p>
          </Link>
        ) : null}

        {watch ? (
          <Link href="/admin/map" className={card}>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">Trees on watch</p>
            <p className="mt-1 font-display text-2xl">{watch} stems</p>
            <p className="text-sm text-ink-soft">Walk the rows. Recheck stressed stems.</p>
          </Link>
        ) : null}

        {start.fence && !firstWeekLeft.length ? (
          <Link href="/admin/map?count=1" className={card}>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">
              {runtime.acres ? `${runtime.acres} acres from the fence` : "Fence is on the map"}
            </p>
            <p className="mt-1 font-display text-2xl">
              {start.trees} trees · {start.plants} plants
            </p>
            <p className="text-sm text-ink-soft">Count another belt when something new goes in.</p>
          </Link>
        ) : null}

        {showNodes ? (
          <Link href="/admin/nodes" className={card}>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">Node needs a look</p>
            {alerts[0] ? <p className="mt-2 text-base text-clay">{alerts[0].title}</p> : null}
            {noisyNodes[0] ? (
              <p className="mt-1 text-sm text-ink-soft">
                {noisyNodes[0].name} · {noisyNodes[0].status}
                {readings.find((row) => row.deviceId === noisyNodes[0].id)
                  ? ` · ${readings.find((row) => row.deviceId === noisyNodes[0].id)?.value}${readings.find((row) => row.deviceId === noisyNodes[0].id)?.unit ?? ""}`
                  : ""}
              </p>
            ) : null}
          </Link>
        ) : null}

        {books ? (
          <Link href="/admin/books" className={card}>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">Books · {books.fy.label}</p>
            <p className="mt-1 font-display text-2xl">{formatInr((books.monthIn ?? 0) - (books.monthOut ?? 0))}</p>
            <p className="text-sm text-ink-soft">
              {books.vouchers.length
                ? `In ${formatInr(books.monthIn)} · Out ${formatInr(books.monthOut)} this month`
                : "Photograph a bill or paste a bank SMS."}
            </p>
          </Link>
        ) : null}

        <div className="mt-6 grid grid-cols-2 gap-2">
          <Link href="/admin/log" className="tap flex items-center justify-center rounded-full border border-line bg-white text-base font-semibold">
            Quick note
          </Link>
          <Link href="/admin/workers" className="tap flex items-center justify-center rounded-full border border-line bg-white text-base font-semibold">
            Workers
          </Link>
        </div>
      </div>
    </div>
  );
}
