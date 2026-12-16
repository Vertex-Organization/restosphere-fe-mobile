import { isReceptionist } from "../auth/roles";
import { STATUS_LABELS } from "./labels";
import type { Role } from "../auth/types";
import type { RestaurantTable } from "../tables/types";
import { addMinutes, dayKey, lateMinutes } from "../../utils/dates";
import { normalizeSearch } from "../../utils/search";
import type {
  PreorderItem,
  PreorderStatus,
  ReceptionState,
  Reservation,
  ReservationAction,
  ReservationInput,
  ReservationSettings,
  RuleResult,
} from "./types";

const PREORDER_STATE: Record<PreorderStatus, { label: string; tone: "neutral" | "warning" | "success" | "danger" }> = {
  WAITING: { label: "Chờ làm", tone: "neutral" },
  PREPARING: { label: "Đang làm", tone: "warning" },
  READY: { label: "Đã xong", tone: "success" },
  REJECTED: { label: "Bếp từ chối", tone: "danger" },
  CANCELLED: { label: "Đã hủy", tone: "danger" },
};

/** One line per preorder dish with the kitchen's state; old data without a state counts as waiting. */
export function preorderLines(
  items: readonly PreorderItem[] | undefined,
  menu: readonly { id: string; name: string }[],
) {
  return (items ?? []).map((p) => {
    const state = PREORDER_STATE[p.status ?? "WAITING"];
    const reason = p.status === "REJECTED" && p.rejectionReason ? `: ${p.rejectionReason}` : "";
    return {
      text: `${menu.find((m) => m.id === p.menuItemId)?.name ?? "Món không còn bán"} x ${p.quantity}`,
      label: `${state.label}${reason}`,
      tone: state.tone,
    };
  });
}

/** A dish the kitchen refused: reception should phone the guest. */
export const needsGuestCall = (items: readonly PreorderItem[] | undefined) =>
  (items ?? []).some((p) => p.status === "REJECTED");

export const DEFAULT_SETTINGS: ReservationSettings = { bufferMinutes: 15, noShowMinutes: 30 };
const yes: RuleResult = { ok: true };
const no = (reason: string): RuleResult => ({ ok: false, reason });
export const holdsTable = (r: Reservation) => ["CONFIRMED", "ARRIVED", "SEATED"].includes(r.status);
export const reservationTableIds = (r: ReservationInput) =>
  r.tableIds?.length ? r.tableIds : r.tableId ? [r.tableId] : [];
export const endsAt = (r: ReservationInput) => addMinutes(r.startsAt, r.duration);
export const heldRange = (r: Reservation) => ({
  ...r,
  startsAt: r.handedOverAt ?? r.arrivedAt ?? r.startsAt,
});

