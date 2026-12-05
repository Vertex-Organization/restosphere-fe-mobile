import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/components/ui/text";
import {
  AppIcon,
  Button,
  ConfirmDialog,
  EmptyState,
  Field,
  Message,
  ui,
  type IconName,
} from "@/components/ui";
import { tableCode } from "@/features/tables/labels";
import type { ReceptionState } from "@/features/reservations/types";
import { Screen } from "@/components/layout/screen";
import { useApp } from "@/store/app-store";
import { colors, fonts, radius, spacing } from "@/theme";
import { timeLabel } from "@/utils/dates";
import { ITEM_LABELS } from "@/features/orders/labels";
import type { Order, OrderItem } from "@/features/orders/types";
import { FoodThumbnail } from "@/features/menu/components/food-thumbnail";
import {
  canOrder,
  canViewSession,
  money,
  pendingChange,
  serviceLabel,
  sessionBill,
  sessionDrafts,
  sessionItems,
  sharedBillSessions,
} from "../selectors";
import type { TableSession, WaiterCommand } from "../types";

export function useWaiterAction() {
  const { runWaiter } = useApp();
  const [error, setError] = useState("");
  async function act(command: WaiterCommand, then?: () => void) {
    try {
      await runWaiter(command);
      setError("");
      then?.();
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return { act, error, setError };
}
export function PriorityRequest({ session, order }: { session: TableSession; order: Order }) {
  const { act, error } = useWaiterAction();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  if (order.priority)
    return <Text style={ui.caption}>Đã yêu cầu ưu tiên: {order.priority.reason}</Text>;
  if (!open)
    return <Button title="Yêu cầu ưu tiên" variant="secondary" onPress={() => setOpen(true)} />;
  return (
    <View style={{ gap: 8 }}>
      <Field
        label="Lý do ưu tiên"
        multiline
        maxLength={200}
        value={reason}
        onChangeText={setReason}
      />
      {!!error && <Message>{error}</Message>}
      <Button
        title="Gửi yêu cầu ưu tiên"
        onPress={() =>
          act(
            { type: "request-priority", sessionId: session.id, orderId: order.id, reason },
            () => {
              setOpen(false);
              setReason("");
            },
          )
        }
      />
      <Button title="Quay lại" variant="secondary" onPress={() => setOpen(false)} />
    </View>
  );
}
export function useServiceSession() {
  const { id, sessionId } = useLocalSearchParams<{ id?: string; sessionId?: string }>();
  const { state } = useApp();
  const session = state.tableSessions.find((s) => s.id === (sessionId ?? id));
  return session && canViewSession(state, session) ? session : undefined;
}
export function MissingSession() {
  return (
    <Screen>
      <EmptyState
        title="Không thể mở lượt phục vụ"
        description="Lượt không tồn tại hoặc bạn không có quyền xem."
      />
      <Button title="Về danh sách bàn" onPress={() => router.replace("/waiter/tables")} />
    </Screen>
  );
}
export const openTable = (session: TableSession) =>
  router.push({ pathname: "/waiter/tables/[id]", params: { id: session.id } });
export function openServiceScreen(
  screen: "menu" | "cart" | "progress",
  session: TableSession,
) {
  router.push({ pathname: `/waiter/${screen}`, params: { sessionId: session.id } });
}
export function MergeBadge({ codes }: { codes: string[] }) {
  return (
    <View
      style={{
        alignSelf: "flex-start",
        borderRadius: 4,
        paddingHorizontal: 6,
        paddingVertical: 2,
        backgroundColor: colors.primary,
      }}
    >
      <Text style={[ui.caption, { color: colors.white, fontFamily: fonts.medium }]}>
        Ghép {codes.join(", ")}
      </Text>
    </View>
  );
}
export function SessionHeading({
  session,
  detail = false,
}: {
  session: TableSession;
  detail?: boolean;
}) {
  const { state } = useApp();
  const mergedCodes = sharedBillSessions(state, session).map((m) => m.code);
  const table = state.tables.find((t) => t.id === session.tableId);
  const reservation = state.reservations.find((r) => r.id === session.reservationId);
  const { status, ink, icon, pending } = sessionAppearance(state, session);
  return (
    <View style={{ gap: 3 }}>
      <View style={ui.row}>
        <Text accessibilityRole="header" style={detail ? ui.title : ui.heading}>
          Bàn {table?.code ?? session.tableId}
        </Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 5, flexShrink: 1 }}>
          <AppIcon name={icon} size={16} color={ink} />
          <Text style={[ui.label, { color: ink, flexShrink: 1 }]}>
            {detail && pending ? `${status} · ${pending}` : status}
          </Text>
        </View>
        {!!mergedCodes.length && <MergeBadge codes={mergedCodes} />}
      </View>
      <Text style={ui.muted}>
        {[
          state.areas.find((a) => a.id === table?.areaId)?.name,
          `${session.guests ?? reservation?.actualGuests ?? reservation?.guests ?? "—"} khách`,
          `Vào ${timeLabel(reservation?.arrivedAt ?? session.handedOverAt)}`,
        ]
          .filter(Boolean)
          .join(" · ")}
      </Text>
    </View>
  );
}
const tableStatuses = {
  "Chờ tiếp nhận": { ink: colors.warning, surface: colors.warningSoft, icon: "hand-left-outline" },
  "Đang phục vụ": { ink: colors.primary, surface: colors.primarySoft, icon: "people-outline" },
  "Chờ thanh toán": { ink: colors.info, surface: colors.infoSoft, icon: "receipt-outline" },
  "Đã thanh toán": { ink: colors.success, surface: colors.successSoft, icon: "checkmark-circle-outline" },
  "Cần dọn bàn": { ink: colors.warning, surface: colors.warningSoft, icon: "sparkles-outline" },
  "Đã hoàn tất": { ink: colors.muted, surface: colors.surface, icon: "checkmark-done-outline" },
} satisfies Record<string, { ink: string; surface: string; icon: IconName }>;

