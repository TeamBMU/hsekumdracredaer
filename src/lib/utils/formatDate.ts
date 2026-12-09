/**
 * Date helpers. Always formatted in India time so the server and the
 * browser show the same text.
 */
const TIME_ZONE = "Asia/Kolkata";
const LOCALE = "en-IN";

const dateFormatter = new Intl.DateTimeFormat(LOCALE, {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: TIME_ZONE,
});

const dateTimeFormatter = new Intl.DateTimeFormat(LOCALE, {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: TIME_ZONE,
});

const monthFormatter = new Intl.DateTimeFormat(LOCALE, {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

/** "8 Dec 2026" */
export function formatDate(iso: string) {
  return dateFormatter.format(new Date(iso));
}

/** "8 Dec 2026, 10:15 am" */
export function formatDateTime(iso: string) {
  return dateTimeFormatter.format(new Date(iso));
}

/** ISO date -> "2026-12" (month key in India time) */
export function toMonthKey(iso: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    timeZone: TIME_ZONE,
  }).formatToParts(new Date(iso));
  const year = parts.find((p) => p.type === "year")?.value;
  const month = parts.find((p) => p.type === "month")?.value;
  return `${year}-${month}`;
}

/** "2026-12" -> "December 2026" */
export function formatMonthKey(key: string) {
  const [year, month] = key.split("-").map(Number);
  return monthFormatter.format(new Date(Date.UTC(year, month - 1, 1)));
}

/** ISO date -> "2026-12-08" (day key in India time, for date inputs) */
export function toDayKey(iso: string | Date) {
  return new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: TIME_ZONE,
  }).format(typeof iso === "string" ? new Date(iso) : iso);
}
