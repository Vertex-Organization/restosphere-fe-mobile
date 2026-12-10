import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/components/ui/text";
import { AppIcon, Button, EmptyState, Field, Message, ui, type IconName } from "@/components/ui";
import type { ReceptionState } from "@/features/reservations/types";
import { Screen } from "@/components/layout/screen";
import { useApp } from "@/store/app-store";
import { colors, fonts, radius, spacing } from "@/theme";
import { timeLabel } from "@/utils/dates";
import { ITEM_LABELS } from "@/features/orders/labels";
import type { OrderItem } from "@/features/orders/types";
import { FoodThumbnail } from "@/features/menu/components/food-thumbnail";
import {
  canCancelItem,
  cancelBlockedNote,
  canViewSession,
  groupLabel,
  groupLead,
  groupSessions,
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
/** `group` marks an order taken for the whole merged group and kept on this one table. */
export function openServiceScreen(screen: "menu" | "cart", session: TableSession, group = false) {
  router.push({
    pathname: `/waiter/${screen}`,
    params: { sessionId: session.id, ...(group && { group: "1" }) },
  });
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
        Ghép {codes.length > 2 ? groupLabel(codes) : codes.join(", ")}
      </Text>
    </View>
  );
}
const guestCount = (state: ReceptionState, session: TableSession) => {
  const reservation = state.reservations.find((r) => r.id === session.reservationId);
  return session.guests ?? reservation?.actualGuests ?? reservation?.guests;
};
export function SessionHeading({
  session,
  detail = false,
  group = false,
}: {
  session: TableSession;
  detail?: boolean;
  /** Head the whole merged group instead of this one table. */
  group?: boolean;
}) {
  const { state } = useApp();
  const members = group ? groupSessions(state, session) : [session];
  const codes = members.map((s) => state.tables.find((t) => t.id === s.tableId)?.code ?? s.tableId);
  const guests = members.reduce((n, s) => n + (guestCount(state, s) ?? 0), 0);
  const mergedCodes = sharedBillSessions(state, session).map((m) => m.code);
  const table = state.tables.find((t) => t.id === session.tableId);
  const reservation = state.reservations.find((r) => r.id === session.reservationId);
  const { status, ink, icon, pending } = sessionAppearance(state, session);
  return (
    <View style={{ gap: 3 }}>
      <View style={ui.row}>
        <Text accessibilityRole="header" style={detail ? ui.title : ui.heading}>
          Bàn {groupLabel(codes)}
        </Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 5, flexShrink: 1 }}>
          <AppIcon name={icon} size={16} color={ink} />
          <Text style={[ui.label, { color: ink, flexShrink: 1 }]}>
            {detail && pending ? `${status} · ${pending}` : status}
          </Text>
        </View>
        {!group && !!mergedCodes.length && <MergeBadge codes={mergedCodes} />}
      </View>
      <Text style={ui.muted}>
        {[
          state.areas.find((a) => a.id === table?.areaId)?.name,
          `${guests || "—"} khách`,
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
  "Đã thanh toán": {
    ink: colors.success,
    surface: colors.successSoft,
    icon: "checkmark-circle-outline",
  },
  "Cần dọn bàn": { ink: colors.warning, surface: colors.warningSoft, icon: "sparkles-outline" },
  "Đã hoàn tất": { ink: colors.muted, surface: colors.surface, icon: "checkmark-done-outline" },
} satisfies Record<string, { ink: string; surface: string; icon: IconName }>;

export function sessionAppearance(state: ReceptionState, session: TableSession) {
  const members = groupSessions(state, session);
  const status = serviceLabel(state, groupLead(state, session));
  const serving = status === "Đang phục vụ";
  const ready = members.some((member) =>
    sessionItems(state, member.id).some((item) => item.status === "READY"),
  );
  const change = serving ? pendingChange(state, session) : undefined;
  const pending = change
    ? change.request.type === "MERGE_TABLE"
      ? "Chờ duyệt ghép"
      : "Chờ duyệt tách"
    : undefined;
  const appearance = pending
    ? { ink: "#82435B", surface: "#F5E9EE", icon: "git-merge-outline" as const }
    : ready && serving
      ? { ink: colors.success, surface: colors.successSoft, icon: "restaurant-outline" as const }
      : tableStatuses[status];
  return { ...appearance, status, serving, ready, pending };
}

/** Tables on one shared bill get the same border colour so the group is easy to spot. */
const MERGE_GROUP_INKS = [colors.primary, colors.info, colors.brandGold, "#82435B", colors.success];
export function mergeGroupInk(billId?: string) {
  let hash = 0;
  for (const ch of billId ?? "") hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return MERGE_GROUP_INKS[hash % MERGE_GROUP_INKS.length];
}

export function SessionCard({
  session,
  onPress = () => openTable(session),
  showOwner = false,
}: {
  session: TableSession;
  onPress?(): void;
  showOwner?: boolean;
}) {
  const { state } = useApp();
  const members = groupSessions(state, session);
  const { status, serving, ready, pending, ink } = sessionAppearance(state, session);
  const groupInk = members.length > 1 ? mergeGroupInk(session.billId) : undefined;
  const codes = members.map((s) => state.tables.find((t) => t.id === s.tableId)?.code ?? s.tableId);
  const cleaningGroup = status === "Cần dọn bàn" && members.length > 1;
  const title = cleaningGroup ? `Cần dọn · ${groupLabel(codes)}` : groupLabel(codes);
  const details: string[] = [];
  if (ready) details.push("Có món sẵn sàng");
  if (pending) details.push(pending);
  if (status === "Chờ thanh toán") {
    const requestedAt = sessionBill(state, session.id)?.requestedAt;
    if (requestedAt) details.push("Gửi lúc " + timeLabel(requestedAt));
  } else if (status === "Cần dọn bàn") {
    details.push("Xác nhận sau khi dọn");
  } else if (serving && !details.length && members.some((s) => sessionDrafts(state, s.id).length)) {
    details.push("Có món trong giỏ");
  }
  if (showOwner) {
    const owners = state.employees
      .filter((e) => members.some((s) => s.waiterId === e.id))
      .map((e) => e.name);
    if (owners.length) details.push(`Phụ trách: ${owners.join(", ")}`);
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={["Mở bàn " + codes.join(" + "), status, ...details].join(", ")}
      onPress={onPress}
      style={({ pressed }) => [
        tableCardStyles.card,
        { borderLeftColor: ink, backgroundColor: pressed ? colors.surface : colors.white },
        groupInk && {
          borderWidth: 3,
          borderColor: groupInk,
          backgroundColor: pressed ? colors.surface : `${groupInk}1A`,
        },
      ]}
    >
      {groupInk && (
        <View style={[tableCardStyles.mergeTag, { backgroundColor: groupInk }]}>
          <AppIcon name="git-merge-outline" size={12} color={colors.white} />
          <Text style={[ui.caption, { color: colors.white, fontFamily: fonts.bold }]}>
            Ghép bàn
          </Text>
        </View>
      )}
      <View style={tableCardStyles.identity}>
        <Text style={tableCardStyles.code}>{title}</Text>
      </View>
      {!cleaningGroup && <Text style={[tableCardStyles.status, { color: ink }]}>{status}</Text>}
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
  mergeTag: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.control,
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

export function ItemRow({
  item,
  onServe,
  serveLabel = "Mang món",
}: {
  item: OrderItem;
  onServe?: () => void;
  serveLabel?: "Mang món" | "Mang hộ";
}) {
  const { state } = useApp();
  const { act, error } = useWaiterAction();
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState("");
  const [expanded, setExpanded] = useState(false);
  const order = state.orders.find((o) => o.id === item.orderId);
  const session = state.tableSessions.find((s) => s.id === order?.sessionId);
  const request = state.requests.find((r) => r.type === "CANCEL_ITEM" && r.itemId === item.id);
  const canCancel = session && canCancelItem(state, session, item) && request?.status !== "PENDING";
  const cancelNote = session ? cancelBlockedNote(state, session, item) : "";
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
          <Button
            title={serveLabel}
            accessibilityLabel={`${serveLabel} ${item.quantity} phần ${item.name}`}
            size="sm"
            onPress={onServe}
          />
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
                  title="Hủy món ngay"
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
                title="Hủy món"
                size="sm"
                variant="secondary"
                onPress={() => setCancelling(true)}
              />
            ))}
          {!!cancelNote && <Text style={ui.caption}>{cancelNote}</Text>}
          {!!item.cancellationReason && !item.rejectionReason && (
            <Message>{item.cancellationReason}</Message>
          )}
          <Text style={ui.caption}>
            Gửi {timeLabel(item.submittedAt)}
            {item.readyAt ? ` · Xong ${timeLabel(item.readyAt)}` : ""}
            {item.servedAt ? ` · Mang lúc ${timeLabel(item.servedAt)}` : ""}
          </Text>
        </View>
      )}
      {!!error && <Message>{error}</Message>}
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
