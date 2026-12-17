"use client";

import { saveDayReportAction } from "@/app/admin/actions";
import { ShareNote } from "@/components/admin/ShareNote";
import { VoiceNote } from "@/components/admin/VoiceNote";
import { sendOrQueue } from "@/lib/offline-queue";
import { compressPhoto } from "@/lib/photo-compress";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

type Day = "full" | "half" | "off";

const fieldClass = "tap w-full rounded-2xl border border-line bg-white px-3 text-base text-ink";
const MAX_PHOTOS = 5;

export type DayReportProps = {
  dateKey: string;
  dateLabel: string;
  farmName: string;
  workers: { id: string; name: string }[];
  dueTasks: { id: string; title: string; assignee: string | null; overdue: boolean }[];
  herdCount: number;
  animalLabel: string;
  tankLevels: string[];
  showGoats: boolean;
};

export function DayReport(props: DayReportProps) {
  const { dateKey, workers, dueTasks, herdCount, tankLevels } = props;
  const router = useRouter();
  const [pending, start] = useTransition();
  const [formKey, setFormKey] = useState(0);
  const [days, setDays] = useState<Record<string, Day>>({});
  const [workDone, setWorkDone] = useState("");
  const [goatCount, setGoatCount] = useState("");
  const [pump, setPump] = useState("");
  const [tank, setTank] = useState("");
  const [photos, setPhotos] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [summary, setSummary] = useState<string | null>(null);
  const [queued, setQueued] = useState(false);
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);

  useEffect(() => () => previews.forEach((url) => URL.revokeObjectURL(url)), [previews]);

  const present = workers.filter((worker) => days[worker.id] === "full" || days[worker.id] === "half").length;

  function addPhotos(list: FileList | null) {
    if (!list?.length) return;
    const next = [...photos, ...Array.from(list)].slice(0, MAX_PHOTOS);
    setPhotos(next);
    setPreviews(next.map((file) => URL.createObjectURL(file)));
  }

  function removePhoto(index: number) {
    const next = photos.filter((_, i) => i !== index);
    setPhotos(next);
    setPreviews(next.map((file) => URL.createObjectURL(file)));
  }

  function reset() {
    setDays({});
    setWorkDone("");
    setGoatCount("");
    setPump("");
    setTank("");
    setPhotos([]);
    setPreviews([]);
    setMessage(null);
    setSummary(null);
    setQueued(false);
    setFormKey((key) => key + 1);
  }

  if (summary || queued) {
    return (
      <section className="mt-4 rounded-[1.75rem] bg-white px-5 py-5 shadow-[var(--shadow)]">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">
          {queued ? "Saved on this phone" : "Saved"}
        </p>
        <h2 className="mt-1 font-display text-3xl leading-tight">
          {queued ? "It will send when there is signal." : "Today's report is in."}
        </h2>
        <p className="mt-1 font-tamil text-sm text-clay">
          {queued ? "சிக்னல் வந்ததும் தானாக அனுப்பப்படும்." : "இன்றைய அறிக்கை சேமிக்கப்பட்டது."}
        </p>
        {summary ? (
          <>
            <pre className="mt-4 whitespace-pre-wrap rounded-2xl bg-cream px-4 py-3 font-sans text-sm leading-relaxed text-ink">
              {summary}
            </pre>
            <ShareNote
              title=""
              text={summary}
              label="Share on WhatsApp"
              className="tap mt-4 flex w-full items-center justify-center rounded-full bg-leaf-deep text-base font-semibold text-cream"
            />
            <p className="mt-2 text-center text-xs text-muted">You pick who gets it. Nothing is sent by itself.</p>
          </>
        ) : null}
        <button
          type="button"
          onClick={reset}
          className="tap mt-3 w-full rounded-full border border-line text-base font-semibold"
        >
          Add more for today
        </button>
      </section>
    );
  }

  return (
    <form
      key={formKey}
      className="mt-4 space-y-4 pb-2"
      action={(formData) => {
        setMessage(null);
        start(async () => {
          for (const file of photos) formData.append("photos", await compressPhoto(file, 1280, 0.7));
          const outcome = await sendOrQueue("day", formData, saveDayReportAction);
          if (outcome.status === "error") {
            setMessage(outcome.error);
            return;
          }
          if (outcome.status === "queued") {
            setQueued(true);
            return;
          }
          setSummary(outcome.result.ok ? (outcome.result.summary ?? "") : null);
          router.refresh();
        });
      }}
    >
      <input type="hidden" name="reportDate" value={dateKey} />
      {workers.map((worker) =>
        days[worker.id] === "full" || days[worker.id] === "half" ? (
          <input key={worker.id} type="hidden" name="attendance" value={`${worker.id}:${days[worker.id]}`} />
        ) : null,
      )}

      <Card title="Who came today" tamil="இன்று வந்தவர்கள்" aside={workers.length ? `${present} of ${workers.length}` : null}>
        {workers.length ? (
          <>
            <ul className="divide-y divide-line">
              {workers.map((worker) => (
                <li key={worker.id} className="flex items-center justify-between gap-2 py-2">
                  <span className="min-w-0 truncate text-base font-semibold">{worker.name}</span>
                  <div className="flex shrink-0 gap-1">
                    {(
                      [
                        ["full", "Full", "முழு"],
                        ["half", "Half", "அரை"],
                        ["off", "Off", "இல்லை"],
                      ] as const
                    ).map(([value, label, tamil]) => (
                      <button
                        key={value}
                        type="button"
                        data-on={(days[worker.id] ?? "") === value ? "true" : "false"}
                        onClick={() => setDays((prev) => ({ ...prev, [worker.id]: value }))}
                        className="admin-chip flex flex-col justify-center !px-2.5 leading-tight"
                        aria-label={`${worker.name}: ${label}`}
                      >
                        <span>{label}</span>
                        <span className="font-tamil text-[10px] font-normal">{tamil}</span>
                      </button>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
            <button
              type="button"
              onClick={() => setDays(Object.fromEntries(workers.map((worker) => [worker.id, "full" as Day])))}
              className="mt-2 text-sm font-semibold text-leaf-deep"
            >
              Everyone came, full day
            </button>
          </>
        ) : (
          <p className="text-sm text-ink-soft">
            No workers on the list yet.{" "}
            <Link href="/admin/workers" className="font-semibold text-leaf-deep">
              Add workers
            </Link>{" "}
            once, then tick them here each day.
          </p>
        )}
        <label className="mt-3 flex items-center justify-between gap-3">
          <span className="text-sm font-semibold text-ink-soft">Other helpers, not on the list</span>
          <input name="extraHelpers" type="number" inputMode="numeric" min={0} placeholder="0" className={`${fieldClass} !w-24 text-center`} />
        </label>
      </Card>

      <Card title="Work done" tamil="செய்த வேலை">
        <textarea
          name="workDone"
          rows={3}
          value={workDone}
          onChange={(event) => setWorkDone(event.target.value)}
          placeholder="Weeding in the north belt, fixed the drip line…"
          className={`${fieldClass} py-3`}
        />
        <div className="mt-2">
          <VoiceNote onTranscript={(text) => setWorkDone((prev) => [prev, text].filter(Boolean).join(" ").trim())} />
        </div>
      </Card>

      {props.showGoats ? (
        <Card title={props.animalLabel} tamil="ஆடுகள்" aside={herdCount ? `${herdCount} in the herd` : null}>
          <div className="grid grid-cols-3 gap-2">
            <NumberBox
              name="goatCount"
              label="Seen"
              value={goatCount}
              onChange={setGoatCount}
              placeholder={herdCount ? String(herdCount) : "0"}
            />
            <NumberBox name="goatSick" label="Sick" placeholder="0" />
            <NumberBox name="feedKg" label="Feed kg" placeholder="0" decimal />
          </div>
          {herdCount ? (
            <button
              type="button"
              onClick={() => setGoatCount(String(herdCount))}
              className="mt-2 text-sm font-semibold text-leaf-deep"
            >
              All {herdCount} are here
            </button>
          ) : null}
          <input name="goatNote" placeholder="Anything about the goats?" className={`${fieldClass} mt-3`} />
          <Link href="/admin/animals" className="mt-2 inline-block text-sm font-semibold text-leaf-deep">
            Kidding, deworming or a death? Record it on the goat page
          </Link>
        </Card>
      ) : null}

      <Card title="Water and pump" tamil="தண்ணீர், மோட்டார்">
        <input type="hidden" name="pump" value={pump} />
        <input type="hidden" name="tankLevel" value={tank} />
        <p className="mb-1.5 text-sm font-semibold text-ink-soft">Pump</p>
        <div className="flex flex-wrap gap-2">
          {(
            [
              ["on", "Ran"],
              ["off", "Did not run"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              data-on={pump === value ? "true" : "false"}
              onClick={() => setPump(pump === value ? "" : value)}
              className="admin-chip"
            >
              {label}
            </button>
          ))}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <NumberBox name="pumpMinutes" label="Pump minutes" placeholder="0" />
          <NumberBox name="rainMm" label="Rain mm" placeholder="0" decimal />
        </div>
        {tankLevels.length ? (
          <>
            <p className="mb-1.5 mt-3 text-sm font-semibold text-ink-soft">Tank or pond</p>
            <div className="flex flex-wrap gap-2">
              {tankLevels.map((level) => (
                <button
                  key={level}
                  type="button"
                  data-on={tank === level ? "true" : "false"}
                  onClick={() => setTank(tank === level ? "" : level)}
                  className="admin-chip"
                >
                  {level}
                </button>
              ))}
            </div>
          </>
        ) : null}
      </Card>

      <Card title="Problems" tamil="பிரச்சனைகள்">
        <textarea
          name="problem"
          rows={2}
          placeholder="Broken fence, sick plant, a tool missing… leave empty if none"
          className={`${fieldClass} py-3`}
        />
      </Card>

      {dueTasks.length ? (
        <Card title="Jobs due" tamil="இன்றைய வேலைகள்" aside="Tick what got done">
          <ul className="space-y-2">
            {dueTasks.map((task) => (
              <li key={task.id}>
                <label className="flex min-h-11 items-center gap-3 rounded-2xl bg-cream px-3 py-2">
                  <input type="checkbox" name="doneTask" value={task.id} className="h-5 w-5 accent-[var(--leaf-deep)]" />
                  <span className="text-base">
                    {task.title}
                    {task.assignee ? <span className="text-sm text-muted"> · {task.assignee}</span> : null}
                    {task.overdue ? <span className="text-sm font-semibold text-clay"> · late</span> : null}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <Card title="Photos" tamil="புகைப்படங்கள்" aside={`${photos.length} of ${MAX_PHOTOS}`}>
        <input
          ref={cameraRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="sr-only"
          onChange={(event) => {
            addPhotos(event.target.files);
            event.target.value = "";
          }}
        />
        <input
          ref={galleryRef}
          type="file"
          accept="image/*"
          multiple
          className="sr-only"
          onChange={(event) => {
            addPhotos(event.target.files);
            event.target.value = "";
          }}
        />
        {previews.length ? (
          <ul className="mb-3 grid grid-cols-3 gap-2">
            {previews.map((url, index) => (
              <li key={url} className="relative aspect-square overflow-hidden rounded-2xl bg-cream">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={url} alt="" className="h-full w-full object-cover" />
                <button
                  type="button"
                  onClick={() => removePhoto(index)}
                  className="absolute right-1 top-1 rounded-full bg-ink/70 px-2 text-sm font-semibold text-cream"
                  aria-label="Remove photo"
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={photos.length >= MAX_PHOTOS}
            onClick={() => cameraRef.current?.click()}
            className="tap rounded-full bg-cream text-base font-semibold disabled:opacity-50"
          >
            Take a photo
          </button>
          <button
            type="button"
            disabled={photos.length >= MAX_PHOTOS}
            onClick={() => galleryRef.current?.click()}
            className="tap rounded-full border border-line text-base font-semibold disabled:opacity-50"
          >
            From gallery
          </button>
        </div>
      </Card>

      {message ? <p className="text-sm font-semibold text-clay">{message}</p> : null}

      <div className="sticky bottom-0 z-20 -mx-4 border-t border-line bg-paper px-4 py-3">
        <button
          type="submit"
          disabled={pending}
          className="tap w-full rounded-full bg-leaf-deep text-lg font-semibold text-cream shadow-lg disabled:opacity-60"
        >
          {pending ? "Saving…" : "Save today's report"}
        </button>
        <p className="mt-1 text-center font-tamil text-xs text-muted">இன்றைய அறிக்கையை சேமிக்கவும்</p>
      </div>
    </form>
  );
}

function Card({
  title,
  tamil,
  aside,
  children,
}: {
  title: string;
  tamil: string;
  aside?: string | null;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-[1.75rem] bg-white px-4 py-4 shadow-[var(--shadow)]">
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h2 className="font-display text-2xl leading-tight">
          {title} <span className="font-tamil text-sm font-normal text-clay">{tamil}</span>
        </h2>
        {aside ? <span className="shrink-0 text-xs font-semibold text-muted">{aside}</span> : null}
      </div>
      {children}
    </section>
  );
}

function NumberBox({
  name,
  label,
  placeholder,
  decimal,
  value,
  onChange,
}: {
  name: string;
  label: string;
  placeholder?: string;
  decimal?: boolean;
  value?: string;
  onChange?: (value: string) => void;
}) {
  const controlled = value !== undefined && onChange;
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-semibold text-ink-soft">{label}</span>
      <input
        name={name}
        type="number"
        min={0}
        step={decimal ? "0.1" : "1"}
        inputMode={decimal ? "decimal" : "numeric"}
        placeholder={placeholder}
        {...(controlled ? { value, onChange: (event: React.ChangeEvent<HTMLInputElement>) => onChange(event.target.value) } : {})}
        className={`${fieldClass} text-center`}
      />
    </label>
  );
}
