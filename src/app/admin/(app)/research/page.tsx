import { createStudyAction } from "@/app/admin/actions";
import { canPersistFarmData, listObservations, listPlots, listStudies, listStudyNotes } from "@/db/queries";
import { istDateKey, istDayStart } from "@/lib/farm-day";
import {
  daysSinceLastNote,
  isMonthKey,
  monthKey,
  monthLabel,
  monthSummary,
  nextMonth,
  previousMonth,
  studyDue,
  studyTopics,
  topicLabel,
  verdictLabels,
} from "@/lib/research";
import Link from "next/link";

export const dynamic = "force-dynamic";

const fieldClass = "tap w-full rounded-2xl border border-line bg-white px-3 text-base text-ink";
const card = "mt-4 rounded-[1.75rem] bg-white px-5 py-4 shadow-[var(--shadow)]";

export default async function ResearchPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const params = await searchParams;
  const persist = canPersistFarmData();
  const today = istDateKey();
  const thisMonth = monthKey(today);
  const month = isMonthKey(params.month) && params.month <= thisMonth ? params.month : thisMonth;
  const before = previousMonth(month);
  const [studies, notes, rows, plots] = persist
    ? await Promise.all([
        listStudies(),
        listStudyNotes(undefined, 1000),
        listObservations({ since: istDayStart(`${before}-01`), limit: 3000 }),
        listPlots(),
      ])
    : [[], [], [], []];
  const summary = monthSummary(rows, month);
  const last = monthSummary(rows, before);
  const lastCounts = new Map(last.byDomain.map((item) => [item.domain, item.count]));
  const peak = Math.max(1, ...summary.perDay.map((item) => item.count));
  const notesFor = (id: string) => notes.filter((note) => note.studyId === id);
  const running = studies.filter((study) => study.status !== "done");
  const learned = studies.filter((study) => study.status === "done");

  return (
    <div className="mx-auto max-w-xl px-4 py-5 pb-10">
      <p className="font-tamil text-base text-clay">ஆய்வு</p>
      <h1 className="font-display text-4xl leading-tight">Research</h1>
      <p className="mt-1 text-sm text-ink-soft">
        What we are trying on the farm, what we see, and what the records add up to each month.
      </p>

      <section className="mt-5">
        <div className="flex items-baseline justify-between">
          <h2 className="font-display text-2xl">Studies running</h2>
          <span className="text-sm text-muted">{running.length}</span>
        </div>
        {running.length ? (
          <ul className="mt-3 space-y-2">
            {running.map((study) => {
              const studyNotes = notesFor(study.id);
              const due = studyDue(study, studyNotes, today);
              const since = daysSinceLastNote(study, studyNotes, today);
              return (
                <li key={study.id}>
                  <Link href={`/admin/research/${study.id}`} className="block rounded-3xl border border-line bg-white px-4 py-3">
                    <div className="flex items-start justify-between gap-3">
                      <p className="text-lg font-semibold leading-snug">{study.title}</p>
                      {due ? (
                        <span className="shrink-0 rounded-full bg-sun/30 px-2 py-0.5 text-xs font-semibold">Check today</span>
                      ) : study.status === "paused" ? (
                        <span className="shrink-0 rounded-full bg-cream px-2 py-0.5 text-xs font-semibold text-muted">Paused</span>
                      ) : null}
                    </div>
                    <p className="text-sm text-ink-soft">
                      {topicLabel(study.topic)}
                      {study.place ? ` · ${study.place}` : ""} · {studyNotes.length} observation{studyNotes.length === 1 ? "" : "s"}
                      {studyNotes.length ? ` · last ${since === 0 ? "today" : `${since} day${since === 1 ? "" : "s"} ago`}` : ""}
                    </p>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="mt-2 rounded-3xl border border-line bg-white px-4 py-4 text-sm text-ink-soft">
            Nothing running yet. A study can be as small as one row of mulched saplings beside one without.
          </p>
        )}

        <details className="mt-3 rounded-3xl border border-line bg-white px-4 py-3">
          <summary className="cursor-pointer text-base font-semibold text-leaf-deep">Start a study</summary>
          <form action={createStudyAction} className="mt-3 space-y-3">
            <input name="title" required maxLength={80} placeholder="Name, like Mulch on the teak row" className={fieldClass} />
            <textarea
              name="question"
              rows={2}
              placeholder="What do we want to find out?"
              className="w-full rounded-2xl border border-line bg-white px-3 py-2 text-base text-ink"
            />
            <select name="topic" defaultValue="trees" className={fieldClass}>
              {studyTopics.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
            {plots.length ? (
              <select name="plotId" defaultValue="" className={fieldClass}>
                <option value="">Which part of the farm (optional)</option>
                {plots.map((plot) => (
                  <option key={plot.id} value={plot.id}>
                    {plot.name}
                  </option>
                ))}
              </select>
            ) : null}
            <input name="place" maxLength={80} placeholder="Where exactly, like north belt, rows 3 to 5" className={fieldClass} />
            <div className="grid grid-cols-2 gap-2">
              <label className="text-xs font-semibold text-muted">
                Started
                <input name="startedOn" type="date" defaultValue={today} className={`${fieldClass} mt-1`} />
              </label>
              <label className="text-xs font-semibold text-muted">
                Check every (days)
                <input name="checkEveryDays" type="number" inputMode="numeric" min={1} max={365} placeholder="7" className={`${fieldClass} mt-1`} />
              </label>
            </div>
            <button type="submit" className="tap w-full rounded-full bg-leaf-deep text-base font-semibold text-cream">
              Start the study
            </button>
          </form>
        </details>
      </section>

      <section className={card}>
        <div className="flex items-center justify-between gap-2">
          <Link href={`/admin/research?month=${before}`} className="tap rounded-full px-2 text-lg font-semibold text-leaf-deep" aria-label="Month before">
            ‹
          </Link>
          <h2 className="font-display text-2xl">{monthLabel(month)}</h2>
          {month < thisMonth ? (
            <Link href={`/admin/research?month=${nextMonth(month)}`} className="tap rounded-full px-2 text-lg font-semibold text-leaf-deep" aria-label="Next month">
              ›
            </Link>
          ) : (
            <span className="w-8" />
          )}
        </div>
        <p className="text-center text-xs font-semibold uppercase tracking-[0.16em] text-muted">Monthly records</p>

        <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
          <Stat label="Entries" value={summary.entries} before={last.entries} />
          <Stat label="Days reported" value={summary.reportDays} before={last.reportDays} />
          <Stat label="Worker days" value={summary.workerDays} before={last.workerDays} />
          <Stat label="Rain, mm" value={summary.rainMm} before={last.rainMm} />
          <Stat label="Watering, min" value={summary.irrigationMinutes} before={last.irrigationMinutes} />
          <Stat label="Problems" value={summary.problems} before={last.problems} />
        </dl>

        <p className="mt-5 text-xs font-semibold uppercase tracking-[0.16em] text-muted">Entries each day</p>
        <div className="mt-2 flex h-20 items-end gap-[2px]" role="img" aria-label={`Entries each day in ${monthLabel(month)}`}>
          {summary.perDay.map((item) => (
            <div
              key={item.day}
              title={`${item.day}: ${item.count}`}
              className={`flex-1 rounded-t-sm ${item.day === today ? "bg-sun" : item.count ? "bg-leaf-deep" : "bg-line"}`}
              style={{ height: `${item.count ? Math.max(8, (item.count / peak) * 100) : 4}%` }}
            />
          ))}
        </div>
        <div className="mt-1 flex justify-between text-[10px] text-muted">
          <span>1</span>
          <span>{summary.perDay.length}</span>
        </div>

        {summary.byDomain.length ? (
          <>
            <p className="mt-5 text-xs font-semibold uppercase tracking-[0.16em] text-muted">What was recorded</p>
            <table className="mt-2 w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-muted">
                  <th className="pb-1 font-semibold">Record</th>
                  <th className="pb-1 text-right font-semibold">This month</th>
                  <th className="pb-1 text-right font-semibold">Month before</th>
                </tr>
              </thead>
              <tbody>
                {summary.byDomain.map((item) => (
                  <tr key={item.domain} className="border-t border-line">
                    <td className="py-1.5">
                      <Link href={`/admin/log?domain=${item.domain}&view=past`} className="font-semibold text-leaf-deep">
                        {item.label}
                      </Link>
                    </td>
                    <td className="py-1.5 text-right">{item.count}</td>
                    <td className="py-1.5 text-right text-muted">{lastCounts.get(item.domain) ?? 0}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        ) : (
          <p className="mt-4 text-sm text-ink-soft">No records for this month yet. Daily reports and log entries add up here.</p>
        )}

        {summary.harvest.length ? (
          <>
            <p className="mt-5 text-xs font-semibold uppercase tracking-[0.16em] text-muted">Harvest</p>
            <ul className="mt-2 space-y-1 text-sm">
              {summary.harvest.map((item) => (
                <li key={`${item.crop}-${item.unit}`} className="flex justify-between border-t border-line pt-1">
                  <span>{item.crop}</span>
                  <span className="font-semibold">
                    {Math.round(item.quantity * 10) / 10} {item.unit}
                  </span>
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </section>

      <section className="mt-6">
        <h2 className="font-display text-2xl">What we&apos;ve learned</h2>
        {learned.length ? (
          <ul className="mt-3 space-y-2">
            {learned.map((study) => (
              <li key={study.id}>
                <Link href={`/admin/research/${study.id}`} className="block rounded-3xl bg-cream px-4 py-3">
                  <div className="flex items-start justify-between gap-3">
                    <p className="font-semibold">{study.title}</p>
                    {study.verdict ? (
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${
                          study.verdict === "works" ? "bg-leaf-deep text-cream" : study.verdict === "doesnt" ? "bg-clay text-cream" : "bg-white"
                        }`}
                      >
                        {verdictLabels[study.verdict]}
                      </span>
                    ) : null}
                  </div>
                  {study.finding ? <p className="mt-1 text-sm text-ink-soft">{study.finding}</p> : null}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-ink-soft">When a study ends, write what worked and what didn&apos;t. It collects here.</p>
        )}
      </section>
    </div>
  );
}

function Stat({ label, value, before }: { label: string; value: number | null; before: number | null }) {
  const shown = value == null ? "—" : Math.round(value * 10) / 10;
  const change = value != null && before != null ? Math.round((value - before) * 10) / 10 : null;
  return (
    <div className="rounded-2xl bg-cream px-2 py-3">
      <dd className="font-display text-2xl leading-none">{shown}</dd>
      <dt className="mt-1 text-[11px] font-semibold text-muted">{label}</dt>
      {change != null && change !== 0 ? (
        <p className="mt-0.5 text-[10px] text-ink-soft">
          {change > 0 ? "+" : ""}
          {change} on the month before
        </p>
      ) : null}
    </div>
  );
}
