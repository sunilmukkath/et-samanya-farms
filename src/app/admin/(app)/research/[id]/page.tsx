import { updateStudyStatusAction } from "@/app/admin/actions";
import { StudyNoteForm } from "@/components/admin/StudyNoteForm";
import { getStudy, listPlots, listStudyNotes } from "@/db/queries";
import { dayLabel, istDateKey } from "@/lib/farm-day";
import { studyDue, topicLabel, verdictLabels } from "@/lib/research";
import Link from "next/link";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

const fieldClass = "tap w-full rounded-2xl border border-line bg-white px-3 text-base text-ink";

export default async function StudyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const study = await getStudy(id);
  if (!study) notFound();
  const [notes, plots] = await Promise.all([listStudyNotes(id), listPlots()]);
  const plot = study.plotId ? plots.find((item) => item.id === study.plotId) : null;
  const today = istDateKey();
  const due = studyDue(study, notes, today);
  const readings = notes.filter((note) => note.reading != null).slice().reverse();
  const unit = readings.at(-1)?.unit ?? null;
  const max = Math.max(...readings.map((note) => note.reading ?? 0), 0);
  const min = Math.min(...readings.map((note) => note.reading ?? 0), 0);
  const span = max - min || 1;

  return (
    <div className="mx-auto max-w-xl px-4 py-5 pb-10">
      <Link href="/admin/research" className="text-sm font-semibold text-leaf-deep">
        ‹ Research
      </Link>
      <p className="mt-3 text-xs font-semibold uppercase tracking-[0.16em] text-muted">
        {topicLabel(study.topic)} · {study.status === "done" ? "Finished" : study.status === "paused" ? "Paused" : "Running"}
      </p>
      <h1 className="font-display text-4xl leading-tight">{study.title}</h1>
      {study.question ? <p className="mt-2 text-base">{study.question}</p> : null}
      <p className="mt-2 text-sm text-ink-soft">
        Started {dayLabel(study.startedOn)}
        {plot ? ` · ${plot.name}` : ""}
        {study.place ? ` · ${study.place}` : ""}
        {study.checkEveryDays ? ` · check every ${study.checkEveryDays} day${study.checkEveryDays === 1 ? "" : "s"}` : ""}
      </p>
      {due ? <p className="mt-3 rounded-2xl bg-sun/30 px-4 py-2 text-sm font-semibold">It&apos;s time for a look. Add what you see today.</p> : null}

      {study.status === "done" ? (
        <section className="mt-4 rounded-[1.75rem] bg-cream px-5 py-4">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">
            What we learned{study.verdict ? ` · ${verdictLabels[study.verdict]}` : ""}
          </p>
          <p className="mt-1 text-base">{study.finding || "No finding written."}</p>
        </section>
      ) : (
        <div className="mt-4">
          <StudyNoteForm studyId={study.id} lastUnit={unit} />
        </div>
      )}

      {readings.length >= 2 ? (
        <section className="mt-4 rounded-[1.75rem] bg-white px-5 py-4 shadow-[var(--shadow)]">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">Readings{unit ? `, ${unit}` : ""}</p>
          <div className="mt-3 flex h-24 items-end gap-1" role="img" aria-label="Readings over time">
            {readings.map((note) => (
              <div key={note.id} className="flex flex-1 flex-col items-center justify-end gap-1">
                <span className="text-[10px] text-ink-soft">{note.reading}</span>
                <div className="w-full rounded-t-sm bg-leaf-deep" style={{ height: `${Math.max(6, (((note.reading ?? 0) - min) / span) * 100)}%` }} />
              </div>
            ))}
          </div>
          <div className="mt-1 flex justify-between text-[10px] text-muted">
            <span>{dayLabel(istDateKey(readings[0].occurredAt))}</span>
            <span>{dayLabel(istDateKey(readings.at(-1)!.occurredAt))}</span>
          </div>
        </section>
      ) : null}

      <section className="mt-6">
        <h2 className="font-display text-2xl">Observations</h2>
        {notes.length ? (
          <ol className="mt-3 space-y-2">
            {notes.map((note) => (
              <li key={note.id} className="rounded-3xl border border-line bg-white px-4 py-3">
                <p className="text-xs font-semibold text-muted">
                  {dayLabel(istDateKey(note.occurredAt))}
                  {note.reading != null ? ` · ${note.reading}${note.unit ? ` ${note.unit}` : ""}` : ""}
                </p>
                {note.note ? <p className="mt-1 text-base">{note.note}</p> : null}
                {note.photoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={note.photoUrl} alt="" className="mt-2 max-h-64 w-full rounded-2xl object-cover" loading="lazy" />
                ) : null}
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-2 text-sm text-ink-soft">No observations yet.</p>
        )}
      </section>

      {study.status !== "done" ? (
        <section className="mt-6 space-y-3">
          <details className="rounded-3xl border border-line bg-white px-4 py-3">
            <summary className="cursor-pointer text-base font-semibold text-leaf-deep">Finish the study</summary>
            <form action={updateStudyStatusAction} className="mt-3 space-y-3">
              <input type="hidden" name="id" value={study.id} />
              <input type="hidden" name="status" value="done" />
              <textarea
                name="finding"
                rows={3}
                placeholder="What did we learn? What works, what doesn't?"
                className="w-full rounded-2xl border border-line bg-white px-3 py-2 text-base text-ink"
              />
              <select name="verdict" defaultValue="" className={fieldClass}>
                <option value="">Did it work?</option>
                <option value="works">Works</option>
                <option value="mixed">Mixed</option>
                <option value="doesnt">Doesn&apos;t work</option>
              </select>
              <button type="submit" className="tap w-full rounded-full bg-leaf-deep text-base font-semibold text-cream">
                Save and finish
              </button>
            </form>
          </details>
          <form action={updateStudyStatusAction}>
            <input type="hidden" name="id" value={study.id} />
            <input type="hidden" name="status" value={study.status === "paused" ? "running" : "paused"} />
            <button type="submit" className="tap w-full rounded-full border border-line text-sm font-semibold">
              {study.status === "paused" ? "Start it again" : "Pause it for now"}
            </button>
          </form>
        </section>
      ) : (
        <form action={updateStudyStatusAction} className="mt-6">
          <input type="hidden" name="id" value={study.id} />
          <input type="hidden" name="status" value="running" />
          <button type="submit" className="tap w-full rounded-full border border-line text-sm font-semibold">
            Open it again
          </button>
        </form>
      )}
    </div>
  );
}
