import type { Staff } from "../auth/types";
import type { ReceptionNotification } from "../notifications/types";
import type { RestaurantArea, RestaurantTable } from "../tables/types";
import type { ServiceData } from "../waiter/types";

export type ReservationStatus =
  | "PENDING"
  | "CONFIRMED"
  | "ARRIVED"
  | "SEATED"
  | "COMPLETED"
  | "REJECTED"
  | "CANCELLED"
  | "NO_SHOW";
export interface Customer {
  name: string;
  phone: string;
}
/** Kitchen state of a preorder dish; the server fills it in, reception never sends it. */
export type PreorderStatus = "WAITING" | "PREPARING" | "READY" | "REJECTED" | "CANCELLED";
export interface PreorderItem {
  menuItemId: string;
  quantity: number;
  note?: string;
  status?: PreorderStatus;
  rejectionReason?: string;
}
export interface ReservationInput {
  customer: Customer;
  startsAt: string;
  guests: number;
  duration: number;
  areaId?: string;
  tableId?: string;
  tableIds?: string[];
  counter?: boolean;
  occasion?: string;
  email?: string;
  preorder?: PreorderItem[];
  notes: string;
  specialRequests: string;
}
export interface Reservation extends ReservationInput {
  id: string;
  code: string;
  status: ReservationStatus;
  source: "WEB" | "PHONE" | "WALK_IN";
  actualGuests?: number;
  arrivedAt?: string;
  handedOverAt?: string;
  reason?: string;
  deposit?: Deposit;
  /**
   * `action` names the event kind (e.g. `guest-change`); `byStaff` is false when the guest or the
   * system did it. Older servers leave both out.
   */
  history: { at: string; text: string; action?: string; byStaff?: boolean }[];
}
export interface Deposit {
  /** Required deposit in whole VND; it grows when dishes are added to a confirmed booking. */
  amount: number;
  /** Received so far (whole VND), top-ups included. Older servers leave it out. */
  received?: number;
  /** Still owed (whole VND): the whole deposit before paying, or the top-up for added dishes. */
  shortfall?: number;
  /** Set when the deposit was asked for; a web booking gets it only once reception approves. */
  dueAt?: string;
  paidAt?: string;
  /** Transfer note the customer was told to use. */
  reference: string;
  cashRequestedAt?: string;
  payos?: { paymentId: string; orderCode: number; checkoutUrl: string; qrCode: string };
}
export interface TableAssignment {
  id: string;
  reservationId: string;
  tableId: string;
  assignedAt: string;
  releasedAt?: string;
}
export interface WeekdayHours {
  dayOfWeek: number;
  open: boolean;
  openMinutes?: number | null;
  /** Past 1440 when the day closes after midnight. */
  closeMinutes?: number | null;
}
export interface ReservationSettings {
  bufferMinutes: number;
  noShowMinutes: number;
  /** Widest window of the week; per-day hours are in weeklyHours. */
  openMinutes?: number;
  closeMinutes?: number;
  /** Admin's hours per weekday, Monday first (ISO dayOfWeek); absent = openMinutes/closeMinutes daily. */
  weeklyHours?: WeekdayHours[] | null;
  earlyCheckInMinutes?: number;
  timezone?: string;
  bookingWindowDays?: number;
  /** yyyy-MM-dd in the restaurant timezone, computed by the server. */
  lastBookableDate?: string;
  /** Upcoming closed ranges (inclusive yyyy-MM-dd); no booking may start on them. */
  closedDays?: { startDate: string; endDate: string; reason: string }[];
}
export interface ReceptionState extends ServiceData {
  version: 1;
  settings: ReservationSettings;
  seedDay: string;
  session: Staff | null;
  /** Tables of other waiters this device chose to help with; never sent to the server. */
  assisting?: string[];
  areas: RestaurantArea[];
  tables: RestaurantTable[];
  reservations: Reservation[];
  notifications: ReceptionNotification[];
  assignments: TableAssignment[];
  nextId: number;
}
export interface ReceptionRepository {
  load(): Promise<ReceptionState>;
  save(state: ReceptionState): Promise<void>;
}
export type ReservationAction =
  "confirm" | "reject" | "cancel" | "edit" | "check-in" | "no-show";
export type ReceptionCommand =
  | { type: "create"; input: ReservationInput }
  | { type: "edit"; id: string; input: ReservationInput }
  | { type: "request-exception"; id: string; reason: string }
  | {
      type: "confirm" | "reject" | "cancel" | "no-show";
      id: string;
      reason?: string;
    }
  /** mail: also email the guest the link (and its QR) again. */
  | { type: "deposit-link"; id: string; mail?: boolean }
  | { type: "deposit-cash"; id: string }
  | { type: "check-in"; id: string; actualGuests: number }
  | { type: "read"; id?: string };
export type RuleResult = { ok: true } | { ok: false; reason: string };
