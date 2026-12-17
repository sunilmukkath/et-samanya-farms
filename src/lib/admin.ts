import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { type FarmRole } from "@/lib/admins";
import { resolveFarmRole, teamMemberFor } from "@/lib/roles";

export { adminEmails, farmRole, isAdminEmail, isFarmEmail, isStaffEmail, staffEmails } from "@/lib/admins";
export type { FarmRole };

export async function getFarmSession() {
  const session = await auth();
  const email = session?.user?.email?.toLowerCase();
  if (!(await resolveFarmRole(email))) return null;
  return session;
}

export async function getAdminSession() {
  return getFarmSession();
}

export async function requireAdmin() {
  const session = await getFarmSession();
  if (!session) redirect("/admin/login");
  return session;
}

export async function requireOperator(denied?: "books") {
  const session = await requireAdmin();
  if ((await resolveFarmRole(session.user?.email)) !== "operator") {
    redirect(denied === "books" ? "/admin/more?denied=books" : "/admin");
  }
  return session;
}

export async function currentRole(): Promise<FarmRole | null> {
  const session = await getFarmSession();
  return resolveFarmRole(session?.user?.email);
}

/** The role of a session already checked with requireAdmin. */
export async function sessionRole(session: { user?: { email?: string | null } | null } | null) {
  return resolveFarmRole(session?.user?.email);
}

/** The first name to greet: the Team page name first, then the Google account name. */
export async function currentFirstName() {
  const session = await getFarmSession();
  const member = await teamMemberFor(session?.user?.email);
  const name = member?.name || session?.user?.name || "";
  const first = name.trim().split(/\s+/)[0] ?? "";
  return first === "Farm" ? "" : first;
}
