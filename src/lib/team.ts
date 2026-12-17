import type { TeamMemberRow, TeamModule, TeamStatus } from "../db/schema.ts";

export const teamTitles = ["Operations Executive", "Supervisor", "Farm worker", "Other"] as const;

export const teamStatuses: { value: TeamStatus; label: string }[] = [
  { value: "active", label: "Working" },
  { value: "leave", label: "On leave" },
  { value: "left", label: "Left" },
];

export const teamModules: { value: TeamModule; label: string }[] = [
  { value: "records", label: "Records and research" },
  { value: "social", label: "Social and visitors" },
];

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Lower-cases and checks an email. Empty means no email; null means it is not a valid address. */
export function normalizeTeamEmail(raw: string | null | undefined): string | "" | null {
  const value = (raw ?? "").trim().toLowerCase();
  if (!value) return "";
  return emailPattern.test(value) && value.length <= 120 ? value : null;
}

export type TeamInput = {
  name: string;
  email: string | null;
  phone: string | null;
  title: string;
  startedOn: string | null;
  status: TeamStatus;
  monthlyPay: number | null;
  dailyRate: number | null;
  modules: TeamModule[];
  note: string | null;
};

function text(value: unknown, max: number) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function money(value: unknown) {
  const raw = text(value, 12).replace(/[,₹\s]/g, "");
  if (!raw) return null;
  const amount = Number(raw);
  return Number.isFinite(amount) && amount >= 0 ? Math.round(amount) : null;
}

/** Reads the Team form. Field values come in as strings, and modules as a list. */
export function parseTeamInput(fields: Record<string, unknown>): { ok: true; data: TeamInput } | { ok: false; error: string } {
  const name = text(fields.name, 60);
  if (!name) return { ok: false, error: "Add a name." };
  const email = normalizeTeamEmail(text(fields.email, 120));
  if (email === null) return { ok: false, error: "That email doesn't look right." };
  const titleRaw = text(fields.title, 40);
  const title = titleRaw || "Farm worker";
  const statusRaw = text(fields.status, 10);
  const status = teamStatuses.some((item) => item.value === statusRaw) ? (statusRaw as TeamStatus) : "active";
  const started = text(fields.startedOn, 10);
  const startedOn = /^\d{4}-\d{2}-\d{2}$/.test(started) ? started : null;
  const rawModules = Array.isArray(fields.modules) ? fields.modules : [];
  const modules = teamModules
    .map((item) => item.value)
    .filter((value) => rawModules.includes(value));
  return {
    ok: true,
    data: {
      name,
      email: email || null,
      phone: text(fields.phone, 20) || null,
      title,
      startedOn,
      status,
      monthlyPay: money(fields.monthlyPay),
      dailyRate: money(fields.dailyRate),
      modules,
      note: text(fields.note, 300) || null,
    },
  };
}

/** Someone on the Team page can sign in as staff while they have an email and haven't left. */
export function teamGrantsSignIn(member: Pick<TeamMemberRow, "email" | "status"> | null | undefined) {
  return Boolean(member?.email) && member?.status !== "left";
}

export function firstName(name: string | null | undefined) {
  const value = (name ?? "").trim();
  return value ? value.split(/\s+/)[0] : "";
}

/**
 * Reads the TEAM_SEED setting, which adds people to the Team list without putting their
 * details in the code. One person per line or per ";", fields split by "|":
 *   Name|email|Title|YYYY-MM-DD
 * Only the name and email are needed. Bad entries are skipped.
 */
export function parseTeamSeed(raw: string | null | undefined): TeamInput[] {
  if (!raw) return [];
  const seen = new Set<string>();
  const people: TeamInput[] = [];
  for (const entry of raw.split(/[;\n]/)) {
    if (!entry.trim()) continue;
    const [name = "", email = "", title = "", startedOn = ""] = entry.split("|");
    const parsed = parseTeamInput({ name, email, title, startedOn, status: "active" });
    if (!parsed.ok || !parsed.data.email || seen.has(parsed.data.email)) continue;
    seen.add(parsed.data.email);
    people.push(parsed.data);
  }
  return people;
}
