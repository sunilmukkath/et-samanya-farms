import { cache } from "react";
import { farmRole, type FarmRole } from "@/lib/admins";
import { teamGrantsSignIn } from "@/lib/team";
import type { TeamMemberRow } from "@/db/schema";

/** The Team page card for this email, if there is one. Read once per request. */
export const teamMemberFor = cache(async (email: string | null | undefined): Promise<TeamMemberRow | null> => {
  const value = email?.trim().toLowerCase();
  if (!value) return null;
  try {
    const { findTeamMemberByEmail } = await import("@/db/queries");
    return await findTeamMemberByEmail(value);
  } catch {
    // No database here, or it is down. Code and Vercel settings still decide.
    return null;
  }
});

/**
 * Operators come from code and ADMIN_EMAILS, and staff from STAFF_EMAILS, as before.
 * Anyone else counts as staff while the Team page lists their email and they haven't left.
 */
export const resolveFarmRole = cache(async (email: string | null | undefined): Promise<FarmRole | null> => {
  const fromSettings = farmRole(email);
  if (fromSettings) return fromSettings;
  const member = await teamMemberFor(email);
  return teamGrantsSignIn(member) ? "staff" : null;
});
