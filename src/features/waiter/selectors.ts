import type { ReceptionState } from "../reservations/types";
import type { OrderItem } from "../orders/types";
import type { SessionChangeRequest, TableSession, WaiterNotification } from "./types";
import { hasPermission } from "../auth/permissions";

export const money = (amount: number) => `${amount.toLocaleString("vi-VN")} ₫`;
export const sessionItems = (state: ReceptionState, sessionId: string) => {
  const orderIds = new Set(state.orders.filter((o) => o.sessionId === sessionId).map((o) => o.id));
  return state.orderItems.filter((i) => orderIds.has(i.orderId));
};
export const sessionDrafts = (state: ReceptionState, sessionId: string) =>
  state.drafts.filter((d) => d.sessionId === sessionId && d.waiterId === state.session?.id);
export const sessionBill = (state: ReceptionState, sessionId: string) =>
  state.bills.find((b) => {
    const session = state.tableSessions.find((s) => s.id === sessionId);
    return session?.billId ? b.id === session.billId : b.sessionId === sessionId;
  });
export const sessionTotal = (state: ReceptionState, sessionId: string) =>
  sessionItems(state, sessionId)
    .filter((i) => !["DRAFT", "REJECTED", "CANCELLED", "VOIDED"].includes(i.status))
    .reduce((sum, i) => sum + i.quantity * i.unitPrice, 0);
/** Payment closed the session; the table waits for the waiter to confirm it is cleaned. */
export const needsCleaning = (state: ReceptionState, session: TableSession) =>
  !!session.closedAt &&
  state.tables.some((t) => t.id === session.tableId && t.status === "CLEANING") &&
  !state.tableSessions.some(
    (s) =>
      s.tableId === session.tableId &&
      s.id !== session.id &&
      (!s.closedAt || s.handedOverAt >= session.handedOverAt),
  );
const codeOf = (state: ReceptionState, session: TableSession) =>
  state.tables.find((t) => t.id === session.tableId)?.code ?? session.tableId;
/** Open tables on one bill form a group; any other session is a group of its own. */
export const groupKey = (session: TableSession) =>
  session.billId && !session.closedAt ? session.billId : session.id;
/** Paid tables of one bill stay one group until each of them is cleaned. */
export const cardKey = (state: ReceptionState, session: TableSession) =>
  session.billId && needsCleaning(state, session) ? `clean:${session.billId}` : groupKey(session);
/** Every table of the session's group, including itself, always in table-code order. */
export const groupSessions = (state: ReceptionState, session: TableSession) =>
  [
    session,
    ...state.tableSessions.filter(
      (s) => s.id !== session.id && cardKey(state, s) === cardKey(state, session),
    ),
  ].sort((a, b) => codeOf(state, a).localeCompare(codeOf(state, b), "vi", { numeric: true }));
/**
 * The table a merged group is shown as and where its dishes are ordered: the one the waiter chose,
 * otherwise the first table of the bill (the earliest session), as the server decides.
 */
export function representativeSession(state: ReceptionState, session: TableSession) {
  const members = groupSessions(state, session);
  if (members.length < 2) return session;
  const bill = sessionBill(state, session.id);
  return (
    members.find((s) => s.id === bill?.representativeSessionId) ??
    members.find((s) => s.tableId === bill?.representativeTableId) ??
    [...members].sort((a, b) => (a.handedOverAt ?? "").localeCompare(b.handedOverAt ?? ""))[0]
  );
}
/** Name of a table or merged group, always the same way: `A06` or `A06 · ghép 3 bàn`. */
export function groupTitle(state: ReceptionState, session: TableSession) {
  const members = groupSessions(state, session);
  const code = codeOf(state, representativeSession(state, session));
  return members.length > 1 ? `${code} · ghép ${members.length} bàn` : code;
}
/** Dishes of the whole group: a merged bill's dishes belong to the bill, not to one table. */
export const groupItems = (state: ReceptionState, session: TableSession) =>
  groupSessions(state, session).flatMap((s) => sessionItems(state, s.id));
/** This waiter's unsent cart of the group, kept on its representative table. */
export const groupDrafts = (state: ReceptionState, session: TableSession) =>
  groupSessions(state, session).flatMap((s) => sessionDrafts(state, s.id));
/** Tables of the group still waiting for a waiter, in the order they are accepted. */
export const awaitingAcceptance = (state: ReceptionState, session: TableSession) =>
  groupSessions(state, session).filter(
    (s) => !s.acceptedAt && !s.closedAt && canViewSession(state, s),
  );
/** The table whose status stands for the group: one that still needs something done. */
export const groupLead = (state: ReceptionState, session: TableSession) =>
  groupSessions(state, session).find((s) => serviceLabel(state, s) !== "Đang phục vụ") ?? session;
