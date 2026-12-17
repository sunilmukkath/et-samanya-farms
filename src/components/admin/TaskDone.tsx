"use client";

import { finishTaskAction } from "@/app/admin/actions";
import { sendOrQueue } from "@/lib/offline-queue";
import { compressPhoto } from "@/lib/photo-compress";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

/** Done, with an optional photo of the finished job. */
export function TaskDone({ id, title }: { id: string; title: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (done) return <p className="mt-3 text-sm font-semibold text-leaf-deep">{done}</p>;

  function submit(note: string) {
    setError(null);
    start(async () => {
      const form = new FormData();
      form.set("id", id);
      if (note) form.set("note", note);
      if (photo) form.set("photo", await compressPhoto(photo));
      const outcome = await sendOrQueue("task", form, finishTaskAction);
      if (outcome.status === "error") {
        setError(outcome.error);
        return;
      }
      setDone(outcome.status === "queued" ? "Done. It will send when there is signal." : "Done.");
      router.refresh();
    });
  }

  if (!open) {
    return (
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="tap rounded-full bg-leaf-deep px-5 text-sm font-semibold text-cream"
          aria-label={`Mark done: ${title}`}
        >
          Done · முடிந்தது
        </button>
      </div>
    );
  }

  return (
    <form
      className="mt-3 space-y-2 rounded-2xl bg-cream p-3"
      action={(formData) => submit(String(formData.get("note") ?? "").trim())}
    >
      <label className="flex min-h-11 cursor-pointer items-center gap-3">
        <input
          type="file"
          accept="image/*"
          capture="environment"
          className="sr-only"
          onChange={(event) => {
            const file = event.target.files?.[0] ?? null;
            if (preview) URL.revokeObjectURL(preview);
            setPhoto(file);
            setPreview(file ? URL.createObjectURL(file) : null);
          }}
        />
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview} alt="" className="h-14 w-14 rounded-xl object-cover" />
        ) : (
          <span className="flex h-14 w-14 items-center justify-center rounded-xl border border-dashed border-line bg-white text-xl">+</span>
        )}
        <span className="text-sm font-semibold">{preview ? "Change the photo" : "Add a photo of the finished job (optional)"}</span>
      </label>
      <input name="note" placeholder="A line about it (optional)" className="tap w-full rounded-2xl border border-line bg-white px-3 text-base" />
      {error ? <p className="text-sm font-semibold text-clay">{error}</p> : null}
      <div className="flex gap-2">
        <button type="submit" disabled={pending} className="tap flex-1 rounded-full bg-leaf-deep text-sm font-semibold text-cream disabled:opacity-60">
          {pending ? "Saving…" : "Mark done"}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="tap rounded-full border border-line px-4 text-sm font-semibold">
          Cancel
        </button>
      </div>
    </form>
  );
}
