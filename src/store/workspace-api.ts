import { authenticatedRequest } from "../features/auth/api";
import type { ReceptionCommand, ReceptionState } from "../features/reservations/types";
import type { OpenTablesInput, WaiterCommand, WaiterTable } from "../features/waiter/types";

export type Snapshot = Omit<ReceptionState, "session">;
/** Titles of notifications the server stored in English before it switched to Vietnamese. */
const LEGACY_TITLES: Record<string, string> = {
  "Dish ready": "Món đã xong",
  "Dish rejected": "Bếp từ chối món",
  "Payment received": "Đã nhận thanh toán",
};
export function mapSnapshot(data: Snapshot, staffId: string): Snapshot {
  const collections = [
    "areas",
    "tables",
    "reservations",
    "notifications",
    "assignments",
    "employees",
    "tableSessions",
    "menuCategories",
    "menuItems",
    "orders",
    "orderItems",
    "drafts",
    "bills",
    "waiterNotifications",
    "requests",
    "outbox",
  ] as const;
  if (
    !data ||
    collections.some((key) => !Array.isArray(data[key])) ||
    !data.settings ||
    !Number.isFinite(data.settings.bufferMinutes) ||
    !Number.isFinite(data.settings.noShowMinutes)
  ) {
    throw new Error("Dữ liệu khu làm việc không hợp lệ. Vui lòng tải lại.");
  }
  return {
    ...data,
    tableSessions: data.tableSessions.map((session) => ({
      ...session,
      handedOverAt: session.startedAt ?? session.handedOverAt,
    })),
    waiterNotifications: data.waiterNotifications.map((n) => {
      const target = n.sessionId;
      const request = data.requests.find((r) => r.id === target);
      const order = data.orders.find((o) => o.id === target);
      const item = data.orderItems.find((i) => i.id === target);
      const sessionId =
        request?.sessionId ??
        order?.sessionId ??
        data.orders.find((o) => o.id === item?.orderId)?.sessionId ??
        target;
      const legacy = LEGACY_TITLES[n.title];
      const tableId = data.tableSessions.find((s) => s.id === sessionId)?.tableId;
      const code = data.tables.find((t) => t.id === tableId)?.code;
      return {
        ...n,
        title: n.kind === "HANDOVER" ? "Khách đặt đã đến, chờ nhận bàn" : (legacy ?? n.title),
        body: legacy && code ? `Bàn ${code} · ${n.body}` : n.body,
        sessionId,
      };
    }),
    reservations: data.reservations.map((r) => ({
      ...r,
      tableIds: data.assignments.filter((a) => a.reservationId === r.id && !a.releasedAt).map((a) => a.tableId),
      notes: r.notes ?? "",
      specialRequests: r.specialRequests ?? "",
    })),
    menuItems: data.menuItems.map((item) => ({
      ...item,
      notes: (item as typeof item & { description?: string }).description ?? "",
    })),
    notifications: data.notifications.map((n) => {
      const wire = n as typeof n & { readBy: string[]; targetId?: string };
      return {
        ...n,
        read: wire.readBy.includes(staffId),
        reservationId: data.reservations.some((r) => r.id === wire.targetId)
          ? wire.targetId
          : undefined,
        tableId: data.tables.some((t) => t.id === wire.targetId) ? wire.targetId : undefined,
      };
    }),
  };
}
export const loadWorkspace = () => authenticatedRequest<Snapshot>("workspaces/staff");

export async function loadWaiterTables() {
  const tables = await authenticatedRequest<WaiterTable[]>("waiter/tables");
  if (!Array.isArray(tables) || tables.some((table) => typeof table?.openable !== "boolean")) {
    throw new Error("Danh sách bàn từ máy chủ không hợp lệ.");
  }
  return tables;
}

/** A table left by a moved party has no session to `clean`, so it is freed by table id. */
export const markTableCleaned = (tableId: string) =>
  authenticatedRequest(`tables/${tableId}/status`, { status: "AVAILABLE" }, "PATCH");

export async function openWaiterTables(input: OpenTablesInput) {
  const snapshot = await authenticatedRequest<
    Snapshot & { opened: { sessions: { id: string; tableId: string }[] } }
  >("waiter/tables/open", input);
  if (!Array.isArray(snapshot?.opened?.sessions) || !Array.isArray(snapshot.tableSessions)) {
    throw new Error("Phản hồi mở bàn không hợp lệ.");
  }
  const sessionId = snapshot.opened.sessions.find(
    (session) => session.tableId === input.tableIds[0],
  )?.id;
  if (!sessionId || !snapshot.tableSessions.some((session) => session.id === sessionId)) {
    throw new Error("Phản hồi mở bàn không hợp lệ.");
  }
  return { data: snapshot, sessionId };
}

export type SessionChange =
  | {
      type: "merge-requests";
      sessionId: string;
      otherSessionId: string;
      representativeTableId?: string;
      reason?: string;
    }
  | { type: "representative"; sessionId: string; tableId: string }
  | {
      type: "split-requests";
      sessionId: string;
      targetTableId: string;
      guestCount: number;
      items: { itemId: string; quantity: number }[];
      reason?: string;
    }
  | { type: "withdraw-change"; sessionId: string; requestId: string }
  | { type: "move"; sessionId: string; targetTableId: string }
  | { type: "refresh-payment"; paymentId: string };
export async function changeSession(command: SessionChange) {
  if (command.type === "refresh-payment") {
    await authenticatedRequest(`payments/${command.paymentId}/refresh`, {});
  } else if (command.type === "withdraw-change") {
    await authenticatedRequest(
      `table-sessions/${command.sessionId}/change-requests/${command.requestId}/withdraw`,
      {},
    );
  } else {
    const { type, sessionId, ...body } = command;
    await authenticatedRequest(`table-sessions/${sessionId}/${type}`, body);
  }
  return loadWorkspace();
}
export async function sendCommand(command: ReceptionCommand | WaiterCommand) {
  const result = await authenticatedRequest<{
    data: Snapshot;
    state: Snapshot;
    summary: string;
    reservationId?: string;
  }>("workspaces/staff/commands", command);
  if (
    !result?.data ||
    typeof result.summary !== "string" ||
    (command.type === "create" && !result.reservationId)
  ) {
    throw new Error("Phản hồi thao tác không hợp lệ. Tải lại dữ liệu trước khi thử lại.");
  }
  return result;
}