const phoneKey = (raw: string) => {
  const phone = raw.replace(/[\s().-]/g, "");
  return phone.startsWith("+84") ? `0${phone.slice(3)}` : phone;
};
const GUEST_CHANGE_PREFIX = "Khách đổi:";
export interface GuestChange {
  at: string;
  /** Each change on its own, e.g. "19:00 16/12/2026 → 20:00 16/12/2026" or "4 → 6 khách". */
  changes: string[];
}
/** Changes the guest made themselves on the website (after an emailed code), newest first. */
export function guestChanges(r: Pick<Reservation, "history">): GuestChange[] {
  return r.history
    .filter(
      (event) =>
        event.action === "guest-change" ||
        (!event.action && event.text.startsWith(GUEST_CHANGE_PREFIX)),
    )
    .map((event) => ({
      at: event.at,
      changes: event.text
        .replace(GUEST_CHANGE_PREFIX, "")
        .split(" · ")
        .map((part) => part.trim())
        .filter(Boolean)
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1)),
    }))
    .sort((a, b) => b.at.localeCompare(a.at));
}
export interface ChangedValue {
  /** What it was before the guest's first change. */
  from: string;
}
/** Which fields the guest changed, across all their changes, keyed for the detail rows. */
export interface GuestChangeSummary {
  count: number;
  lastAt: string;
  time?: ChangedValue;
  date?: ChangedValue;
  guests?: ChangedValue;
  area?: ChangedValue;
  name?: ChangedValue;
  note: boolean;
  email: boolean;
  dishes: boolean;
  /** Anything the rows above cannot show. */
  other: string[];
}
export function summarizeGuestChanges(r: Pick<Reservation, "history">): GuestChangeSummary | null {
  const all = guestChanges(r);
  if (!all.length) return null;
  const summary: GuestChangeSummary = {
    count: all.length,
    lastAt: all[0].at,
    note: false,
    email: false,
    dishes: false,
    other: [],
  };
  // Oldest first, so each field keeps the value it had before the guest touched it.
  for (const change of all.slice().reverse()) {
    for (const line of change.changes) {
      const text = line.toLowerCase();
      const slot =
        /^(\d{2}:\d{2}) (\d{2}\/\d{2}\/\d{4}) → (\d{2}:\d{2}) (\d{2}\/\d{2}\/\d{4})$/.exec(line);
      const guests = /^(\d+) → \d+ khách$/.exec(text);
      const area = /^khu (.+) → .+$/.exec(line.replace(/^Khu/, "khu"));
      const name = /^tên (.+) → .+$/.exec(line.replace(/^Tên/, "tên"));
      if (slot) {
        if (slot[1] !== slot[3]) summary.time ??= { from: slot[1] };
        if (slot[2] !== slot[4]) summary.date ??= { from: slot[2] };
      } else if (guests) summary.guests ??= { from: guests[1] };
      else if (area) summary.area ??= { from: area[1] };
      else if (name) summary.name ??= { from: name[1] };
      else if (text === "ghi chú mới") summary.note = true;
      else if (text === "email mới") summary.email = true;
      else if (text.startsWith("món:")) summary.dishes = true;
      else if (!summary.other.includes(line)) summary.other.push(line);
    }
  }
  return summary;
}
/** Other live bookings on the same phone whose time overlaps; a warning only, never a block. */
export function samePhoneOverlaps(
  state: Pick<ReceptionState, "reservations">,
  input: Pick<ReservationInput, "customer" | "startsAt" | "duration">,
  excludeId?: string,
): Reservation[] {
  const key = phoneKey(input.customer.phone);
  if (!key) return [];
  return state.reservations.filter(
    (r) =>
      r.id !== excludeId &&
      ["PENDING", "CONFIRMED", "ARRIVED"].includes(r.status) &&
      phoneKey(r.customer.phone) === key &&
      hasTimeConflict(r, input, 0),
  );
}
export function hasTimeConflict(
  a: Pick<ReservationInput, "startsAt" | "duration">,
  b: Pick<ReservationInput, "startsAt" | "duration">,
  buffer = DEFAULT_SETTINGS.bufferMinutes,
): boolean {
  const aStart = new Date(a.startsAt).getTime(),
    bStart = new Date(b.startsAt).getTime();
  return (
    aStart < bStart + (b.duration + buffer) * 60_000 &&
    bStart < aStart + (a.duration + buffer) * 60_000
  );
}

/** One sitting, as the server counts it when a table with guests can take a booking. */
export const SITTING_MINUTES = 120;

