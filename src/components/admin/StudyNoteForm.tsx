"use client";

import { addStudyNoteAction } from "@/app/admin/actions";
import { sendOrQueue } from "@/lib/offline-queue";
import { compressPhoto } from "@/lib/photo-compress";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";

/** Add one observation to a study: what you saw, a reading, a photo. Saves later when there is no signal. */
export function StudyNoteForm({ studyId, lastUnit }: { studyId: string; lastUnit?: string | null }) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [pending, start] = useTransition();
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function submit(formData: FormData) {
    setError(null);
    setMessage(null);
    start(async () => {
      const form = new FormData();
      form.set("studyId", studyId);
      for (const key of ["note", "reading", "unit"]) {
        const value = String(formData.get(key) ?? "").trim();
        if (value) form.set(key, value);
      }
      if (photo) form.set("photo", await compressPhoto(photo));
      const outcome = await sendOrQueue("study", form, addStudyNoteAction);
      if (outcome.status === "error") {
        setError(outcome.error);
        return;
      }
      setMessage(outcome.status === "queued" ? "Saved on the phone. It will send when there is signal." : "Saved.");
      formRef.current?.reset();
      if (preview) URL.revokeObjectURL(preview);
      setPhoto(null);
      setPreview(null);
      router.refresh();
    });
  }

  return (
    <form ref={formRef} action={submit} className="space-y-3 rounded-[1.75rem] bg-white p-4 shadow-[var(--shadow)]">
      <h2 className="font-display text-2xl">Add an observation</h2>
      <textarea
        name="note"
        rows={3}
        placeholder="What did you see today?"
        className="w-full rounded-2xl border border-line bg-white px-3 py-2 text-base text-ink"
      />
      <div className="flex gap-2">
        <input
          name="reading"
          type="number"
          inputMode="decimal"
          step="any"
          placeholder="Reading (optional)"
          className="tap w-full rounded-2xl border border-line bg-white px-3 text-base text-ink"
        />
        <input
          name="unit"
          defaultValue={lastUnit ?? ""}
          placeholder="Unit, like cm"
          className="tap w-32 rounded-2xl border border-line bg-white px-3 text-base text-ink"
        />
      </div>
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
          <span className="flex h-14 w-14 items-center justify-center rounded-xl border border-dashed border-line bg-cream text-xl">+</span>
        )}
        <span className="text-sm font-semibold">{preview ? "Change the photo" : "Add a photo (optional)"}</span>
      </label>
      {error ? <p className="text-sm font-semibold text-clay">{error}</p> : null}
      {message ? <p className="text-sm font-semibold text-leaf-deep">{message}</p> : null}
      <button type="submit" disabled={pending} className="tap w-full rounded-full bg-leaf-deep text-base font-semibold text-cream disabled:opacity-60">
        {pending ? "Saving…" : "Save the observation"}
      </button>
    </form>
  );
}
