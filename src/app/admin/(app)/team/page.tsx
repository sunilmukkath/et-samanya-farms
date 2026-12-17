import { createTeamMemberAction, updateTeamMemberAction } from "@/app/admin/actions";
import { canPersistFarmData, listTeam } from "@/db/queries";
import type { TeamMemberRow } from "@/db/schema";
import { formatInr } from "@/lib/accounts";
import { requireOperator, staffEmails } from "@/lib/admin";
import { dayLabel } from "@/lib/farm-day";
import { teamGrantsSignIn, teamStatuses, teamTitles } from "@/lib/team";

export const dynamic = "force-dynamic";

const fieldClass = "tap w-full rounded-2xl border border-line bg-white px-3 text-base text-ink";
const labelClass = "block text-xs font-semibold text-muted";

export default async function TeamPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; saved?: string; open?: string }>;
}) {
  await requireOperator();
  const params = await searchParams;
  const persist = canPersistFarmData();
  const team = persist ? await listTeam() : [];
  const current = team.filter((member) => member.status !== "left");
  const gone = team.filter((member) => member.status === "left");
  const fromSettings = staffEmails().length;

  return (
    <div className="mx-auto max-w-xl px-4 py-5 pb-10">
      <p className="font-tamil text-base text-clay">குழு</p>
      <h1 className="font-display text-4xl leading-tight">Team</h1>
      <p className="mt-1 text-sm text-ink-soft">
        One card for each person. Anyone with a Gmail here can sign in with Google as staff. Mark them as left and
        their sign-in stops at once.
      </p>

      {params.error ? (
        <p className="mt-4 rounded-2xl bg-clay/15 px-4 py-3 text-sm font-semibold text-clay">{params.error}</p>
      ) : params.saved ? (
        <p className="mt-4 rounded-2xl bg-cream px-4 py-3 text-sm font-semibold text-leaf-deep">Saved {params.saved}.</p>
      ) : null}
      {!persist ? (
        <p className="mt-4 rounded-2xl bg-cream px-4 py-3 text-sm">The app needs its database before it can keep team details.</p>
      ) : null}

      <ul className="mt-5 space-y-3">
        {current.length ? (
          current.map((member) => <MemberCard key={member.id} member={member} open={params.open === member.id} />)
        ) : (
          <li className="rounded-3xl border border-line bg-white px-4 py-5 text-sm text-ink-soft">No one on the team yet. Add the first person below.</li>
        )}
      </ul>

      {gone.length ? (
        <details className="mt-4 text-sm">
          <summary className="cursor-pointer font-semibold text-ink-soft">{gone.length} who left</summary>
          <ul className="mt-2 space-y-2">
            {gone.map((member) => (
              <MemberCard key={member.id} member={member} open={params.open === member.id} />
            ))}
          </ul>
        </details>
      ) : null}

      <form action={createTeamMemberAction} className="mt-6 space-y-3 rounded-3xl border border-line bg-white p-4">
        <h2 className="font-display text-2xl">Add a person</h2>
        <MemberFields />
        <button type="submit" className="tap w-full rounded-full bg-leaf-deep text-base font-semibold text-cream">
          Add to the team
        </button>
      </form>

      <p className="mt-4 text-xs text-muted">
        Sunil, Tony and Palani sign in as operators from the app&apos;s code.
        {fromSettings ? ` ${fromSettings} more staff address${fromSettings === 1 ? "" : "es"} come from the Vercel setting STAFF_EMAILS.` : ""}{" "}
        The app keeps no ID numbers or bank details.
      </p>
    </div>
  );
}

