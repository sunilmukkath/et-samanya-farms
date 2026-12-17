import { createTaskAction, deriveTasksAction } from "@/app/admin/actions";
import { TaskDone } from "@/components/admin/TaskDone";
import { canPersistFarmData, listTasks } from "@/db/queries";
import { currentRole } from "@/lib/admin";
import { addDays, dayLabel, istDateKey } from "@/lib/farm-day";
import { getRuntimeFarm } from "@/lib/profile";
import { sortTasks } from "@/lib/work";
import Link from "next/link";

export const dynamic = "force-dynamic";

const fieldClass = "tap w-full rounded-2xl border border-line bg-white px-3 text-base text-ink";

export default async function TasksPage() {
  const persist = canPersistFarmData();
  const [all, runtime, role] = await Promise.all([persist ? listTasks(true) : Promise.resolve([]), getRuntimeFarm(), currentRole()]);
  const today = istDateKey();
  const open = sortTasks(all, today);
  const dueNow = open.filter((task) => !task.dueKey || task.dueKey <= today);
  const later = open.filter((task) => task.dueKey && task.dueKey > today);
  const doneToday = all.filter((task) => task.completedAt && istDateKey(new Date(task.completedAt)) === today);

  return (
    <div className="mx-auto max-w-xl px-4 py-5">
      <p className="font-tamil text-base text-clay">வேலைப் பட்டியல்</p>
      <h1 className="font-display text-4xl leading-tight">Work list</h1>
      <p className="mt-1 text-sm text-ink-soft">
        Jobs with a day they are due. Tap Done when a job is finished, and add a photo if it helps.
      </p>

      <Section title="Due now" empty="Nothing due today." tasks={dueNow} runtimeLabels={runtime.domainBySlug} today={today} />
      {later.length ? <Section title="Coming up" tasks={later} runtimeLabels={runtime.domainBySlug} today={today} /> : null}
      {doneToday.length ? (
        <p className="mt-4 text-sm text-ink-soft">
          Done today: {doneToday.map((task) => task.title).join(", ")}
        </p>
      ) : null}

      <form action={createTaskAction} className="mt-6 space-y-3 rounded-3xl border border-line bg-white p-4">
        <h2 className="font-display text-2xl">Add a job</h2>
        <input name="title" required maxLength={140} placeholder="What needs doing, e.g. Mend the gate fence" className={fieldClass} />
        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-ink-soft">Due</span>
            <input name="dueOn" type="date" defaultValue={today} min={addDays(today, -1)} className={fieldClass} />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-ink-soft">For</span>
            <input name="assignee" placeholder={role === "operator" ? "e.g. Arjun" : "Name"} className={fieldClass} />
          </label>
        </div>
        <input name="note" placeholder="Details (optional)" className={fieldClass} />
        <button type="submit" className="tap w-full rounded-full bg-leaf-deep text-base font-semibold text-cream">
          Add to the work list
        </button>
      </form>

      <form action={deriveTasksAction} className="mt-4">
        <button type="submit" className="text-sm font-semibold text-leaf-deep">
          Suggest jobs from the notes (rain, compost, sick trees, deworming)
        </button>
      </form>
      <p className="mt-2 text-xs text-muted">
        Jobs can also be ticked on{" "}
        <Link href="/admin/today" className="font-semibold text-leaf-deep">
          Today&apos;s report
        </Link>
        .
      </p>
    </div>
  );
}

function Section({
  title,
  tasks,
  empty,
  runtimeLabels,
  today,
}: {
  title: string;
  tasks: ReturnType<typeof sortTasks>;
  empty?: string;
  runtimeLabels: Awaited<ReturnType<typeof getRuntimeFarm>>["domainBySlug"];
  today: string;
}) {
  return (
    <section className="mt-5">
      <h2 className="font-display text-2xl">{title}</h2>
      <ul className="mt-2 space-y-3">
        {tasks.length === 0 ? (
          <li className="rounded-3xl border border-line bg-white px-4 py-5 text-sm text-ink-soft">{empty}</li>
        ) : (
          tasks.map((task) => (
            <li key={task.id} className="rounded-3xl border border-line bg-white px-4 py-4">
              <p className="font-display text-xl leading-tight">{task.title}</p>
              <p className="mt-1 text-sm text-ink-soft">
                {task.dueKey ? (
                  <span className={task.overdue ? "font-semibold text-clay" : ""}>
                    {task.dueKey === today ? "Today" : `${task.overdue ? "Was due" : "Due"} ${dayLabel(task.dueKey)}`}
                  </span>
                ) : (
                  "Any day"
                )}
                {task.assignee ? ` · for ${task.assignee}` : ""}
                {task.domain ? ` · ${runtimeLabels[task.domain]?.label ?? task.domain}` : ""}
                {task.source === "ai" ? " · suggested" : ""}
              </p>
              {task.note ? <p className="mt-1 text-sm">{task.note}</p> : null}
              <TaskDone id={task.id} title={task.title} />
              {task.domain ? (
                <Link
                  href={`/admin/log?domain=${task.domain}${task.treeId ? `&treeId=${task.treeId}` : ""}`}
                  className="mt-2 inline-block text-sm font-semibold text-leaf-deep"
                >
                  Write a full log entry instead
                </Link>
              ) : null}
            </li>
          ))
        )}
      </ul>
    </section>
  );
}