export function isTableAvailableForTimeRange(
  state: ReceptionState,
  table: RestaurantTable,
  input: ReservationInput,
  excludeId?: string,
  now = new Date(),
): RuleResult {
  const buffer = state.settings.bufferMinutes;
  if (state.areas.find((a) => a.id === table.areaId)?.active === false)
    return no("Khu vực đang ngừng nhận bàn mới.");
  if (table.status === "OUT_OF_SERVICE") return no(`Bàn ${table.code} đang tạm ngưng sử dụng.`);
  if (input.guests > table.capacity)
    return no(`Bàn ${table.code} chỉ phục vụ tối đa ${table.capacity} khách.`);
  if (input.areaId && input.areaId !== table.areaId)
    return no(`Bàn ${table.code} không thuộc khu vực yêu cầu.`);
  const conflicts = state.reservations.filter(
    (r) => r.id !== excludeId && reservationTableIds(r).includes(table.id) && holdsTable(r),
  );
  if (conflicts.some((r) => hasTimeConflict(heldRange(r), input, buffer)))
    return no(
      `Bàn ${table.code} đã có lịch khác trùng khung giờ (tính cả ${buffer} phút dọn bàn).`,
    );
  // Guests sitting now (or a table still being cleaned) only block bookings that start
  // within one sitting plus the buffer from now, as the server's table check does; a
  // booking for later tonight or tomorrow can still take the table.
  if (table.status === "OCCUPIED" || table.status === "CLEANING") {
    const freeAt = now.getTime() + (SITTING_MINUTES + buffer) * 60_000;
    if (new Date(input.startsAt).getTime() < freeAt)
      return no(
        table.status === "CLEANING"
          ? `Bàn ${table.code} đang dọn, chưa nhận lịch trong ${SITTING_MINUTES} phút tới.`
          : `Bàn ${table.code} đang có khách, chưa nhận lịch trong ${SITTING_MINUTES} phút tới.`,
      );
  }
  return yes;
}
export function canAssignTable(
  state: ReceptionState,
  r: Reservation,
  tableId: string,
  now = new Date(),
): RuleResult {
  if (r.status !== "CONFIRMED" || r.arrivedAt)
    return no("Chỉ gán hoặc đổi bàn cho lịch đã xác nhận khi khách chưa đến.");
  const table = state.tables.find((t) => t.id === tableId);
  if (!table) return no("Không tìm thấy bàn.");
  return isTableAvailableForTimeRange(state, table, r, r.id, now);
}
export function canAssignTables(
  state: ReceptionState,
  r: Reservation,
  ids: string[],
  now = new Date(),
): RuleResult {
  const guests = r.guests;
  if (!ids.length) return no("Chọn ít nhất một bàn.");
  if (new Set(ids).size !== ids.length || ids.length > guests)
    return no("Mỗi bàn cần ít nhất một khách.");
  let capacity = 0;
  for (const id of ids) {
    const check = canAssignTable(state, { ...r, guests: 1 }, id, now);
    if (!check.ok) return check;
    capacity += state.tables.find((t) => t.id === id)!.capacity;
  }
  return capacity >= guests ? yes : no("Tổng sức chứa chưa đủ cho số khách.");
}
export function getAvailableTables(
  state: ReceptionState,
  input: ReservationInput,
  excludeId?: string,
  now = new Date(),
) {
  return state.tables
    .filter((t) => isTableAvailableForTimeRange(state, t, input, excludeId, now).ok)
    .sort((a, b) => a.capacity - b.capacity);
}
/** Mirrors the server's auto-assign: smallest fitting table, else fewest free tables of one area. */
export function suggestTables(
  state: ReceptionState,
  input: ReservationInput,
  excludeId?: string,
  now = new Date(),
): RestaurantTable[] {
  const free = getAvailableTables(state, { ...input, guests: 1 }, excludeId, now);
  const single = free.find((t) => t.capacity >= input.guests);
  if (single) return [single];
  let best: RestaurantTable[] = [];
  let bestSpare = Infinity;
  for (const areaId of new Set(free.map((t) => t.areaId))) {
    const picked: RestaurantTable[] = [];
    let seats = 0;
    for (const t of free.filter((t) => t.areaId === areaId).reverse()) {
      if (seats >= input.guests) break;
      picked.push(t);
      seats += t.capacity;
    }
    const spare = seats - input.guests;
    if (spare < 0) continue;
    if (
      !best.length ||
      picked.length < best.length ||
      (picked.length === best.length && spare < bestSpare)
    ) {
      best = picked;
      bestSpare = spare;
    }
  }
  return best;
}
export const tableCodes = (tables: readonly RestaurantTable[], ids: string[]) =>
  ids.map((id) => tables.find((t) => t.id === id)?.code ?? "—").join(" + ");
/** A web preorder whose deposit is asked for only when reception approves it (confirm). */
export const needsDepositApproval = (r: Reservation) =>
  r.status === "PENDING" && !!r.deposit && !r.deposit.paidAt && !r.deposit.dueAt;
export const depositApprovalText = (r: Reservation, table?: string | null) =>
  `Duyệt ${r.code}, giữ bàn ${table || "phù hợp"} và gửi email link cọc ` +
  `${(r.deposit?.amount ?? 0).toLocaleString("vi-VN")}đ cho khách? ` +
  "Lịch tự xác nhận khi khách chuyển đủ cọc.";
/** PENDING reads "Chờ cọc" once the deposit was asked for; the server status stays PENDING. */
export const statusLabelOf = (r: Reservation) =>
  awaitingDepositPayment(r) ? "Chờ cọc" : STATUS_LABELS[r.status];
/** Received so far; an older server without `received` means the whole amount once paid. */
export const depositReceived = (r: Reservation) =>
  r.deposit?.received ?? (r.deposit?.paidAt ? r.deposit.amount : 0);