function MemberCard({ member, open }: { member: TeamMemberRow; open: boolean }) {
  const signIn = teamGrantsSignIn(member);
  const status = teamStatuses.find((item) => item.value === member.status)?.label ?? "Working";
  return (
    <li className="rounded-3xl border border-line bg-white px-4 py-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-lg font-semibold leading-snug">{member.name}</p>
          <p className="text-sm text-ink-soft">
            {member.title}
            {member.startedOn ? ` · from ${dayLabel(member.startedOn)}` : ""}
          </p>
        </div>
        <span
          className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${
            member.status === "active" ? "bg-leaf-deep text-cream" : member.status === "leave" ? "bg-sun/30" : "bg-cream text-muted"
          }`}
        >
          {status}
        </span>
      </div>
      <p className="mt-1 text-sm text-ink-soft">
        {member.email ? (signIn ? `Signs in as ${member.email}` : `${member.email} · sign-in stopped`) : "No app sign-in"}
        {member.phone ? ` · ${member.phone}` : ""}
      </p>
      {member.monthlyPay != null || member.dailyRate != null ? (
        <p className="text-sm text-ink-soft">
          {member.monthlyPay != null ? `${formatInr(member.monthlyPay * 100)} a month` : ""}
          {member.monthlyPay != null && member.dailyRate != null ? " · " : ""}
          {member.dailyRate != null ? `${formatInr(member.dailyRate * 100)} a day` : ""}
        </p>
      ) : null}
      {member.note ? <p className="mt-1 text-sm">{member.note}</p> : null}
      <details className="mt-2" open={open}>
        <summary className="cursor-pointer text-sm font-semibold text-leaf-deep">Edit</summary>
        <form action={updateTeamMemberAction} className="mt-3 space-y-3">
          <input type="hidden" name="id" value={member.id} />
          <MemberFields member={member} />
          <button type="submit" className="tap w-full rounded-full bg-leaf-deep text-base font-semibold text-cream">
            Save changes
          </button>
        </form>
      </details>
    </li>
  );
}

function MemberFields({ member }: { member?: TeamMemberRow }) {
  return (
    <>
      <input name="name" required maxLength={60} defaultValue={member?.name} placeholder="Name" className={fieldClass} />
      <label className={labelClass}>
        Role
        <select name="title" defaultValue={member?.title ?? "Farm worker"} className={`${fieldClass} mt-1`}>
          {[...new Set([...teamTitles, ...(member?.title ? [member.title] : [])])].map((title) => (
            <option key={title} value={title}>
              {title}
            </option>
          ))}
        </select>
      </label>
      <label className={labelClass}>
        Gmail for signing in (leave empty if they don&apos;t use the app)
        <input name="email" type="email" inputMode="email" autoComplete="off" defaultValue={member?.email ?? ""} placeholder="name@gmail.com" className={`${fieldClass} mt-1`} />
      </label>
      <input name="phone" type="tel" inputMode="tel" defaultValue={member?.phone ?? ""} placeholder="Phone" className={fieldClass} />
      <div className="grid grid-cols-2 gap-2">
        <label className={labelClass}>
          Started on
          <input name="startedOn" type="date" defaultValue={member?.startedOn ?? ""} className={`${fieldClass} mt-1`} />
        </label>
        <label className={labelClass}>
          Status
          <select name="status" defaultValue={member?.status ?? "active"} className={`${fieldClass} mt-1`}>
            {teamStatuses.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
        <label className={labelClass}>
          ₹ a month
          <input name="monthlyPay" type="number" inputMode="numeric" min={0} defaultValue={member?.monthlyPay ?? ""} className={`${fieldClass} mt-1`} />
        </label>
        <label className={labelClass}>
          ₹ a day
          <input name="dailyRate" type="number" inputMode="numeric" min={0} defaultValue={member?.dailyRate ?? ""} className={`${fieldClass} mt-1`} />
        </label>
      </div>
      <textarea
        name="note"
        rows={2}
        maxLength={300}
        defaultValue={member?.note ?? ""}
        placeholder="Note (optional), like lives on the farm"
        className="w-full rounded-2xl border border-line bg-white px-3 py-2 text-base text-ink"
      />
    </>
  );
}
