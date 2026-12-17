/** Farm days run on India time, whatever the server's clock says. */
const TZ = "Asia/Kolkata";

export function istDateKey(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** The instant an India-time day starts. */
export function istDayStart(key: string): Date {
  return new Date(`${key}T00:00:00+05:30`);
}

export function addDays(key: string, days: number): string {
  const date = istDayStart(key);
  return istDateKey(new Date(date.getTime() + days * 24 * 60 * 60 * 1000 + 6 * 60 * 60 * 1000));
}

/** Monday of the week that holds this day. */
export function weekStartKey(key: string): string {
  const weekday = istDayStart(key).getUTCDay(); // IST midnight is 18:30 UTC the day before
  const istWeekday = (weekday + 1) % 7; // 0 = Sunday in India time
  const back = istWeekday === 0 ? 6 : istWeekday - 1;
  return addDays(key, -back);
}

export function dayLabel(key: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: TZ,
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(istDayStart(key));
}

export function isValidDateKey(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(istDayStart(value).getTime());
}
