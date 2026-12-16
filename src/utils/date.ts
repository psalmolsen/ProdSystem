import { Timestamp } from "firebase/firestore";

/**
 * Returns today's date formatted as YYYY-MM-DD.
 */
export function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Safely parses a Firestore Timestamp, string, or Date into an ISO string.
 */
export function formatTimestamp(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === "string" && val.trim().length > 0) {
    return val;
  }
  if (val instanceof Date) {
    return val.toISOString();
  }
  return new Date().toISOString();
}

/**
 * Validates whether a string is a valid YYYY-MM-DD date.
 */
export function isValidDateString(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const d = parseSafely(dateStr);
  return !isNaN(d.getTime());
}

/**
 * Safely parses any date string across WebKit/Safari and Chrome engines.
 * Standardizes space-separated timestamps and slashes.
 */
export function parseSafely(dateInput: string | Date | number): Date {
  if (dateInput instanceof Date) return dateInput;
  if (typeof dateInput === "number") return new Date(dateInput);
  if (typeof dateInput === "string") {
    const normalized = dateInput.trim().replace(/\s+/, "T").replace(/\//g, "-");
    return new Date(normalized);
  }
  return new Date();
}

/**
 * Adds or subtracts days from a YYYY-MM-DD string safely in local time without timezone shifts.
 */
export function addDaysToIsoDate(isoDateStr: string, days: number): string {
  const parts = isoDateStr.split("-").map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return isoDateStr;
  const [year, month, day] = parts;
  const d = new Date(year, month - 1, day + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const da = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${da}`;
}

