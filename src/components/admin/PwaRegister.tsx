"use client";

import { addStudyNoteAction, createObservationAction, finishTaskAction, saveDayReportAction } from "@/app/admin/actions";
import { flushQueue, QUEUE_EVENT, queuedCount } from "@/lib/offline-queue";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

export function PwaRegister() {
  const router = useRouter();
  const [queued, setQueued] = useState(0);
  const [sending, setSending] = useState(false);

  const flush = useCallback(async () => {
    setSending(true);
    const before = await queuedCount();
    const left = await flushQueue({ observation: createObservationAction, day: saveDayReportAction, task: finishTaskAction, study: addStudyNoteAction });
    setQueued(left);
    setSending(false);
    if (left < before) router.refresh();
  }, [router]);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/admin-sw.js", { scope: "/admin" }).catch(() => undefined);
    }
    const recount = () => void queuedCount().then(setQueued);
    const onOnline = () => void flush();
    const onVisible = () => {
      if (document.visibilityState === "visible") void flush();
    };
    const first = window.setTimeout(() => void flush(), 0);
    window.addEventListener("online", onOnline);
    window.addEventListener(QUEUE_EVENT, recount);
    document.addEventListener("visibilitychange", onVisible);
    const timer = window.setInterval(() => {
      void queuedCount().then((count) => {
        setQueued(count);
        if (count && navigator.onLine) void flush();
      });
    }, 60_000);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener(QUEUE_EVENT, recount);
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(timer);
      window.clearTimeout(first);
    };
  }, [flush]);

  if (!queued) return null;
  return (
    <div className="flex items-center justify-center gap-3 bg-sun/25 px-4 py-2 text-sm font-semibold text-leaf-deep">
      <span>
        {queued} waiting to send · <span className="font-tamil font-normal">{queued} அனுப்ப காத்திருக்கிறது</span>
      </span>
      <button
        type="button"
        onClick={() => void flush()}
        disabled={sending}
        className="rounded-full bg-leaf-deep px-3 py-1 text-xs text-cream disabled:opacity-60"
      >
        {sending ? "Sending…" : "Send now"}
      </button>
    </div>
  );
}
