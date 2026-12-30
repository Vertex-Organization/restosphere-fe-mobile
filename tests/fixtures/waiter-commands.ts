import { requirePermission, type WaiterPermission } from "../../src/features/auth/permissions";
import type { ReceptionState } from "../../src/features/reservations/types";
import type { WaiterCommand } from "../../src/features/waiter/types";
import {
  canOrder,
  canViewNotification,
  paymentBlockReason,
  sessionBill,
  sessionItems,
  sessionTotal,
} from "../../src/features/waiter/selectors";

const permissions: Record<WaiterCommand["type"], WaiterPermission> = {
  accept: "table.accept",
  "add-draft": "order.create",
  "edit-draft": "order.create",
  "remove-draft": "order.create",
  submit: "order.submit",
  serve: "order.mark_served",
  clean: "table.mark_cleaned",
  "clean-tables": "table.mark_cleaned",
  "release-table": "table.accept",
  "accept-tables": "table.accept",
  "serve-items": "order.mark_served",
  "read-notification": "table.read_assigned",
  "request-cancel": "order.request_cancel",
  "request-priority": "order.request_priority",
};
export function executeWaiterCommand(
  current: ReceptionState,
  command: WaiterCommand,
  now = new Date(),
): ReceptionState {
  const permission = permissions[command.type];
  if (!permission) throw new Error("Thao tác không thuộc quyền phục vụ.");
  requirePermission(current.session, permission);
  const state: ReceptionState = JSON.parse(JSON.stringify(current));
  const staff = state.session!;
  const at = now.toISOString();
  const id = (prefix: string) => `${prefix}${state.nextId++}`;
  if (command.type === "read-notification") {
    state.waiterNotifications.forEach((n) => {
      if (
        (!command.id || n.id === command.id) &&
        canViewNotification(state, n) &&
        !n.readBy.includes(staff.id)
      )
        n.readBy.push(staff.id);
    });
    return state;
  }
  if ("sessionIds" in command || "itemIds" in command) {
    const singles: WaiterCommand[] =
      command.type === "serve-items"
        ? command.itemIds.map((itemId) => {
            const item = state.orderItems.find((i) => i.id === itemId);
            const order = state.orders.find((o) => o.id === item?.orderId);
            return { type: "serve", sessionId: order?.sessionId ?? "", itemId };
          })
        : command.sessionIds.map((sessionId) =>
            command.type === "accept-tables"
              ? { type: "accept", sessionId }
              : { type: "clean", sessionId, confirmed: command.confirmed },
          );
    if (!singles.length) throw new Error("Chưa chọn bàn.");
    // Like the server: refuse when any listed table is already taken, then let the first table
    // of a merged group take its siblings and skip those later in the same list.
    if (
      command.type === "accept-tables" &&
      command.sessionIds.some(
        (sessionId) => state.tableSessions.find((s) => s.id === sessionId)?.waiterId,
      )
    )
      throw new Error("Bàn chưa được bàn giao hoặc đã có nhân viên tiếp nhận.");
    return singles.reduce((next, single) => {
      const taken =
        single.type === "accept" &&
        !!next.tableSessions.find((s) => s.id === single.sessionId)?.waiterId;
      return taken ? next : executeWaiterCommand(next, single, now);
    }, state);
  }
  const session = state.tableSessions.find((s) => s.id === command.sessionId);
  const afterPayment = command.type === "clean";
  if (!session || (session.closedAt && !afterPayment))
    throw new Error("Không tìm thấy lượt phục vụ đang hoạt động.");
  const table = state.tables.find((t) => t.id === session.tableId);
  const reservation = state.reservations.find((r) => r.id === session.reservationId);
  if (!table || !reservation) throw new Error("Thông tin bàn hoặc khách không còn tồn tại.");
  const bill = sessionBill(state, session.id);
  if (!bill) throw new Error("Không tìm thấy thông tin hóa đơn.");
  const notify = (title: string) =>
    state.waiterNotifications.unshift({
      id: id("wn"),
      sessionId: session.id,
      waiterId: staff.id,
      kind: "TABLE",
      title,
      body: `Bàn ${table.code}`,
      at,
      readBy: [],
    });
  if (command.type === "accept") {
    // One merged group is one bill and one waiter: taking a table takes every table still
    // waiting on the same bill, all at once, or none when any of them is refused.
    const group = state.tableSessions.filter(
      (s) => s.id === session.id || (!!session.billId && s.billId === session.billId),
    );
    const waiting = group.filter((s) => !s.waiterId && !s.acceptedAt && !s.closedAt);
    for (const member of waiting) {
      const memberTable = state.tables.find((t) => t.id === member.tableId);
      const memberReservation = state.reservations.find((r) => r.id === member.reservationId);
      if (
        member.guestLeftAt ||
        memberTable?.status !== "OCCUPIED" ||
        memberReservation?.status !== "SEATED" ||
        !memberReservation.handedOverAt
      )
        throw new Error("Bàn chưa được bàn giao hoặc đã có nhân viên tiếp nhận.");
    }
    if (!waiting.some((s) => s.id === session.id))
      throw new Error("Bàn chưa được bàn giao hoặc đã có nhân viên tiếp nhận.");
    for (const member of waiting) {
      member.waiterId = staff.id;
      member.acceptedAt = at;
      state.reservations
        .find((r) => r.id === member.reservationId)
        ?.history.push({ at, text: `${staff.name} tiếp nhận phục vụ.` });
      state.drafts
        .filter((d) => d.sessionId === member.id && !d.waiterId)
        .forEach((d) => {
          d.waiterId = staff.id;
        });
    }
    notify("Đã tiếp nhận phục vụ");
    return state;
  }
  const coverServe = command.type === "serve" && !!session.acceptedAt;
  if (!coverServe && (session.waiterId !== staff.id || !session.acceptedAt))
    throw new Error("Bạn không phụ trách lượt phục vụ này.");
  if (
    ["add-draft", "edit-draft", "remove-draft", "submit"].includes(command.type) &&
    !canOrder(state, session)
  )
    throw new Error("Bàn đã khóa gọi món hoặc không còn đang phục vụ.");
  switch (command.type) {
    case "add-draft": {
      const menu = state.menuItems.find((m) => m.id === command.menuItemId);
      if (!menu || menu.status !== "AVAILABLE") throw new Error("Món đã hết hoặc ngừng bán.");
      const existing = state.drafts.find(
        (d) =>
          d.sessionId === session.id &&
          d.waiterId === staff.id &&
          d.menuItemId === menu.id &&
          !d.note,
      );
      if (existing) {
        if (existing.quantity >= 99) throw new Error("Mỗi dòng tối đa 99 phần.");
        existing.quantity++;
      } else
        state.drafts.push({
          id: id("draft"),
          sessionId: session.id,
          waiterId: staff.id,
          menuItemId: menu.id,
          quantity: 1,
          note: "",
        });
      break;
    }
    case "edit-draft":
    case "remove-draft": {
      const draft = state.drafts.find(
        (d) => d.id === command.draftId && d.sessionId === session.id && d.waiterId === staff.id,
      );
      if (!draft) throw new Error("Không tìm thấy món trong giỏ chưa gửi.");
      if (command.type === "remove-draft")
        state.drafts = state.drafts.filter((d) => d.id !== draft.id);
      else {
        if (!Number.isInteger(command.quantity) || command.quantity < 1 || command.quantity > 99)
          throw new Error("Số lượng phải là số nguyên từ 1 đến 99.");
        if (command.note.length > 300) throw new Error("Ghi chú tối đa 300 ký tự.");
        draft.quantity = command.quantity;
        draft.note = command.note;
      }
      break;
    }
    case "submit": {
      const drafts = state.drafts.filter(
        (d) => d.sessionId === session.id && d.waiterId === staff.id,
      );
      if (!drafts.length) throw new Error("Giỏ món đang trống.");
      for (const d of drafts) {
        const menu = state.menuItems.find((m) => m.id === d.menuItemId);
        if (!menu || menu.status !== "AVAILABLE")
          throw new Error(
            `${menu?.name ?? "Món"} đã hết hoặc ngừng bán. Xóa món khỏi giỏ để tiếp tục.`,
          );
        if (
          !Number.isInteger(d.quantity) ||
          d.quantity < 1 ||
          d.quantity > 99 ||
          d.note.length > 300
        )
          throw new Error("Số lượng hoặc ghi chú không hợp lệ.");
        if (!Number.isFinite(menu.price) || menu.price < 0)
          throw new Error("Giá món không hợp lệ.");
      }
      const orderId = id("order");
      state.orders.push({
        id: orderId,
        sessionId: session.id,
        waiterId: staff.id,
        submittedAt: at,
        sequence: state.orders.filter((o) => o.sessionId === session.id).length + 1,
      });
      drafts.forEach((d) => {
        const menu = state.menuItems.find((m) => m.id === d.menuItemId)!;
        state.orderItems.push({
          id: id("item"),
          orderId,
          menuItemId: menu.id,
          name: menu.name,
          unitPrice: menu.price,
          quantity: d.quantity,
          note: d.note,
          status: "SUBMITTED",
          submittedAt: at,
        });
      });
      const sent = new Set(drafts.map((d) => d.id));
      state.drafts = state.drafts.filter((d) => !sent.has(d.id));
      break;
    }
    case "request-cancel": {
      const item = sessionItems(state, session.id).find((i) => i.id === command.itemId);
      const reason = (command.reason ?? "").trim();
      if (!canOrder(state, session) || !item || !["PREPARING", "READY"].includes(item.status))
        throw new Error("Chỉ yêu cầu hủy món đang chế biến hoặc sẵn sàng.");
      if (reason.length < 5 || reason.length > 200)
        throw new Error("Lý do cần từ 5 đến 200 ký tự.");
      if (
        state.requests.some(
          (r) => r.type === "CANCEL_ITEM" && r.itemId === item.id && r.status === "PENDING",
        )
      )
        throw new Error("Món đã có yêu cầu hủy đang chờ duyệt.");
      const requestId = id("req");
      state.requests.unshift({
        id: requestId,
        code: requestId,
        type: "CANCEL_ITEM",
        status: "PENDING",
        targetType: "ORDER_ITEM",
        targetId: item.id,
        itemId: item.id,
        sessionId: session.id,
        amount: item.quantity * item.unitPrice,
        reason,
        requestedBy: staff.id,
        requestedAt: at,
      });
      state.outbox.unshift({
        id: id("out"),
        kind: "APPROVAL",
        audience: "MANAGER",
        targetId: requestId,
        at,
        title: `Yêu cầu hủy ${item.name}`,
        body: reason,
      });
      break;
    }
    case "request-priority": {
      const order = state.orders.find(
        (o) => o.id === command.orderId && o.sessionId === session.id,
      );
      const reason = (command.reason ?? "").trim();
      if (!canOrder(state, session) || !order)
        throw new Error("Không tìm thấy lượt gọi món đang phục vụ.");
      if (reason.length < 5 || reason.length > 200)
        throw new Error("Lý do cần từ 5 đến 200 ký tự.");
      if (order.priority) throw new Error("Lượt gọi món này đã được yêu cầu ưu tiên.");
      if (
        !state.orderItems.some(
          (i) => i.orderId === order.id && ["SUBMITTED", "PREPARING"].includes(i.status),
        )
      )
        throw new Error("Lượt gọi món không còn món chờ bếp.");
      order.priority = { at, by: staff.id, reason };
      state.outbox.unshift({
        id: id("out"),
        kind: "PRIORITY",
        audience: "KITCHEN",
        targetId: order.id,
        at,
        title: `Ưu tiên Bàn ${table.code} · lượt ${order.sequence}`,
        body: reason,
      });
      break;
    }
    case "serve": {
      if (session.guestLeftAt || table.status !== "OCCUPIED" || bill.status !== "UNPAID")
        throw new Error("Lượt phục vụ không còn nhận món.");
      const item = sessionItems(state, session.id).find((i) => i.id === command.itemId);
      if (!item || item.status !== "READY")
        throw new Error("Chỉ xác nhận phục vụ khi món đã sẵn sàng.");
      item.status = "SERVED";
      item.servedAt = at;
      item.servedBy = staff.id;
      break;
    }
    case "clean": {
      if (!command.confirmed) throw new Error("Cần xác nhận bàn thực sự đã dọn xong.");
      if (!session.closedAt || bill.status !== "PAID" || table.status !== "CLEANING")
        throw new Error("Bàn không ở trạng thái chờ dọn.");
      if (
        state.tableSessions.some(
          (s) => s.id !== session.id && s.tableId === table.id && !s.closedAt,
        )
      )
        throw new Error("Bàn còn lượt sử dụng khác chưa kết thúc.");
      if (
        state.reservations.some(
          (r) =>
            r.id !== reservation.id &&
            r.tableId === table.id &&
            ["ARRIVED", "SEATED"].includes(r.status),
        )
      )
        throw new Error("Bàn còn khách hoặc lượt check-in khác.");
      if (
        state.drafts.some((d) => d.sessionId === session.id) ||
        sessionItems(state, session.id).some(
          (i) => !["SERVED", "REJECTED", "CANCELLED", "VOIDED"].includes(i.status),
        )
      )
        throw new Error("Lượt phục vụ còn món chưa xử lý.");
      session.guestLeftAt ??= at;
      reservation.status = "COMPLETED";
      reservation.history.push({ at, text: `${staff.name} xác nhận bàn đã dọn.` });
      state.assignments.forEach((a) => {
        if (a.reservationId === reservation.id && !a.releasedAt) a.releasedAt = at;
      });
      table.status = "AVAILABLE";
      notify("Bàn đã dọn · sẵn sàng đón khách");
      // Also notify reception through its existing notification collection.
      state.notifications.unshift({
        id: id("n"),
        kind: "TABLE_READY",
        title: "Bàn đã sẵn sàng",
        body: `Bàn ${table.code} đã dọn xong.`,
        at,
        read: false,
        tableId: table.id,
        reservationId: reservation.id,
      });
      break;
    }
    default:
      throw new Error("Thao tác không hợp lệ.");
  }
  return state;
}
