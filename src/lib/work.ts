import type { TaskRow } from "@/db/schema";
import { istDateKey } from "./farm-day.ts";

export type DueTask = TaskRow & { dueKey: string | null; overdue: boolean };

/** Open jobs due today or earlier, oldest first. Jobs with no date count as due. */
export function dueTasks(tasks: TaskRow[], todayKey: string): DueTask[] {
  return sortTasks(tasks, todayKey).filter((task) => !task.dueKey || task.dueKey <= todayKey);
}

/** Open jobs, the ones due soonest first; undated jobs after dated ones. */
export function sortTasks(tasks: TaskRow[], todayKey: string): DueTask[] {
  return tasks
    .filter((task) => !task.completedAt)
    .map((task) => {
      const dueKey = task.dueAt ? istDateKey(new Date(task.dueAt)) : null;
      return { ...task, dueKey, overdue: Boolean(dueKey && dueKey < todayKey) };
    })
    .sort((a, b) => {
      if (a.dueKey && b.dueKey) return a.dueKey.localeCompare(b.dueKey);
      if (a.dueKey) return -1;
      if (b.dueKey) return 1;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
}
