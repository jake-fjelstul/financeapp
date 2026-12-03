/**
 * Parse a YYYY-MM-DD (or ISO) date string into a local-time Date object
 * without UTC midnight shifting it to the previous day in negative UTC offsets.
 */
export function parseLocalDate(dateValue) {
  if (!dateValue) return null;

  if (dateValue instanceof Date) {
    return isNaN(dateValue.getTime()) ? null : dateValue;
  }

  if (typeof dateValue === "string") {
    const isoDateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateValue.trim());
    if (isoDateOnly) {
      const year = Number(isoDateOnly[1]);
      const month = Number(isoDateOnly[2]) - 1;
      const day = Number(isoDateOnly[3]);
      return new Date(year, month, day);
    }

    const parsed = new Date(dateValue);
    return isNaN(parsed.getTime()) ? null : parsed;
  }

  return null;
}

export function getYearMonthKey(dateValue) {
  const date = parseLocalDate(dateValue);
  if (!date) return null;
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

export function formatLocalDate(dateValue) {
  const date = parseLocalDate(dateValue);
  return date ? date.toLocaleDateString() : "";
}

export function getTodayIsoDate() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}
