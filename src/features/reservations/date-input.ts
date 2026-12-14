// Typed date and time for the booking form: staff key digits into a fixed mask, so
// "15122026" fills dd/mm/yyyy as 15/12/2026 and "1930" fills hh:mm as 19:30.

export const DATE_MASK = "dd/mm/yyyy";
export const TIME_MASK = "hh:mm";

/** How many digits a mask holds: 8 for a date, 4 for a time. */
export function maskSize(mask: string): number {
  return mask.replace(/[^a-z]/g, "").length;
}

/**
 * Slots of a fixed mask filled left to right. The separators always stay in place, so
 * deleting only ever removes digits.
 */
export function maskSlots(digits: string, mask: string) {
  let next = 0;
  return [...mask].map((char) => {
    if (!/[a-z]/.test(char)) return { char, kind: "separator" as const };
    const index = next++;
    return index < digits.length
      ? { char: digits[index], kind: "digit" as const, index }
      : { char, kind: "empty" as const, index };
  });
}

/** The digits laid into the mask, separators added only between filled parts. */
export function maskText(digits: string, mask: string): string {
  return maskSlots(digits, mask)
    .map((slot) => (slot.kind === "empty" ? "" : slot.char))
    .join("")
    .replace(/[^0-9]+$/, "");
}

/** Digits of a typed value, capped at what the mask holds. */
export function onlyDigits(text: string, mask: string): string {
  return text.replace(/\D/g, "").slice(0, maskSize(mask));
}

/** ddmmyyyy digits of a date. */
export function dateDigits(value: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(value.getDate())}${pad(value.getMonth() + 1)}${value.getFullYear()}`;
}

/** hhmm digits of a time. */
export function timeDigits(value: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(value.getHours())}${pad(value.getMinutes())}`;
}

/** The local moment typed in (ddmmyyyy, hhmm), or null while incomplete or impossible. */
export function parseDateTime(date: string, time: string): Date | null {
  const d = /^(\d{2})(\d{2})(\d{4})$/.exec(date);
  const t = /^(\d{2})(\d{2})$/.exec(time);
  if (!d || !t) return null;
  const [day, month, year] = [Number(d[1]), Number(d[2]), Number(d[3])];
  const [hour, minute] = [Number(t[1]), Number(t[2])];
  if (hour > 23 || minute > 59) return null;
  const value = new Date(year, month - 1, day, hour, minute);
  // new Date rolls 31/02 over into March; such a date was never valid.
  if (value.getFullYear() !== year || value.getMonth() !== month - 1 || value.getDate() !== day)
    return null;
  return value;
}

/** Why the typed date cannot be used yet, or "" when it is complete and valid. */
export function dateInputError(date: string): string {
  if (!date) return "Nhập ngày khách đến.";
  if (date.length < 8) return "Nhập đủ ngày theo dạng ngày/tháng/năm.";
  return parseDateTime(date, "0000") ? "" : "Ngày này không có trên lịch.";
}

/** Why the typed time cannot be used yet, or "" when it is complete and valid. */
export function timeInputError(time: string): string {
  if (!time) return "Nhập giờ khách đến.";
  if (time.length < 4) return "Nhập đủ giờ theo dạng giờ:phút.";
  return parseDateTime("01012000", time) ? "" : "Giờ không hợp lệ (00:00 – 23:59).";
}