const billSessionIds = (state: ReceptionState, session: TableSession) =>
  state.tableSessions
    .filter((s) => s.id === session.id || (!!session.billId && s.billId === session.billId))
    .map((s) => s.id);
/** Q&A 42/46/47: only the serving waiter asks; tables with a paid deposit may change too. */
export function canChangeSession(state: ReceptionState, session: TableSession) {
  const bill = sessionBill(state, session.id);
  const ids = new Set(billSessionIds(state, session));
  return (
    state.session?.role === "WAITER" &&
    state.tableSessions
      .filter((s) => ids.has(s.id))
      .every(
        (s) =>
          !s.closedAt && !s.guestLeftAt && !s.paymentRequested && s.waiterId === state.session?.id,
      ) &&
    (!bill || (bill.status === "UNPAID" && !bill.payos))
  );
}
export function sharedBillSessions(state: ReceptionState, session: TableSession) {
  return groupSessions(state, session)
    .filter((s) => s.id !== session.id)
    .map((s) => ({ session: s, code: codeOf(state, s) }));
}
/** Tables of one group show as a single card; later ones are hidden behind the first. */
export const mergedBefore = (
  state: ReceptionState,
  session: TableSession,
  earlier: TableSession[],
) => earlier.some((s) => cardKey(state, s) === cardKey(state, session));
export function sessionSearchText(state: ReceptionState, session: TableSession) {
  const table = state.tables.find((t) => t.id === session.tableId);
  const area = state.areas.find((a) => a.id === table?.areaId);
  const reservation = state.reservations.find((r) => r.id === session.reservationId);
  return `${table?.code ?? session.tableId} ${area?.name ?? ""} ${reservation?.customer.name || session.guestName || ""}`;
}
const isChangeRequest = (r: { type: string }): r is SessionChangeRequest =>
  r.type === "MERGE_TABLE" || r.type === "SPLIT_TABLE";
function changePayload(r: SessionChangeRequest): {
  otherSessionId?: string;
  targetTableId?: string;
} {
  try {
    const value: unknown = JSON.parse(r.payload);
    return value && typeof value === "object" ? value : {};
  } catch {
    return {};
  }
}
const codeOfSession = (state: ReceptionState, sessionId?: string) => {
  const s = state.tableSessions.find((x) => x.id === sessionId);
  return state.tables.find((t) => t.id === s?.tableId)?.code ?? s?.tableId ?? "";
};
export function pendingChange(state: ReceptionState, session: TableSession) {
  const request = state.requests
    .filter(isChangeRequest)
    .find(
      (r) =>
        r.status === "PENDING" &&
        (r.targetId === session.id || changePayload(r).otherSessionId === session.id),
    );
  if (!request) return undefined;
  const payload = changePayload(request);
  const text =
    request.type === "MERGE_TABLE"
      ? `Đang chờ duyệt yêu cầu ghép với ${codeOfSession(
          state,
          request.targetId === session.id ? payload.otherSessionId : request.targetId,
        )}`
      : `Đang chờ duyệt yêu cầu tách sang ${
          state.tables.find((t) => t.id === payload.targetTableId)?.code ??
          payload.targetTableId ??
          ""
        }`;
  return { request, text, canWithdraw: request.requestedBy === state.session?.id };
}
export function lastRejectedChange(state: ReceptionState, session: TableSession) {
  const rejected = state.requests
    .filter(isChangeRequest)
    .filter((r) => r.status === "REJECTED" && r.targetId === session.id)
    .sort((a, b) => (b.decidedAt ?? "").localeCompare(a.decidedAt ?? ""))[0];
  if (!rejected) return undefined;
  return {
    kind: rejected.type === "MERGE_TABLE" ? "ghép" : "tách",
    reason: rejected.decisionNote ?? "",
  };
}
export function canViewSession(state: ReceptionState, session: TableSession) {
  if (!hasPermission(state.session, "table.read_assigned")) return false;
  if (session.waiterId) return true;
  const areaId = state.session?.areaId;
  const sameArea = !areaId || state.tables.find((t) => t.id === session.tableId)?.areaId === areaId;
  return !session.waiterId && !session.closedAt && sameArea;
}
export const visibleSessions = (state: ReceptionState) =>
  state.tableSessions.filter((s) => canViewSession(state, s));
/** Any waiter may carry a ready dish out for a running table, so serving is not limited to own tables. */
export const servableSessions = (state: ReceptionState) =>
  hasPermission(state.session, "order.mark_served")
    ? state.tableSessions.filter((s) => !!s.acceptedAt && !s.closedAt && !s.guestLeftAt)
    : [];
