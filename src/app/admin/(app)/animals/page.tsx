import { createAnimalAction, recordAnimalEventAction } from "@/app/admin/actions";
import { canPersistFarmData, listAnimals, listObservations, listTasks } from "@/db/queries";
import { addDays, dayLabel, istDateKey } from "@/lib/farm-day";
import { getRuntimeFarm } from "@/lib/profile";
import { sortTasks } from "@/lib/work";
import Link from "next/link";

export const dynamic = "force-dynamic";

const fieldClass = "tap w-full rounded-2xl border border-line bg-white px-3 text-base text-ink";
const events = [
  { value: "Deworm", label: "Deworming", tamil: "குடற்புழு நீக்கம்" },
  { value: "Vaccine", label: "Vaccine", tamil: "தடுப்பூசி" },
  { value: "Kidding", label: "Kids born", tamil: "குட்டி பிறப்பு" },
  { value: "Sick", label: "Sick", tamil: "நோய்" },
  { value: "Weight", label: "Weight", tamil: "எடை" },
  { value: "Death", label: "Died", tamil: "இறப்பு" },
  { value: "Sold", label: "Sold", tamil: "விற்பனை" },
];

export default async function AnimalsPage() {
  const persist = canPersistFarmData();
  const runtime = await getRuntimeFarm();
  const today = istDateKey();
  const [rows, history, tasks] = persist
    ? await Promise.all([listAnimals(), listObservations({ domain: "animals", limit: 60 }), listTasks(false)])
    : [[], [], []];
  const goatFarm = runtime.defaultAnimalKind === "Goat";
  const title = goatFarm ? "Goats" : "Animals";
  const herd = rows.filter((animal) => animal.status === "active");
  const gone = rows.filter((animal) => animal.status !== "active");
  const females = herd.filter((animal) => animal.sex === "Female").length;
  const males = herd.filter((animal) => animal.sex === "Male").length;
  const yearStart = `${today.slice(0, 4)}-01-01`;
  const kidsThisYear = rows.filter((animal) => animal.bornOn && istDateKey(new Date(animal.bornOn)) >= yearStart).length;
  const records = history.filter((row) => row.details?.animalEvent && !["Check", "Feed"].includes(row.details.animalEvent));
  const lastDeworm = history.find((row) => row.details?.animalEvent === "Deworm");
  const herdJobs = sortTasks(tasks, today).filter((task) => task.domain === "animals");
  const byId = new Map(rows.map((animal) => [animal.id, animal]));

  return (
    <div className="mx-auto max-w-xl px-4 py-5">
      <p className="font-tamil text-base text-clay">{goatFarm ? "ஆடுகள்" : "கால்நடை"}</p>
      <h1 className="font-display text-4xl leading-tight">{title}</h1>

      <section className="mt-4 grid grid-cols-3 gap-2 text-center">
        <Stat label="In the herd" value={herd.length} />
        <Stat label="Kids this year" value={kidsThisYear} />
        <Stat label="Sold or died" value={gone.length} />
      </section>
      {herd.length ? (
        <p className="mt-2 text-sm text-ink-soft">
          {females} female · {males} male{herd.length - females - males ? ` · ${herd.length - females - males} not set` : ""}
          {lastDeworm ? ` · last dewormed ${dayLabel(istDateKey(new Date(lastDeworm.occurredAt)))}` : " · no deworming recorded yet"}
        </p>
      ) : null}

      {herdJobs.length ? (
        <ul className="mt-4 space-y-2">
          {herdJobs.map((task) => (
            <li key={task.id} className={`rounded-3xl px-4 py-3 ${task.overdue ? "bg-sun/25" : "bg-cream"}`}>
              <p className="text-base font-semibold">{task.title}</p>
              <p className="text-sm text-ink-soft">
                {task.dueKey ? `${task.overdue ? "Was due" : "Due"} ${dayLabel(task.dueKey)}` : "No date"}
                {task.note ? ` · ${task.note}` : ""}
              </p>
            </li>
          ))}
        </ul>
      ) : null}

      <form action={recordAnimalEventAction} className="mt-5 space-y-3 rounded-[1.75rem] bg-white px-4 py-4 shadow-[var(--shadow)]">
        <h2 className="font-display text-2xl">Record something</h2>
        <fieldset className="flex flex-wrap gap-2">
          <legend className="sr-only">What happened</legend>
          {events.map((event, i) => (
            <label key={event.value} className="cursor-pointer">
              <input type="radio" name="animalEvent" value={event.value} defaultChecked={i === 0} className="peer sr-only" />
              <span className="admin-chip flex flex-col items-center justify-center leading-tight peer-checked:border-transparent peer-checked:bg-leaf-deep peer-checked:text-cream">
                <span>{event.label}</span>
                <span className="font-tamil text-[10px] font-normal">{event.tamil}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <label className="block">
          <span className="mb-1 block text-sm font-semibold text-ink-soft">Which one</span>
          <select name="animalId" className={fieldClass} defaultValue="">
            <option value="">The whole herd</option>
            {herd.map((animal) => (
              <option key={animal.id} value={animal.id}>
                {animal.name}
                {animal.sex ? ` · ${animal.sex}` : ""}
              </option>
            ))}
          </select>
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-ink-soft">Kids born</span>
            <input name="kidsBorn" type="number" inputMode="numeric" min={0} max={6} placeholder="0" className={fieldClass} />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-ink-soft">Weight kg</span>
            <input name="weightKg" type="number" inputMode="decimal" step="0.1" min={0} placeholder="0" className={fieldClass} />
          </label>
          <label className="col-span-2 block">
            <span className="mb-1 block text-xs font-semibold text-ink-soft">Medicine or vaccine name</span>
            <input name="product" placeholder="e.g. Albendazole, PPR vaccine" className={fieldClass} />
          </label>
          <label className="col-span-2 block">
            <span className="mb-1 block text-xs font-semibold text-ink-soft">Next dose due (adds a reminder)</span>
            <input name="nextDueOn" type="date" min={today} defaultValue={addDays(today, 90)} className={fieldClass} />
          </label>
        </div>
        <input name="note" placeholder="Note (optional)" className={fieldClass} />
        <button type="submit" className="tap w-full rounded-full bg-leaf-deep text-base font-semibold text-cream">
          Save the record
        </button>
        <p className="text-xs text-muted">
          Kids born join the herd. Died or sold takes that animal off the herd. The next dose date goes on the{" "}
          <Link href="/admin/tasks" className="font-semibold text-leaf-deep">
            work list
          </Link>
          . Leave the date empty for anything that needs no reminder.
        </p>
      </form>

      {records.length ? (
        <section className="mt-6">
          <h2 className="font-display text-2xl">Recent records</h2>
          <ul className="mt-2 space-y-2">
            {records.slice(0, 12).map((row) => (
              <li key={row.id} className="rounded-2xl border border-line bg-white px-4 py-2 text-sm">
                <span className="font-semibold">{row.details?.animalEvent}</span>
                {row.animalId && byId.get(row.animalId) ? ` · ${byId.get(row.animalId)?.name}` : " · herd"}
                {row.details?.kidsBorn ? ` · ${row.details.kidsBorn} kids` : ""}
                {row.details?.product ? ` · ${row.details.product}` : ""}
                {row.details?.weightKg ? ` · ${row.details.weightKg} kg` : ""}
                <span className="text-muted"> · {dayLabel(istDateKey(new Date(row.occurredAt)))}</span>
                {row.note ? <span className="block text-ink-soft">{row.note}</span> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <form action={createAnimalAction} className="mt-6 grid grid-cols-2 gap-3 rounded-3xl border border-line bg-white p-4">
        <h2 className="col-span-2 font-display text-2xl">Add {goatFarm ? "goats" : "animals"}</h2>
        <input name="name" required placeholder="Name or tag, e.g. Lakshmi or G" className={`${fieldClass} col-span-2`} />
        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-ink-soft">How many</span>
          <input name="count" type="number" inputMode="numeric" min={1} max={60} defaultValue={1} className={fieldClass} />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-ink-soft">Sex</span>
          <select name="sex" className={fieldClass} defaultValue="">
            <option value="">Not set</option>
            <option>Female</option>
            <option>Male</option>
          </select>
        </label>
        <input name="species" defaultValue={runtime.defaultAnimalKind} className={fieldClass} aria-label="Kind" />
        <input name="tag" placeholder="Ear tag" className={fieldClass} />
        <button type="submit" className="tap col-span-2 rounded-full bg-leaf-deep text-base font-semibold text-cream">
          Add to the herd
        </button>
        <p className="col-span-2 text-xs text-muted">
          Adding more than one numbers them: G-01, G-02 and so on, with the same number as the ear tag.
        </p>
      </form>

      <section className="mt-6">
        <h2 className="font-display text-2xl">The herd</h2>
        <ul className="mt-2 space-y-2">
          {herd.length === 0 ? (
            <li className="rounded-3xl border border-line bg-white px-4 py-5 text-sm text-ink-soft">
              No {goatFarm ? "goats" : "animals"} yet. Add them above.
            </li>
          ) : (
            herd.map((animal) => (
              <li key={animal.id} className="flex items-center justify-between rounded-2xl border border-line bg-white px-4 py-2">
                <span className="text-base font-semibold">{animal.name}</span>
                <span className="text-sm text-ink-soft">
                  {[animal.sex, animal.tag && animal.tag !== animal.name ? animal.tag : null, animal.bornOn ? `born ${dayLabel(istDateKey(new Date(animal.bornOn)))}` : null]
                    .filter(Boolean)
                    .join(" · ") || animal.species}
                </span>
              </li>
            ))
          )}
        </ul>
        {gone.length ? (
          <details className="mt-3 text-sm">
            <summary className="cursor-pointer font-semibold text-ink-soft">{gone.length} sold or died</summary>
            <ul className="mt-2 space-y-1">
              {gone.map((animal) => (
                <li key={animal.id} className="rounded-2xl bg-cream px-3 py-2">
                  {animal.name} · {animal.status}
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </section>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-3xl bg-white px-2 py-3 shadow-[var(--shadow)]">
      <p className="font-display text-3xl leading-none">{value}</p>
      <p className="mt-1 text-xs font-semibold text-muted">{label}</p>
    </div>
  );
}
