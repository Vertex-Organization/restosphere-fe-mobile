import type { ReceptionState } from "../reservations/types";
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
    (s) => s.tableId === session.tableId && s.id !== session.id &&
      (!s.closedAt || s.handedOverAt >= session.handedOverAt),
  );
const billSessionIds = (state: ReceptionState, session: TableSession) =>
  state.tableSessions
    .filter((s) => s.id === session.id || (!!session.billId && s.billId === session.billId))
    .map((s) => s.id);
/** Q&A 42/46/47: only the serving waiter asks; tables with a paid deposit may change too. */
export function canChangeSession(state: ReceptionState, session: TableSession) {
  const bill = sessionBill(state, session.id);
  const ids = new Set(billSessionIds(state, session));
  return state.session?.role === "WAITER" &&
    state.tableSessions.filter((s) => ids.has(s.id)).every((s) => !s.closedAt &&
      !s.guestLeftAt && !s.paymentRequested && s.waiterId === state.session?.id) &&
    (!bill || (bill.status === "UNPAID" && !bill.payos));
}
export function sharedBillSessions(state: ReceptionState, session: TableSession) {
  if (!session.billId || session.closedAt) return [];
  return state.tableSessions
    .filter((s) => s.id !== session.id && !s.closedAt && s.billId === session.billId)
    .map((s) => ({
      session: s,
      code: state.tables.find((t) => t.id === s.tableId)?.code ?? s.tableId,
    }));
}
export function sessionSearchText(state: ReceptionState, session: TableSession) {
  const table = state.tables.find((t) => t.id === session.tableId);
  const area = state.areas.find((a) => a.id === table?.areaId);
  const reservation = state.reservations.find((r) => r.id === session.reservationId);
  return `${table?.code ?? session.tableId} ${area?.name ?? ""} ${reservation?.customer.name || session.guestName || ""}`;
}
const isChangeRequest = (r: { type: string }): r is SessionChangeRequest =>
  r.type === "MERGE_TABLE" || r.type === "SPLIT_TABLE";
function changePayload(r: SessionChangeRequest): { otherSessionId?: string; targetTableId?: string } {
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
  if (session.waiterId === state.session?.id) return true;
  const areaId = state.session?.areaId;
  const sameArea = !areaId || state.tables.find((t) => t.id === session.tableId)?.areaId === areaId;
  return !session.waiterId && !session.closedAt && sameArea;
}
export const visibleSessions = (state: ReceptionState) =>
  state.tableSessions.filter((s) => canViewSession(state, s));
export function canViewNotification(state: ReceptionState, n: WaiterNotification) {
  if (n.kind === "MENU_AVAILABILITY") return hasPermission(state.session, "table.read_assigned");
  const session = state.tableSessions.find((s) => s.id === n.sessionId);
  return (
    !!session && canViewSession(state, session) && (!n.waiterId || n.waiterId === state.session?.id)
  );
}
export const visibleNotifications = (state: ReceptionState) =>
  state.waiterNotifications.filter((n) => canViewNotification(state, n));
export function canOrder(state: ReceptionState, session: TableSession) {
  return (
    hasPermission(state.session, "order.create") &&
    session.waiterId === state.session?.id &&
    !!session.acceptedAt &&
    !session.closedAt &&
    !session.paymentRequested &&
    (!sessionBill(state, session.id) || sessionBill(state, session.id)?.status === "UNPAID") &&
    state.tables.some((t) => t.id === session.tableId && t.status === "OCCUPIED")
  );
}
export function paymentBlockReason(state: ReceptionState, session: TableSession) {
  if (!canOrder(state, session))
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