export interface DeliveryTable {
  session: TableSession;
  code: string;
  /** Name of the waiter in charge of the table. */
  owner?: string;
  mine: boolean;
  /** Dishes the kitchen finished that wait to be carried out, oldest first. */
  ready: OrderItem[];
  /** Dishes the kitchen is still working on. */
  cooking: OrderItem[];
}
/** Tables in service as delivery cards; tables with dishes waiting come first, longest wait first. */
export function deliveryTables(state: ReceptionState, scope: "mine" | "all"): DeliveryTable[] {
  const me = state.session?.id;
  return servableSessions(state)
    .filter((s) => scope === "all" || s.waiterId === me)
    .map((session) => {
      const items = sessionItems(state, session.id);
      return {
        session,
        code: state.tables.find((t) => t.id === session.tableId)?.code ?? session.tableId,
        owner: state.employees.find((e) => e.id === session.waiterId)?.name,
        mine: session.waiterId === me,
        ready: items
          .filter((i) => i.status === "READY")
          .sort((a, b) => (a.readyAt ?? "").localeCompare(b.readyAt ?? "")),
        cooking: items.filter((i) => i.status === "SUBMITTED" || i.status === "PREPARING"),
      };
    })
    .sort(
      (a, b) =>
        Number(!!b.ready.length) - Number(!!a.ready.length) ||
        (a.ready[0]?.readyAt ?? "").localeCompare(b.ready[0]?.readyAt ?? "") ||
        a.code.localeCompare(b.code, "vi", { numeric: true }),
    );
}
/**
 * Start of the waiter's current shift: the scheduled shift when there is one, otherwise the start
 * of today. Service history only covers work from this moment.
 */
export function shiftStart(state: ReceptionState, now: Date = new Date()): Date {
  const scheduled = state.session?.shiftStartsAt;
  if (scheduled) return new Date(scheduled);
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  return start;
}
/** Whether `at` falls in the waiter's current shift. */
export const inCurrentShift = (
  state: ReceptionState,
  at: string | undefined,
  now: Date = new Date(),
) => !!at && new Date(at).getTime() >= shiftStart(state, now).getTime();
/** Dishes this waiter carried out this shift, newest first; `proxy` when the table belongs to someone else. */
export function deliveryHistory(state: ReceptionState, now: Date = new Date()) {
  const me = state.session?.id;
  return state.orderItems
    .filter(
      (i) => i.status === "SERVED" && i.servedBy === me && inCurrentShift(state, i.servedAt, now),
    )
    .map((item) => {
      const order = state.orders.find((o) => o.id === item.orderId);
      const session = state.tableSessions.find((s) => s.id === order?.sessionId);
      return { item, session, proxy: !!session && session.waiterId !== me };
    })
    .sort((a, b) => (b.item.servedAt ?? "").localeCompare(a.item.servedAt ?? ""));
}
export const deliveryTotal = (rows: { proxy: boolean }[]) =>
  `Tổng trong ca: ${rows.length} món · ${rows.filter((r) => r.proxy).length} mang hộ`;
export function canViewNotification(state: ReceptionState, n: WaiterNotification) {
  if (n.kind === "MENU_AVAILABILITY") return hasPermission(state.session, "table.read_assigned");
  const session = state.tableSessions.find((s) => s.id === n.sessionId);
  return (
    !!session && canViewSession(state, session) && (!n.waiterId || n.waiterId === state.session?.id)
  );
}
export const visibleNotifications = (state: ReceptionState) =>
  state.waiterNotifications.filter((n) => canViewNotification(state, n));
export const isOwner = (state: ReceptionState, session: TableSession) =>
  !!state.session && session.waiterId === state.session.id;
/** A waiter who chose to help with a table that belongs to someone else. */
export const isAssisting = (state: ReceptionState, session: TableSession) =>
  !!session.waiterId && !isOwner(state, session) && !!state.assisting?.includes(session.id);
/** The owner or a helper: may order, carry dishes and confirm cleaning. */
export const canHandle = (state: ReceptionState, session: TableSession) =>
  isOwner(state, session) || isAssisting(state, session);
export const canOfferHelp = (state: ReceptionState, session: TableSession) =>
  state.session?.role === "WAITER" &&
  !!session.waiterId &&
  !canHandle(state, session) &&
  (!session.closedAt || needsCleaning(state, session));
