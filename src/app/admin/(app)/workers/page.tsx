import { createWorkerAction, updateWorkerAction } from "@/app/admin/actions";
import { canPersistFarmData, listObservations, listWorkers } from "@/db/queries";
import { formatInr } from "@/lib/accounts";
import { currentRole } from "@/lib/admin";
import { attendanceBetween, attendanceTotals, type AttendanceLine } from "@/lib/attendance";
import { addDays, dayLabel, istDateKey, istDayStart, weekStartKey } from "@/lib/farm-day";
import Link from "next/link";

export const dynamic = "force-dynamic";

const fieldClass = "tap w-full rounded-2xl border border-line bg-white px-3 text-base text-ink";

export default async function WorkersPage() {
  const persist = canPersistFarmData();
  const role = await currentRole();
  const operator = role === "operator";
  const today = istDateKey();
  const thisWeek = weekStartKey(today);
  const lastWeek = addDays(thisWeek, -7);
  const [roster, rows] = persist
    ? await Promise.all([
        listWorkers(true),
        listObservations({ domain: "activity", since: istDayStart(lastWeek), limit: 400 }),
      ])
    : [[], []];
  const active = roster.filter((worker) => worker.active);
  const away = roster.filter((worker) => !worker.active);
  const current = attendanceBetween(rows, roster, thisWeek, addDays(thisWeek, 6));
  const previous = attendanceBetween(rows, roster, lastWeek, addDays(lastWeek, 6));

  return (
    <div className="mx-auto max-w-xl px-4 py-5">
      <p className="font-tamil text-base text-clay">பணியாளர்கள்</p>
      <h1 className="font-display text-4xl leading-tight">Workers</h1>
      <p className="mt-1 text-sm text-ink-soft">
        Add each worker once. Tick who came on{" "}
        <Link href="/admin/today" className="font-semibold text-leaf-deep">
          Today&apos;s report
        </Link>
        , and the week adds up here.
      </p>

      <Week title="This week" from={thisWeek} lines={current} operator={operator} />
      <Week title="Last week" from={lastWeek} lines={previous} operator={operator} />

      <section className="mt-6">
        <h2 className="font-display text-2xl">On the list</h2>
        <ul className="mt-3 space-y-2">
          {active.length === 0 ? (
            <li className="rounded-3xl border border-line bg-white px-4 py-5 text-sm text-ink-soft">No workers yet. Add the first one below.</li>
          ) : (
            active.map((worker) => (
              <li key={worker.id} className="rounded-3xl border border-line bg-white px-4 py-3">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-lg font-semibold">{worker.name}</p>
                  {operator ? (
                    <form action={updateWorkerAction}>
                      <input type="hidden" name="id" value={worker.id} />
                      <input type="hidden" name="active" value="no" />
                      <button type="submit" className="text-sm font-semibold text-muted">
                        Stopped coming
                      </button>
                    </form>
                  ) : null}
                </div>
                {operator ? (
                  <form action={updateWorkerAction} className="mt-2 flex items-center gap-2">
                    <input type="hidden" name="id" value={worker.id} />
                    <span className="text-sm text-ink-soft">₹ a day</span>
                    <input
                      name="dailyRate"
                      type="number"
                      inputMode="numeric"
                      min={0}
                      defaultValue={worker.dailyRate ?? ""}
                      placeholder="Rate"
                      className={`${fieldClass} !w-28`}
                    />
                    <button type="submit" className="tap rounded-full border border-line px-4 text-sm font-semibold">
                      Save
                    </button>
                  </form>
                ) : null}
              </li>
            ))
          )}
        </ul>
        {operator && away.length ? (
          <details className="mt-3 text-sm">
            <summary className="cursor-pointer font-semibold text-ink-soft">{away.length} no longer coming</summary>
            <ul className="mt-2 space-y-1">
              {away.map((worker) => (
                <li key={worker.id} className="flex items-center justify-between rounded-2xl bg-cream px-3 py-2">
                  <span>{worker.name}</span>
                  <form action={updateWorkerAction}>
                    <input type="hidden" name="id" value={worker.id} />
                    <input type="hidden" name="active" value="yes" />
                    <button type="submit" className="font-semibold text-leaf-deep">
                      Back on the list
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </section>

      <form action={createWorkerAction} className="mt-6 space-y-3 rounded-3xl border border-line bg-white p-4">
        <h2 className="font-display text-2xl">Add a worker</h2>
        <input name="name" required placeholder="Name" className={fieldClass} />
        {operator ? (
          <input name="dailyRate" type="number" inputMode="numeric" min={0} placeholder="Rupees for a full day" className={fieldClass} />
        ) : null}
        <input name="phone" type="tel" inputMode="tel" placeholder="Phone (optional)" className={fieldClass} />
        <button type="submit" className="tap w-full rounded-full bg-leaf-deep text-base font-semibold text-cream">
          Add to the list
        </button>
        {!operator ? <p className="text-xs text-muted">Sunil or Venisha set the daily rate.</p> : null}
      </form>
    </div>
  );
}

function Week({
  title,
  from,
  lines,
  operator,
}: {
  title: string;
  from: string;
  lines: AttendanceLine[];
  operator: boolean;
}) {
  const totals = attendanceTotals(lines);
  return (
    <section className="mt-5 rounded-[1.75rem] bg-white px-5 py-4 shadow-[var(--shadow)]">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-display text-2xl">{title}</h2>
        <span className="text-xs font-semibold text-muted">
          {dayLabel(from)} to {dayLabel(addDays(from, 6))}
        </span>
      </div>
      {lines.length ? (
        <>
          <table className="mt-3 w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-[0.12em] text-muted">
                <th className="pb-1 font-semibold">Name</th>
                <th className="pb-1 text-right font-semibold">Days</th>
                {operator ? <th className="pb-1 text-right font-semibold">Owed</th> : null}
              </tr>
            </thead>
            <tbody>
              {lines.map((line) => (
                <tr key={line.key} className="border-t border-line">
                  <td className="py-2">{line.name}</td>
                  <td className="py-2 text-right">
                    {line.days}
                    {line.half ? <span className="text-xs text-muted"> ({line.half} half)</span> : null}
                  </td>
                  {operator ? <td className="py-2 text-right">{line.owed != null ? formatInr(line.owed * 100) : "No rate"}</td> : null}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 border-t border-line pt-2 text-sm font-semibold">
            {totals.people} people · {totals.days} days
            {operator && totals.owed != null ? ` · ${formatInr(totals.owed * 100)} owed` : ""}
          </p>
        </>
      ) : (
        <p className="mt-2 text-sm text-ink-soft">Nobody marked yet.</p>
      )}
    </section>
  );
}
