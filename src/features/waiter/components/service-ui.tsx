import { router, useLocalSearchParams } from "expo-router";
import { useState, type ReactNode } from "react";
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
  awaitingAcceptance,
  canCancelItem,
  cancelIsWithdrawal,
  cancelNeedsApproval,
  canViewSession,
  groupDrafts,
  groupLead,
  groupSessions,
  groupTitle,
  money,
  pendingChange,
  representativeSession,
  serviceLabel,
  sessionItems,
  tableCardSummary,
  tableTone,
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
/** Menu and cart of a merged group always open on its representative table. */
export function openServiceScreen(screen: "menu" | "cart", session: TableSession) {
  router.push({ pathname: `/waiter/${screen}`, params: { sessionId: session.id } });
}
/** Small status pill, the same shape everywhere a table shows a side state. */
export function StatusPill({
  label,
  ink,
  surface,
}: {
  label: string;
  ink: string;
  surface: string;
}) {
  return (
    <View
      style={{
        alignSelf: "flex-start",
        borderRadius: radius.control,
        borderCurve: "continuous",
        paddingHorizontal: spacing.sm,
        paddingVertical: 2,
        backgroundColor: surface,
      }}
    >
      <Text style={[ui.caption, { color: ink, fontFamily: fonts.medium }]}>{label}</Text>
    </View>
  );
}
const PENDING_PILL = { ink: colors.warning, surface: colors.warningSoft };
const guestCount = (state: ReceptionState, session: TableSession) => {
  const reservation = state.reservations.find((r) => r.id === session.reservationId);
  return session.guests ?? reservation?.actualGuests ?? reservation?.guests;
};
export function SessionHeading({
  session,
  detail = false,
}: {
  session: TableSession;
  detail?: boolean;
}) {
  const { state } = useApp();
  const [showTables, setShowTables] = useState(false);
  const members = groupSessions(state, session);
  const merged = members.length > 1;
  const representative = representativeSession(state, session);
  const guests = members.reduce((n, s) => n + (guestCount(state, s) ?? 0), 0);
  const table = state.tables.find((t) => t.id === representative.tableId);
  const reservation = state.reservations.find((r) => r.id === session.reservationId);
  const { status, ink, icon, pending } = sessionAppearance(state, session);
  const title = `Bàn ${groupTitle(state, session)}`;
  const codeOf = (s: TableSession) =>
    state.tables.find((t) => t.id === s.tableId)?.code ?? s.tableId;
  return (
    <View style={{ gap: 3 }}>
      <View style={ui.row}>
        {merged ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${title}. ${showTables ? "Ẩn" : "Xem"} các bàn trong nhóm`}
            accessibilityState={{ expanded: showTables }}
            onPress={() => setShowTables(!showTables)}
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              gap: 4,
              flexShrink: 1,
              opacity: pressed ? 0.65 : 1,
            })}
          >
            <Text accessibilityRole="header" style={detail ? ui.title : ui.heading}>
              {title}
            </Text>
            <AppIcon
              name={showTables ? "chevron-up" : "chevron-down"}
              size={16}
              color={colors.muted}
            />
          </Pressable>
        ) : (
          <Text accessibilityRole="header" style={detail ? ui.title : ui.heading}>
            {title}
          </Text>
        )}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 5, flexShrink: 1 }}>
          <AppIcon name={icon} size={16} color={ink} />
          <Text style={[ui.label, { color: ink, flexShrink: 1 }]}>{status}</Text>
        </View>
        {!!pending && <StatusPill label={pending} {...PENDING_PILL} />}
      </View>
      {merged && showTables && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.xs }}>
          {members.map((s) => (
            <StatusPill
              key={s.id}
              label={s.id === representative.id ? `${codeOf(s)} · đại diện` : codeOf(s)}
              ink={s.id === representative.id ? colors.primary : colors.ink}
              surface={s.id === representative.id ? colors.primarySoft : colors.surface}
            />
          ))}
        </View>
      )}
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
  // Colour follows the table's status only; a pending merge/split shows as a pill.
  const appearance =
    ready && serving
      ? { ink: colors.success, surface: colors.successSoft, icon: "restaurant-outline" as const }
      : tableStatuses[status];
  return { ...appearance, status, serving, ready, pending };
}

const TONES = {
  serving: { ink: colors.success, label: colors.success },
  waiting: { ink: colors.brandGold, label: colors.warning },
  payment: { ink: colors.danger, label: colors.danger },
  idle: { ink: colors.subtle, label: colors.muted },
} as const;
const READY_PILL = { ink: colors.success, surface: colors.successSoft };

export function SessionCard({
  session,
  onPress = () => openTable(session),
  showOwner = false,
  footer,
}: {
  session: TableSession;
  onPress?(): void;
  showOwner?: boolean;
  /** Actions shown inside the card, pinned to its bottom so cards in one row stay even. */
  footer?: ReactNode;
}) {
  const { state } = useApp();
  const members = groupSessions(state, session);
  const { status, ready, pending } = sessionAppearance(state, session);
  const tone = TONES[tableTone(state, session)];
  const { code, tables, unserved, total } = tableCardSummary(state, session);
  const waiting = awaitingAcceptance(state, session).length;
  const alerts: { label: string; ink: string; surface: string }[] = [];
  if (pending) alerts.push({ label: pending, ...PENDING_PILL });
  if (waiting > 0)
    alerts.push({
      label: tables > 1 ? `Chờ tiếp nhận ${waiting} bàn` : "Chờ tiếp nhận",
      ...PENDING_PILL,
    });
  if (ready) alerts.push({ label: "Có món sẵn", ...READY_PILL });
  const owners = showOwner
    ? state.employees
        .filter((e) => members.some((s) => s.waiterId === e.id))
        .map((e) => e.name)
        .join(", ")
    : "";
  const summary =
    unserved > 0 || total > 0
      ? `${unserved > 0 ? `${unserved} món chưa ra` : "Đã ra hết món"} · ${money(total)}`
      : groupDrafts(state, session).length
        ? "Có món trong giỏ"
        : "Chưa gọi món";

  const label = [
    `Mở bàn ${code}`,
    tables > 1 && `ghép ${tables} bàn`,
    status,
    summary,
    ...alerts.map((a) => a.label),
    owners && `Phụ trách: ${owners}`,
  ]
    .filter(Boolean)
    .join(", ");
  const content = (
    <>
      <View style={tableCardStyles.identity}>
        <Text numberOfLines={1} ellipsizeMode="tail" style={tableCardStyles.code}>
          {code}
        </Text>
        {tables > 1 && (
          <View style={tableCardStyles.groupBadge}>
            <Text numberOfLines={1} style={tableCardStyles.groupText}>
              {tables} bàn
            </Text>
          </View>
        )}
      </View>
      <View style={tableCardStyles.statusRow}>
        <View style={[tableCardStyles.dot, { backgroundColor: tone.ink }]} />
        <Text
          numberOfLines={1}
          ellipsizeMode="tail"
          style={[tableCardStyles.status, { color: tone.label }]}
        >
          {status}
        </Text>
      </View>
      <Text numberOfLines={1} ellipsizeMode="tail" style={tableCardStyles.summary}>
        {summary}
      </Text>
      {!!owners && (
        <Text numberOfLines={1} ellipsizeMode="tail" style={tableCardStyles.summary}>
          Phụ trách: {owners}
        </Text>
      )}
      {!!alerts.length && (
        <View style={tableCardStyles.alerts}>
          {alerts.map((alert) => (
            <View
              key={alert.label}
              style={[tableCardStyles.alert, { backgroundColor: alert.surface }]}
            >
              <Text
                numberOfLines={1}
                ellipsizeMode="tail"
                style={[tableCardStyles.alertText, { color: alert.ink }]}
              >
                {alert.label}
              </Text>
            </View>
          ))}
        </View>
      )}
    </>
  );
  const cardStyle = [tableCardStyles.card, { borderLeftColor: tone.ink }];

  if (!footer)
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={onPress}
        style={({ pressed }) => [
          cardStyle,
          { backgroundColor: pressed ? colors.surface : colors.white },
        ]}
      >
        {content}
      </Pressable>
    );

  // The footer's buttons sit outside the card's own pressable so screen readers reach them.
  return (
    <View style={[cardStyle, { backgroundColor: colors.white }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={onPress}
        style={({ pressed }) => [tableCardStyles.body, pressed && { opacity: 0.7 }]}
      >
        {content}
      </Pressable>
      <View style={tableCardStyles.footer}>{footer}</View>
    </View>
  );
}

const tableCardStyles = StyleSheet.create({
  card: {
    flex: 1,
    minWidth: 0,
    minHeight: 96,
    padding: spacing.compact,
    gap: 4,
    borderRadius: radius.control,
    borderCurve: "continuous",
    // Neutral outline for every card; only the thin left stripe carries the status colour.
    borderWidth: 1,
    borderColor: colors.border,
    borderLeftWidth: 3,
  },
  body: { gap: 4 },
  footer: { marginTop: "auto", paddingTop: spacing.xs, gap: spacing.xs },
  identity: { flexDirection: "row", alignItems: "center", gap: 6, minWidth: 0 },
  code: {
    ...ui.label,
    fontSize: 15,
    lineHeight: 20,
    fontFamily: fonts.bold,
    flexShrink: 1,
    fontVariant: ["tabular-nums"],
  },
  groupBadge: {
    flexShrink: 0,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: radius.control,
    backgroundColor: colors.surface,
  },
  groupText: { ...ui.caption, fontSize: 11, lineHeight: 15, fontFamily: fonts.medium },
  statusRow: { flexDirection: "row", alignItems: "center", gap: 6, minWidth: 0 },
  dot: { width: 8, height: 8, borderRadius: 4, flexShrink: 0 },
  status: { ...ui.caption, fontFamily: fonts.medium, flexShrink: 1 },
  summary: { ...ui.caption, color: colors.muted, fontVariant: ["tabular-nums"] },
  alerts: { flexDirection: "row", flexWrap: "wrap", gap: 4, marginTop: 2 },
  alert: {
    maxWidth: "100%",
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: radius.control,
    borderCurve: "continuous",
  },
  alertText: { ...ui.caption, fontSize: 11, lineHeight: 15, fontFamily: fonts.medium },
});

/** Common reasons from the guest or the floor; the waiter can still type any other. */
const CANCEL_REASONS = ["Khách đổi ý", "Khách chờ lâu", "Gọi nhầm món", "Món có vấn đề"];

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
  const needsApproval = cancelNeedsApproval(item);
  // The kitchen has not picked it up yet: one tap takes the dish back, no reason, and it leaves the list.
  const withdrawable = cancelIsWithdrawal(item);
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
            {!!item.note && (
              <Text style={ui.caption} numberOfLines={2} ellipsizeMode="tail">
                {item.note}
              </Text>
            )}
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
          {item.status === "REJECTED" && !!item.rejectionReason && (
            <Message>Bếp từ chối vì {item.rejectionReason}</Message>
          )}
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
          {canCancel && withdrawable && (
            <Button
              title="Hủy món"
              accessibilityLabel={`Hủy ${item.quantity} phần ${item.name}, bếp chưa làm`}
              size="sm"
              variant="secondary"
              onPress={() => act({ type: "request-cancel", sessionId: session.id, itemId: item.id })}
            />
          )}
          {canCancel &&
            !withdrawable &&
            (cancelling ? (
              <View style={{ gap: 8 }}>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                  {CANCEL_REASONS.map((r) => (
                    <Button
                      key={r}
                      title={r}
                      size="sm"
                      variant={reason === r ? "primary" : "secondary"}
                      onPress={() => setReason(r)}
                    />
                  ))}
                </View>
                <Field
                  label="Lý do hủy (chọn nhanh hoặc ghi rõ)"
                  multiline
                  maxLength={200}
                  value={reason}
                  onChangeText={setReason}
                />
                {needsApproval && (
                  <Text style={ui.caption}>
                    {item.status === "SERVED"
                      ? "Món đã ra: quản lý hoặc thu ngân duyệt rồi mới trừ khỏi hóa đơn."
                      : "Bếp đã làm món này: quản lý hoặc thu ngân duyệt rồi mới hủy. Trong lúc chờ, bếp vẫn làm tiếp."}
                  </Text>
                )}
                <Button
                  title={needsApproval ? "Gửi yêu cầu hủy" : "Hủy món ngay"}
                  disabled={!reason.trim()}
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
          {item.status === "CANCELLED" && !!item.cancellationReason && (
            <Message>Lý do hủy: {item.cancellationReason}</Message>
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
/** Longest note a dish may carry; the kitchen ticket cannot show more. */
export const NOTE_MAX_LENGTH = 120;

/** Small "n/120" counter that sits next to a note input. */
export function NoteCounter({ length }: { length: number }) {
  return (
    <Text
      accessibilityLabel={`${length} trên ${NOTE_MAX_LENGTH} ký tự`}
      style={[ui.caption, { alignSelf: "flex-end", padding: 8, color: colors.muted }]}
    >
      {length}/{NOTE_MAX_LENGTH}
    </Text>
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