export function canOrder(state: ReceptionState, session: TableSession) {
  return (
    hasPermission(state.session, "order.create") &&
    canHandle(state, session) &&
    !!session.acceptedAt &&
    !session.closedAt &&
    !session.paymentRequested &&
    (!sessionBill(state, session.id) || sessionBill(state, session.id)?.status === "UNPAID") &&
    state.tables.some((t) => t.id === session.tableId && t.status === "OCCUPIED")
  );
}
/** Only the owner cancels a billed dish: at once before the kitchen starts, else it asks approval. */
export const canCancelItem = (state: ReceptionState, session: TableSession, item: OrderItem) =>
  ["SUBMITTED", "PREPARING", "READY", "SERVED"].includes(item.status) &&
  isOwner(state, session) &&
  canOrder(state, session);
/**
 * Once the kitchen is cooking the dish, has finished it, or the guest has it, a manager or cashier
 * must approve the cancellation. The dish stays as it is until then.
 */
export const cancelNeedsApproval = (item: OrderItem) =>
  item.status === "PREPARING" || item.status === "READY" || item.status === "SERVED";
/** Sent but not picked up by the kitchen: cancelling removes the dish outright, without a reason. */
export const cancelIsWithdrawal = (item: OrderItem) =>
  item.status === "SUBMITTED" && !item.preorder;
export function paymentBlockReason(state: ReceptionState, session: TableSession) {
  if (!isOwner(state, session) || !canOrder(state, session))
    return "Lượt phục vụ không ở trạng thái có thể yêu cầu thanh toán.";
  const pending = pendingChange(state, session);
  if (pending) return `${pending.text}. Chưa thể yêu cầu thanh toán.`;
  if (state.drafts.some((d) => d.sessionId === session.id))
    return "Còn món trong giỏ chưa gửi. Hãy gửi hoặc xóa giỏ trước.";
  const items = sessionItems(state, session.id).filter(
    (i) => !["DRAFT", "REJECTED", "CANCELLED", "VOIDED"].includes(i.status),
  );
  if (!items.length) return "Chưa có món hợp lệ để thanh toán.";
  const related = session.billId
    ? state.tableSessions.filter((s) => s.billId === session.billId)
    : [session];
  for (const s of related) {
    const pending = sessionItems(state, s.id).some(
      (i) => !["DRAFT", "REJECTED", "CANCELLED", "VOIDED", "SERVED"].includes(i.status),
    );
    if (pending) {
      const code = state.tables.find((t) => t.id === s.tableId)?.code ?? s.tableId;
      return related.length > 1
        ? `Bàn ${code} còn món chưa phục vụ. Cần phục vụ hết món của mọi bàn trong hóa đơn.`
        : "Cần phục vụ hết món trước khi yêu cầu thanh toán.";
    }
  }
  return "";
}
export function serviceLabel(state: ReceptionState, session: TableSession) {
  if (needsCleaning(state, session)) return "Cần dọn bàn";
  if (session.closedAt) return "Đã hoàn tất";
  if (!session.acceptedAt) return "Chờ tiếp nhận";
  const status = sessionBill(state, session.id)?.status;
  if (status === "PAID") return "Đã thanh toán";
  if (session.paymentRequested || status === "PAYMENT_REQUESTED") return "Chờ thanh toán";
  return "Đang phục vụ";
}

/** Colour family of a table card: green serving, amber waiting for a waiter, red waiting to pay, grey otherwise. */
export type TableTone = "serving" | "waiting" | "payment" | "idle";
export const TABLE_FILTERS = {
  all: "Tất cả",
  waiting: "Chờ tiếp nhận",
  serving: "Đang phục vụ",
} as const;
export type TableFilter = keyof typeof TABLE_FILTERS;

export function tableTone(state: ReceptionState, session: TableSession): TableTone {
  const status = serviceLabel(state, groupLead(state, session));
  if (status === "Đang phục vụ") return "serving";
  if (status === "Chờ tiếp nhận") return "waiting";
  if (status === "Chờ thanh toán") return "payment";
  return "idle";
}

export const matchesTableFilter = (
  state: ReceptionState,
  session: TableSession,
  filter: TableFilter,
) => filter === "all" || tableTone(state, session) === filter;

const UNSERVED: OrderItem["status"][] = ["SUBMITTED", "PREPARING", "READY"];

/** What a table card shows besides its status: table code, group size, dishes still to serve and the running total. */
export function tableCardSummary(state: ReceptionState, session: TableSession) {
  const members = groupSessions(state, session);
  const items = members.flatMap((s) => sessionItems(state, s.id));
  return {
    code: codeOf(state, representativeSession(state, session)),
    tables: members.length,
    unserved: items.filter((i) => UNSERVED.includes(i.status)).reduce((n, i) => n + i.quantity, 0),
    total: members.reduce((sum, s) => sum + sessionTotal(state, s.id), 0),
  };
}