export function sessionAppearance(state: ReceptionState, session: TableSession) {
  const status = serviceLabel(state, session);
  const serving = status === "Đang phục vụ";
  const ready = serving && sessionItems(state, session.id).some((item) => item.status === "READY");
  const change = serving ? pendingChange(state, session) : undefined;
  const pending = change
    ? (change.request.type === "MERGE_TABLE" ? "Chờ duyệt ghép" : "Chờ duyệt tách")
    : undefined;
  const appearance = pending
    ? { ink: "#82435B", surface: "#F5E9EE", icon: "git-merge-outline" as const }
    : ready
      ? { ink: colors.success, surface: colors.successSoft, icon: "restaurant-outline" as const }
      : tableStatuses[status];
  return { ...appearance, status, serving, ready, pending };
}

export function SessionCard({
  session,
  onPress = () => openTable(session),
}: {
  session: TableSession;
  onPress?(): void;
}) {
  const { state } = useApp();
  const code = state.tables.find((t) => t.id === session.tableId)?.code ?? session.tableId;
  const { status, serving, ready, pending, ink, icon } = sessionAppearance(state, session);
  const details: string[] = [];
  if (ready) details.push("Có món sẵn sàng");
  if (pending) details.push(pending);
  if (status === "Chờ thanh toán") {
    const requestedAt = sessionBill(state, session.id)?.requestedAt;
    if (requestedAt) details.push("Gửi lúc " + timeLabel(requestedAt));
  } else if (status === "Cần dọn bàn") {
    details.push("Xác nhận sau khi dọn");
  } else if (serving && !details.length && sessionDrafts(state, session.id).length) {
    details.push("Có món trong giỏ");
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={["Mở bàn " + code, status, ...details].join(", ")}
      onPress={onPress}
      style={({ pressed }) => [
        tableCardStyles.card,
        { borderLeftColor: ink, backgroundColor: pressed ? colors.surface : colors.white },
      ]}
    >
      <View style={tableCardStyles.identity}>
        <Text style={tableCardStyles.code}>{code}</Text>
        <AppIcon name={icon} size={18} color={ink} />
      </View>
      <Text style={[tableCardStyles.status, { color: ink }]}>{status}</Text>
      {!!details.length && (
        <View style={tableCardStyles.details}>
          {details.map((detail) => (
            <Text key={detail} style={[ui.caption, { color: ink }]}>
              {detail}
            </Text>
          ))}
        </View>
      )}
    </Pressable>
  );
}

const tableCardStyles = StyleSheet.create({
  card: {
    flex: 1,
    minHeight: 96,
    padding: spacing.compact,
    gap: spacing.xs,
    borderRadius: radius.control,
    borderCurve: "continuous",
    borderLeftWidth: 3,
  },
  identity: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  code: { ...ui.heading, fontFamily: fonts.bold, flexShrink: 1, fontVariant: ["tabular-nums"] },
  status: { ...ui.label, fontFamily: fonts.bold },
  details: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingTop: spacing.xs,
    gap: spacing.xs,
  },
});

