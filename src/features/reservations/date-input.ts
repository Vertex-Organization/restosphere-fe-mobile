// Typed date and time for the booking form: staff key in digits only and the separators
// appear as they go, so "15122026" reads 15/12/2026 and "1930" reads 19:30.

/** dd/mm/yyyy from typed digits. A first digit that cannot start a day or month gets a 0. */
export function formatDateDigits(text: string): string {
  let digits = text.replace(/\D/g, "");
  if (/^[4-9]/.test(digits)) digits = `0${digits}`;
  if (/^\d{2}[2-9]/.test(digits)) digits = `${digits.slice(0, 2)}0${digits.slice(2)}`;
  digits = digits.slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

/** hh:mm from typed digits. A first digit above 2 is an hour on its own: "9" reads 09. */
export function formatTimeDigits(text: string): string {
  let digits = text.replace(/\D/g, "");
  if (/^[3-9]/.test(digits)) digits = `0${digits}`;
  digits = digits.slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}:${digits.slice(2)}`;
}

export function dateText(value: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(value.getDate())}/${pad(value.getMonth() + 1)}/${value.getFullYear()}`;
}

export function timeText(value: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(value.getHours())}:${pad(value.getMinutes())}`;
}

/** The local moment typed in, or null while either part is incomplete or impossible. */
export function parseDateTime(date: string, time: string): Date | null {
  const d = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(date);
  const t = /^(\d{2}):(\d{2})$/.exec(time);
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
  if (!/^\d{2}\/\d{2}\/\d{4}$/.test(date)) return "Nhập đủ ngày theo dạng ngày/tháng/năm.";
  return parseDateTime(date, "00:00") ? "" : "Ngày này không có trên lịch.";
}

/** Why the typed time cannot be used yet, or "" when it is complete and valid. */
export function timeInputError(time: string): string {
  if (!time) return "Nhập giờ khách đến.";
  if (!/^\d{2}:\d{2}$/.test(time)) return "Nhập đủ giờ theo dạng giờ:phút.";
  return parseDateTime("01/01/2000", time) ? "" : "Giờ không hợp lệ (00:00 – 23:59).";
}