/** Still owed; an older server without `shortfall` owes nothing once paid. */
export const depositShortfall = (r: Reservation) =>
  r.deposit?.shortfall ?? (r.deposit && !r.deposit.paidAt ? r.deposit.amount : 0);
/**
 * A confirmed booking whose added preorder dishes still owe a top-up deposit. It stays confirmed;
 * reception collects the rest by payOS link or cash, otherwise the dishes go on the bill.
 */
export const owesDepositTopUp = (r: Reservation) =>
  r.status === "CONFIRMED" && !!r.deposit && depositShortfall(r) > 0;
/** Approved (or a phone booking) and waiting for the guest's money: confirming is blocked. */
export const awaitingDepositPayment = (r: Reservation) =>
  r.status === "PENDING" && !!r.deposit && !r.deposit.paidAt && !!r.deposit.dueAt;
export function canConfirmReservation(
  state: ReceptionState,
  r: Reservation,
  now = new Date(),
): RuleResult {
  if (r.status !== "PENDING") return no("Chỉ xác nhận lịch đang chờ xác nhận.");
  if (endsAt(r).getTime() <= now.getTime())
    return no("Khung giờ này đã kết thúc. Hãy chỉnh sửa giờ hẹn hoặc từ chối yêu cầu.");
  const ids = reservationTableIds(r);
  if (ids.length) return canAssignTables(state, { ...r, status: "CONFIRMED" }, ids, now);
  if (!suggestTables(state, r, r.id, now).length)
    return no("Không có bàn hoặc nhóm bàn cùng khu đủ chỗ trong khung giờ yêu cầu.");
  return yes;
}
export function canCheckIn(r: Reservation, now = new Date(), earlyMinutes = 60): RuleResult {
  if (r.status !== "CONFIRMED" || r.arrivedAt)
    return no(r.arrivedAt ? "Đã ghi nhận khách đến trước đó." : "Chỉ đón khách với lịch đã xác nhận.");
  return now < addMinutes(r.startsAt, -earlyMinutes)
    ? no(`Chỉ đón khách sớm tối đa ${earlyMinutes} phút trước giờ hẹn.`)
    : yes;
}
const hhmm = (m: number) =>
  `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const WEEKDAY_NAMES = ["Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy", "Chủ Nhật"];
type Shift = { open: number; close: number; day?: number } | { closed: true; day: number };
const isoDay = (d: Date) => (d.getDay() === 0 ? 7 : d.getDay());
/** The shift that opens on this weekday; undefined = no hours configured. */
function shiftOn(day: number, settings?: ReservationSettings): Shift | undefined {
  const weekly = settings?.weeklyHours?.find((d) => d.dayOfWeek === day);
  if (weekly)
    return weekly.open && weekly.openMinutes != null && weekly.closeMinutes != null
      ? { open: weekly.openMinutes, close: weekly.closeMinutes, day }
      : { closed: true, day };
  const open = settings?.openMinutes,
    close = settings?.closeMinutes;
  return open == null || close == null ? undefined : { open, close };
}
/**
 * The shift an arrival at `at` falls in: last night's while it runs past midnight, else the one
 * opening that day. `minutes` is counted from that shift's midnight (past 1440 after midnight).
 */
function shiftAt(at: Date, settings?: ReservationSettings) {
  let minutes = at.getHours() * 60 + at.getMinutes();
  const today = isoDay(at);
  const lastNight = shiftOn(today === 1 ? 7 : today - 1, settings);
  if (lastNight && !("closed" in lastNight) && minutes + 1440 < lastNight.close)
    return { shift: lastNight as Shift, minutes: minutes + 1440 };
  const shift = shiftOn(today, settings);
  return shift && { shift, minutes };
}
// Uses device local time; the server re-checks with the restaurant timezone.
export function openingHoursError(
  startsAt: string,
  duration: number,
  settings?: ReservationSettings,
  walkIn = false,
): string | undefined {
  const found = shiftAt(new Date(startsAt), settings);
  if (!found) return;
  const { shift, minutes: m } = found;
  if ("closed" in shift)
    return `Nhà hàng nghỉ vào ${WEEKDAY_NAMES[shift.day - 1]} hằng tuần, chọn ngày khác.`;
  if (m < shift.open || (walkIn ? m + 1 : m + duration) > shift.close)
    return `Nhà hàng mở ${hhmm(shift.open)}–${hhmm(shift.close)}; giờ đến + thời lượng phải nằm trong giờ mở cửa.`;
  const last = shift.close - SITTING_MINUTES;
  if (!walkIn && m > last) return `Giờ đến muộn nhất là ${hhmm(last)}, giống đặt bàn trên web.`;
}
/**
 * Latest bookable arrival, in minutes from the opening day's midnight: one sitting before closing,
 * like a web booking (21:30 when closing 23:30). With `day`, that day's own hours.
 */
export function lastArrivalMinutes(settings?: ReservationSettings, day?: Date): number | undefined {
  const shift = day ? shiftOn(isoDay(day), settings) : shiftOn(0, settings);
  if (!shift || "closed" in shift) return;
  return shift.close - SITTING_MINUTES;
}
/** Hours a booking can start in (opening hour to the last arrival) on `day`, for the time wheel. */
export function bookingHours(settings?: ReservationSettings, day?: Date): number[] | undefined {
  const shift = day ? shiftOn(isoDay(day), settings) : shiftOn(0, settings);
  if (!shift || "closed" in shift) return;
  const last = shift.close - SITTING_MINUTES;
  if (last < shift.open) return;
  const hours: number[] = [];
  for (let h = Math.floor(shift.open / 60); h <= Math.floor(last / 60); h++) hours.push(h % 24);
  return hours;
}
export function canMarkNoShow(
  r: Reservation,
  now = new Date(),
  noShowMinutes = DEFAULT_SETTINGS.noShowMinutes,
): RuleResult {
  if (r.status !== "CONFIRMED" || r.arrivedAt)
    return no("Chỉ đánh dấu không đến khi lịch đã xác nhận và khách chưa đến.");
  return lateMinutes(r, now) >= noShowMinutes
    ? yes
    : no(`Cần chờ ít nhất ${noShowMinutes} phút sau giờ hẹn.`);
}
export function getReservationActions(
  r: Reservation,
  now = new Date(),
  role: Role = "RECEPTIONIST",
  noShowMinutes = DEFAULT_SETTINGS.noShowMinutes,
): ReservationAction[] {
  if (!isReceptionist(role)) return [];
  switch (r.status) {
    case "PENDING":
      // A received deposit cannot be refused; reception seats the guest or asks a manager.
      return r.deposit?.paidAt
        ? ["confirm", "edit", "cancel"]
        : ["confirm", "reject", "edit", "cancel"];
    case "CONFIRMED":
      if (r.arrivedAt) return [];
      return [
        "check-in",
        "edit",
        "cancel",
        ...(canMarkNoShow(r, now, noShowMinutes).ok ? ["no-show" as const] : []),
      ];
    default:
      return [];
  }
}
// Mirrors the backend: Vietnamese 0…/+84… numbers or any international +… number.
export function isValidPhone(raw: string): boolean {
  const phone = raw.replace(/[\s().-]/g, "");
  return /^(?:\+84|0)\d{9,10}$/.test(phone) || /^\+[1-9]\d{7,14}$/.test(phone);
}
export const dayMonthYear = (isoDate: string) => isoDate.split("-").reverse().join("/");
export const bookingWindowMessage = (lastDate: string) =>
  `Chỉ nhận đặt bàn đến hết ngày ${dayMonthYear(lastDate)}.`;
export function bookingDay(value: string | Date, settings?: ReservationSettings): string {
  if (!settings?.timezone) return dayKey(value);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: settings.timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(value));
  const get = (type: string) => parts.find((part) => part.type === type)!.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}
export const closedDayOn = (day: string, settings?: ReservationSettings) =>
  settings?.closedDays?.find((d) => d.startDate <= day && day <= d.endDate);
export const closedDayMessage = (day: string, reason: string) =>
  `Nhà hàng nghỉ ngày ${dayMonthYear(day)}${reason ? ` (${reason})` : ""}, vui lòng chọn ngày khác.`;
/** End of the last bookable day, for date pickers; undefined while settings are unknown. */
export function lastBookableDay(settings?: ReservationSettings): Date | undefined {
  if (!settings?.lastBookableDate) return undefined;
  return new Date(`${settings.lastBookableDate}T23:59:59`);
}
export function validateReservationInput(
  input: ReservationInput,
  now: Date,
  isNew = true,
  walkIn = false,
  settings?: ReservationSettings,
): Record<string, string> {
  const errors: Record<string, string> = {};
  if (
    input.email !== undefined &&
    (typeof input.email !== "string" ||
      (input.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email)))
  )
    errors.email = "Email không hợp lệ.";
  if (
    input.occasion !== undefined &&
    (typeof input.occasion !== "string" || input.occasion.length > 200)
  )
    errors.occasion = "Dịp đặc biệt không hợp lệ.";
  if (
    input.preorder !== undefined &&
    (!Array.isArray(input.preorder) ||
      input.preorder.some(
        (p) =>
          !p ||
          typeof p.menuItemId !== "string" ||
          !p.menuItemId.trim() ||
          !Number.isInteger(p.quantity) ||
          p.quantity < 1 ||
          p.quantity > 99 ||
          (p.note !== undefined && (typeof p.note !== "string" || p.note.length > 300)),
      ))
  )
    errors.preorder = "Món đặt trước không hợp lệ.";
  if (!walkIn && !input.customer.name.trim()) errors.name = "Nhập tên khách.";
  if (input.customer.phone && !isValidPhone(input.customer.phone))
    errors.phone = "Nhập số điện thoại hợp lệ (0…, +84… hoặc số quốc tế +…).";
  if (!Number.isInteger(input.guests) || input.guests < 1)
    errors.guests = "Số khách phải là số nguyên lớn hơn 0.";
  else if (input.guests > 200) errors.guests = "Tối đa 200 khách mỗi lịch.";
  if (!Number.isInteger(input.duration) || input.duration < 15 || input.duration > 480)
    errors.duration = "Thời lượng từ 15 đến 480 phút.";
  if (!Number.isFinite(new Date(input.startsAt).getTime()))
    errors.startsAt = "Ngày giờ không hợp lệ.";
  else if (isNew && !walkIn && new Date(input.startsAt) < now)
    errors.startsAt = "Không tạo lịch mới trong quá khứ.";
  else if (
    isNew &&
    settings?.lastBookableDate &&
    bookingDay(input.startsAt, settings) > settings.lastBookableDate
  )
    errors.startsAt = bookingWindowMessage(settings.lastBookableDate);
  else if (closedDayOn(bookingDay(input.startsAt, settings), settings))
    errors.startsAt = closedDayMessage(
      bookingDay(input.startsAt, settings),
      closedDayOn(bookingDay(input.startsAt, settings), settings)!.reason,
    );
  else {
    const hours = openingHoursError(
      input.startsAt,
      errors.duration ? 0 : input.duration,
      settings,
      walkIn,
    );
    if (hours) errors.startsAt = hours;
  }
  return errors;
}
export function matchesReservation(r: Reservation, query: string): boolean {
  return normalizeSearch(`${r.customer.name} ${r.customer.phone} ${r.code}`).includes(
    normalizeSearch(query),
  );
}
export function selectReservations(state: ReceptionState, day: string, query = "", status = "") {
  return state.reservations
    .filter(
      (r) =>
        dayKey(r.startsAt) === day &&
        (!status || r.status === status) &&
        matchesReservation(r, query),
    )
    .sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime());
}
/** When the booking was made: its first history entry, else its start time. */
const bookedAt = (r: Reservation) => new Date(r.history[0]?.at ?? r.startsAt).getTime();
/** Every booking still waiting for reception (past days included), the one waiting longest first. */
export function pendingQueue(state: ReceptionState) {
  return state.reservations
    .filter((r) => r.status === "PENDING")
    .sort((a, b) => bookedAt(a) - bookedAt(b) || a.startsAt.localeCompare(b.startsAt));
}
/** Confirmed guests still expected today, the soonest (or latest overdue) first. */
export function arrivalQueue(state: ReceptionState, now = new Date()) {
  const today = dayKey(now);
  return state.reservations
    .filter((r) => r.status === "CONFIRMED" && !r.arrivedAt && dayKey(r.startsAt) === today)
    .sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime());
}
/** Cancellations the system makes on the restaurant's side, not the guest's. */
const SYSTEM_CANCEL_REASONS = ["Quá giờ chưa xác nhận", "Quá hạn chuyển tiền cọc"];
const CLOSING_ACTIONS: Partial<Record<Reservation["status"], string>> = {
  CANCELLED: "cancel",
  REJECTED: "reject",
  NO_SHOW: "no-show",
};
/** When a cancelled, rejected or no-show booking was closed, and the reason typed with it. */
export function closedEvent(r: Reservation): { at: string; reason?: string } | null {
  const action = CLOSING_ACTIONS[r.status];
  if (!action) return null;
  const entry = [...r.history].reverse().find((h) => h.action === action);
  if (!entry) return null;
  // History reads "<label>: <reason>"; a bare label has no reason.
  const split = entry.text.indexOf(": ");
  return { at: entry.at, reason: split >= 0 ? entry.text.slice(split + 2) : undefined };
}
/** A cancelled booking the guest called off themselves (not staff, not the system). */
export function cancelledByGuest(r: Reservation): boolean {
  if (r.status !== "CANCELLED") return false;
  const cancel = [...r.history].reverse().find((h) => h.action === "cancel");
  return (
    cancel?.byStaff === false &&
    !SYSTEM_CANCEL_REASONS.some((reason) => cancel.text.includes(reason))
  );
}
export type BookingFilter =
  | "ALL"
  | "PENDING"
  | "CONFIRMED"
  | "IN"
  | "DONE"
  | "GUEST_CANCELLED"
  | "RESTAURANT_CANCELLED"
  | "NO_SHOW";
export const BOOKING_FILTERS: { key: BookingFilter; label: string }[] = [
  { key: "ALL", label: "Tất cả" },
  { key: "PENDING", label: "Chờ xác nhận" },
  { key: "CONFIRMED", label: "Đã xác nhận" },
  { key: "IN", label: "Đã đến" },
  { key: "DONE", label: "Đã xong" },
  { key: "GUEST_CANCELLED", label: "Khách hủy" },
  { key: "RESTAURANT_CANCELLED", label: "Nhà hàng hủy" },
  { key: "NO_SHOW", label: "Không đến" },
];
/** The filter chip a booking falls under (never "ALL"). */
export function bookingFilterOf(r: Reservation): Exclude<BookingFilter, "ALL"> {
  switch (r.status) {
    case "PENDING":
    case "CONFIRMED":
    case "NO_SHOW":
      return r.status;
    case "ARRIVED":
    case "SEATED":
      return "IN";
    case "COMPLETED":
      return "DONE";
    case "CANCELLED":
      return cancelledByGuest(r) ? "GUEST_CANCELLED" : "RESTAURANT_CANCELLED";
    case "REJECTED":
      return "RESTAURANT_CANCELLED";
  }
}
const lastEventAt = (r: Reservation) => new Date(r.history.at(-1)?.at ?? r.startsAt).getTime();
const startTime = (r: Reservation) => new Date(r.startsAt).getTime();
/**
 * One chip's bookings in the order reception works them: waiting longest first for pending,
 * by arrival time for live bookings, most recent first for finished or called-off ones.
 */
export function filterBookings(list: readonly Reservation[], filter: BookingFilter) {
  const picked = filter === "ALL" ? [...list] : list.filter((r) => bookingFilterOf(r) === filter);
  switch (filter) {
    case "PENDING":
      return picked.sort((a, b) => bookedAt(a) - bookedAt(b) || startTime(a) - startTime(b));
    case "DONE":
      return picked.sort((a, b) => startTime(b) - startTime(a));
    case "GUEST_CANCELLED":
    case "RESTAURANT_CANCELLED":
    case "NO_SHOW":
      return picked.sort((a, b) => lastEventAt(b) - lastEventAt(a));
    default:
      return picked.sort((a, b) => startTime(a) - startTime(b));
  }
}
/** How many bookings each chip holds. */
export function countBookingFilters(list: readonly Reservation[]) {
  const counts = Object.fromEntries(BOOKING_FILTERS.map((f) => [f.key, 0])) as Record<
    BookingFilter,
    number
  >;
  counts.ALL = list.length;
  for (const r of list) counts[bookingFilterOf(r)] += 1;
  return counts;
}
export function getReceptionDashboardSummary(state: ReceptionState, now = new Date()) {
  const today = selectReservations(state, dayKey(now));
  return {
    total: today.length,
    pending: today.filter((r) => r.status === "PENDING").length,
    upcoming: today.filter(
      (r) =>
        r.status === "CONFIRMED" &&
        new Date(r.startsAt) >= now &&
        new Date(r.startsAt) <= addMinutes(now, 120),
    ).length,
    arrived: today.filter((r) => r.status === "ARRIVED").length,
    late: today.filter((r) => r.status === "CONFIRMED" && new Date(r.startsAt) < now).length,
    available: state.tables.filter((t) => t.status === "AVAILABLE").length,
  };
}