export function ItemRow({ item, onServe }: { item: OrderItem; onServe?: () => void }) {
  const { state } = useApp();
  const { act, error } = useWaiterAction();
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState("");
  const [serving, setServing] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const order = state.orders.find((o) => o.id === item.orderId);
  const session = state.tableSessions.find((s) => s.id === order?.sessionId);
  const request = state.requests.find((r) => r.type === "CANCEL_ITEM" && r.itemId === item.id);
  const canCancel =
    session &&
    canOrder(state, session) &&
    ["SUBMITTED", "PREPARING", "READY"].includes(item.status) &&
    request?.status !== "PENDING";
  const statusColor =
    item.status === "READY" || item.status === "SERVED"
      ? colors.success
      : item.status === "PREPARING"
        ? colors.warning
        : item.status === "REJECTED" || item.status === "CANCELLED" || item.status === "VOIDED"
          ? colors.danger
          : colors.info;
  const readyToServe = item.status === "READY" && !!onServe;
  const amount = money(item.unitPrice * item.quantity);
  return (
    <View
      style={{
        gap: 8,
        padding: 8,
        backgroundColor: colors.white,
        borderRadius: radius.control,
        borderCurve: "continuous",
        borderLeftWidth: 3,
        borderLeftColor: statusColor,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Chi tiết ${item.quantity} phần ${item.name}`}
          accessibilityState={{ expanded }}
          onPress={() => setExpanded(!expanded)}
          style={({ pressed }) => ({
            flex: 1,
            minWidth: 0,
            minHeight: 44,
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            opacity: pressed ? 0.65 : 1,
          })}
        >
          <FoodThumbnail itemId={item.menuItemId} name={item.name} size={36} />
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text style={[ui.label, { fontFamily: fonts.medium }]}>
              {item.quantity} × {item.name}
            </Text>
            <Text style={[ui.caption, { color: statusColor }]}>{ITEM_LABELS[item.status]}</Text>
            {!!item.note && <Text style={ui.caption}>{item.note}</Text>}
          </View>
          <AppIcon name={expanded ? "chevron-up" : "chevron-down"} size={14} color={colors.muted} />
        </Pressable>
        {readyToServe ? (
          <Button title="Đã mang" size="sm" onPress={() => setServing(true)} />
        ) : (
          <Text selectable style={[ui.caption, { maxWidth: "35%", textAlign: "right" }]}>
            {amount}
          </Text>
        )}
      </View>
      {expanded && (
        <View style={{ gap: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.border }}>
          {readyToServe && <Text style={ui.label}>{amount}</Text>}
          {!!item.rejectionReason && <Message>Bếp từ chối vì {item.rejectionReason}</Message>}
          {request && (
            <Text style={ui.caption}>
              Yêu cầu hủy ·{" "}
              {request.status === "PENDING"
                ? "Chờ duyệt"
                : request.status === "APPROVED"
                  ? "Đã duyệt"
                  : "Từ chối"}
              {request.decisionNote ? ` · ${request.decisionNote}` : ""}
            </Text>
          )}
          {canCancel &&
            (cancelling ? (
              <View style={{ gap: 8 }}>
                <Field
                  label="Lý do hủy"
                  multiline
                  maxLength={200}
                  value={reason}
                  onChangeText={setReason}
                />
                <Button
                  title={item.status === "SUBMITTED" ? "Hủy món ngay" : "Gửi yêu cầu hủy"}
                  onPress={() =>
                    act(
                      { type: "request-cancel", sessionId: session.id, itemId: item.id, reason },
                      () => {
                        setCancelling(false);
                        setReason("");
                      },
                    )
                  }
                />
                <Button title="Quay lại" variant="secondary" onPress={() => setCancelling(false)} />
              </View>
            ) : (
              <Button
                title={item.status === "SUBMITTED" ? "Hủy món" : "Yêu cầu hủy"}
                size="sm"
                variant="secondary"
                onPress={() => setCancelling(true)}
              />
            ))}
          {!!item.cancellationReason && !item.rejectionReason && (
            <Message>{item.cancellationReason}</Message>
          )}
          <Text style={ui.caption}>
            Gửi {timeLabel(item.submittedAt)}
            {item.readyAt ? ` · Xong ${timeLabel(item.readyAt)}` : ""}
            {item.servedAt ? ` · Phục vụ ${timeLabel(item.servedAt)}` : ""}
          </Text>
        </View>
      )}
      {!!error && <Message>{error}</Message>}
      {serving && onServe && (
        <ConfirmDialog
          title="Xác nhận đã phục vụ"
          message={`Bạn đã mang ${item.quantity} × ${item.name} cho bàn ${session ? tableCode(state.tables, session.tableId) : ""} đến khách?`}
          onCancel={() => setServing(false)}
          onConfirm={() => {
            setServing(false);
            onServe();
          }}
        />
      )}
    </View>
  );
}
export function AmountRow({ label, amount }: { label: string; amount: number }) {
  return (
    <View style={[ui.row, { justifyContent: "space-between", paddingVertical: 10 }]}>
      <Text style={ui.heading}>{label}</Text>
      <Text
        selectable
        style={[ui.heading, { color: colors.primary, fontVariant: ["tabular-nums"] }]}
      >
        {money(amount)}
      </Text>
    </View>
  );
}
