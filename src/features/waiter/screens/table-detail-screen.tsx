import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "@/components/ui/text";
import { Screen } from "@/components/layout/screen";
import {
  AppIcon,
  Button,
  ConfirmDialog,
  type IconName,
  Message,
  Section,
  SectionHeader,
  Select,
  ui,
} from "@/components/ui";
import type { ReceptionState } from "@/features/reservations/types";
import { useApp } from "@/store/app-store";
import { colors, fonts, radius, spacing } from "@/theme";
import { dateTimeLabel } from "@/utils/dates";
import {
  ItemRow,
  MissingSession,
  SessionHeading,
  sessionAppearance,
  openServiceScreen,
  useServiceSession,
  useWaiterAction,
} from "../components/service-ui";
import { GroupCleaning } from "../components/group-cleaning";
import { SessionOperations } from "../components/session-operations";
import {
  awaitingAcceptance,
  canChangeSession,
  canHandle,
  canOfferHelp,
  canOrder,
  groupDrafts,
  groupItems,
  groupSessions,
  isAssisting,
  isOwner,
  money,
  needsCleaning,
  representativeSession,
  sessionBill,
  sessionTotal,
} from "../selectors";
import type { TableSession } from "../types";

type ItemTab = "all" | "ready" | "other";

type ServiceAction = {
  id: "accept" | "cart" | "clean" | "release";
  key: string;
  title: string;
  icon: IconName;
  onPress(): void;
};

type NextStep = {
  title: string;
  detail?: string;
  icon: IconName;
  action?: ServiceAction["id"];
};

function nextStep(
  state: ReceptionState,
  session: TableSession,
  itemCount: number,
  draftPortions: number,
): NextStep | undefined {
  if (needsCleaning(state, session))
    return {
      title: "Dọn bàn",
      detail: "Xác nhận sau khi dọn xong để bàn sẵn sàng đón khách.",
      icon: "sparkles-outline",
      action: "clean",
    };
  if (session.closedAt)
    return {
      title: "Lượt phục vụ đã hoàn tất",
      detail: `Kết thúc lúc ${dateTimeLabel(session.closedAt)}`,
      icon: "checkmark-done-outline",
    };
  if (!session.acceptedAt)
    return {
      title: "Nhận bàn để bắt đầu",
      detail: "Khách đặt đã đến và đang chờ nhận bàn.",
      icon: "hand-left-outline",
      action: "accept",
    };

  const bill = sessionBill(state, session.id);
  if (bill?.status === "PAID")
    return {
      title: "Hóa đơn đã thanh toán",
      icon: "checkmark-circle-outline",
    };
  if (session.paymentRequested || bill?.status === "PAYMENT_REQUESTED") return;
  if (!canOrder(state, session)) return;
  if (draftPortions)
    return {
      title: `Gửi ${draftPortions} phần món trong giỏ`,
      detail: "Kiểm tra giỏ trước khi gửi món cho bếp.",
      icon: "basket-outline",
      action: "cart",
    };
  if (itemCount) return;
  return {
    title: "Gọi món cho khách",
    icon: "restaurant-outline",
  };
}

export default function WaiterTableDetailScreen() {
  const session = useServiceSession();
  const { state } = useApp();
  if (!session) return <MissingSession />;
  const members = groupSessions(state, session);
  return members.length > 1 && needsCleaning(state, session) ? (
    <GroupCleaning key={session.id} members={members} />
  ) : (
    <TableDetail key={session.id} session={session} />
  );
}

function TableDetail({ session }: { session: TableSession }) {
  const { state, runWaiter, assist } = useApp();
  const { act, error, setError } = useWaiterAction();
  const [selectedTab, setSelectedTab] = useState<ItemTab>();
  const [confirmItems, setConfirmItems] = useState<string[]>([]);
  const [servingAll, setServingAll] = useState(false);
  const [releasing, setReleasing] = useState(false);
  // A merged group is one bill: one list of dishes, one cart, ordered on its representative table.
  const members = groupSessions(state, session);
  const scope = members;
  const focus = representativeSession(state, session);
  const canCoordinate = canChangeSession(state, session);
  const reservation = state.reservations.find((r) => r.id === session.reservationId);
  const ownerName = (s: TableSession) =>
    state.employees.find((e) => e.id === s.waiterId)?.name ??
    (isOwner(state, s) ? state.session?.name : undefined);
  const owners = [...new Set(scope.map(ownerName).filter(Boolean))];
  const helping = [
    ...new Set(
      scope
        .filter((s) => isAssisting(state, s))
        .map(ownerName)
        .filter(Boolean),
    ),
  ];
  const helpable = scope.filter((s) => canOfferHelp(state, s));
  const bill = sessionBill(state, focus.id);
  const paymentLabel =
    bill?.status === "PAID"
      ? "Đã thanh toán"
      : bill || focus.paymentRequested
        ? "Chưa thanh toán"
        : "Chưa có thông tin thanh toán";
  const orderable = canOrder(state, focus);
  const items = groupItems(state, session);
  const sessionOfItem = (item: (typeof items)[number]) => {
    const order = state.orders.find((o) => o.id === item.orderId);
    return members.find((s) => s.id === order?.sessionId) ?? focus;
  };
  const canServe = (s: TableSession) => canHandle(state, s) && !!s.acceptedAt && !s.closedAt;
  const readyItems = items.filter((item) => item.status === "READY");
  const servableItems = readyItems.filter((item) => canServe(sessionOfItem(item)));
  const readyPortions = readyItems.reduce((sum, i) => sum + i.quantity, 0);
  const draftPortions = groupDrafts(state, session).reduce((sum, i) => sum + i.quantity, 0);
  const step = servableItems.length
    ? undefined
    : nextStep(state, focus, items.length, draftPortions);
  const { ink, surface } = sessionAppearance(state, focus);
  const cookingItems = items.filter(
    (item) => item.status === "SUBMITTED" || item.status === "PREPARING",
  );
  const activeTab = selectedTab ?? (readyItems.length ? "ready" : "all");
  const activeItems =
    activeTab === "ready" ? readyItems : activeTab === "other" ? cookingItems : items;
  const itemFilters = [
    { value: "all", label: `Hiện tại · ${items.length} món` },
    { value: "ready", label: `Món sẵn sàng · ${readyPortions} phần` },
    { value: "other", label: `Đang làm · ${cookingItems.length} món` },
  ];
  const itemsToConfirm = servableItems.filter((item) => confirmItems.includes(item.id));
  const portionsToConfirm = itemsToConfirm.reduce((sum, item) => sum + item.quantity, 0);
  const notes = [reservation?.notes, reservation?.specialRequests].filter(Boolean);
  const total = scope.reduce((sum, s) => sum + sessionTotal(state, s.id), 0);

  const actions: ServiceAction[] = [];
  // One merged group is one bill and one waiter, so a single button takes every table of it.
  const waiting = awaitingAcceptance(state, session);
  if (waiting.length)
    actions.push({
      id: "accept",
      key: "accept-group",
      title: waiting.length > 1 ? `Tiếp nhận cả ${waiting.length} bàn` : "Tiếp nhận phục vụ bàn",
      icon: "hand-left-outline",
      onPress: () =>
        act({ type: "accept-tables", sessionIds: waiting.map((s) => s.id) }, () =>
          openServiceScreen("menu", focus),
        ),
    });
  if (orderable && draftPortions)
    actions.push({
      id: "cart",
      key: "cart",
      title: `Mở giỏ · ${draftPortions} phần`,
      icon: "basket-outline",
      onPress: () => openServiceScreen("cart", focus),
    });
  for (const s of scope) {
    if (canHandle(state, s) && needsCleaning(state, s))
      actions.push({
        id: "clean",
        key: `clean-${s.id}`,
        title: "Đã dọn",
        icon: "checkmark-done-outline",
        onPress: () => act({ type: "clean", sessionId: s.id, confirmed: true }),
      });
  }
  // Guests left without ordering: no dish, no cart, nothing paid. The waiter frees the table (the
  // whole group when tables are merged); a bill with dishes (or a deposit, checked by the server)
  // goes to the cashier instead.
  const billableItems = items.filter(
    (item) => !["REJECTED", "CANCELLED", "VOIDED"].includes(item.status),
  );
  if (
    members.every((member) => isOwner(state, member)) &&
    !focus.closedAt &&
    bill?.status !== "PAID" &&
    !billableItems.length &&
    !draftPortions
  )
    actions.push({
      id: "release",
      key: `release-${focus.id}`,
      title: "Hủy bàn",
      icon: "close-circle-outline",
      onPress: () => setReleasing(true),
    });
  const primary = actions.find((action) => action.id === step?.action);
  const more = actions.filter((action) => action !== primary);

  async function serveAll() {
    setConfirmItems([]);
    setServingAll(true);
    setError("");
    try {
      await runWaiter({ type: "serve-items", itemIds: itemsToConfirm.map((item) => item.id) });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Vui lòng thử lại.");
    } finally {
      setServingAll(false);
    }
  }

  function renderItem(item: (typeof items)[number]) {
    const owner = sessionOfItem(item);
    return (
      <ItemRow
        key={item.id}
        item={item}
        serveLabel={isOwner(state, owner) ? "Mang món" : "Mang hộ"}
        onServe={
          canServe(owner) && !servingAll
            ? () => act({ type: "serve", sessionId: owner.id, itemId: item.id })
            : undefined
        }
      />
    );
  }

  // Dishes go to the bill: the waiter never picks a table to order for.
  const footer = orderable && (
    <View style={styles.footer}>
      <Button
        title="Gọi món"
        icon="restaurant-outline"
        disabled={servingAll}
        onPress={() => openServiceScreen("menu", focus)}
      />
    </View>
  );

  return (
    <Screen contentContainerStyle={styles.content} footer={footer}>
      <SessionHeading session={session} detail />
      {!!error && <Message>{error}</Message>}
      {!!helping.length && <Message kind="info">Đang làm hộ {helping.join(", ")}</Message>}
      {!!helpable.length && (
        <Button
          title={members.length > 1 ? "Hỗ trợ nhóm bàn này" : "Hỗ trợ bàn này"}
          icon="hand-left-outline"
          variant="secondary"
          onPress={() => assist(helpable.map((s) => s.id))}
        />
      )}
      <Select
        compact
        label="Xem món"
        value={activeTab}
        options={itemFilters}
        onChange={(value) => setSelectedTab(value as ItemTab)}
      />
      {step && (
        <View style={styles.focus}>
          <View style={styles.taskSummary}>
            <View style={[styles.focusIcon, { backgroundColor: surface }]}>
              <AppIcon name={step.icon} size={17} color={ink} />
            </View>
            <View style={styles.focusText}>
              <Text accessibilityRole="header" style={[styles.taskTitle, { color: ink }]}>
                {step.title}
              </Text>
              {!!step.detail && <Text style={ui.caption}>{step.detail}</Text>}
            </View>
          </View>
          {primary && (
            <Button
              title={primary.title}
              icon={primary.icon}
              onPress={primary.onPress}
            />
          )}
        </View>
      )}
      {confirmItems.length > 0 && (
        <ConfirmDialog
          title="Xác nhận mang hết món sẵn sàng"
          message={
            portionsToConfirm
              ? `Bạn đã mang đủ ${portionsToConfirm} phần món sẵn sàng ra bàn?`
              : "Các món đã chọn không còn ở trạng thái sẵn sàng."
          }
          validate={() => (portionsToConfirm ? undefined : "Vui lòng quay lại danh sách món.")}
          onCancel={() => setConfirmItems([])}
          onConfirm={serveAll}
        />
      )}
      {!!notes.length && (
        <View style={styles.notes}>
          <AppIcon name="document-text-outline" size={18} color={colors.warning} />
          <View style={styles.focusText}>
            <Text style={styles.noteLabel}>Lưu ý của khách</Text>
            <Text style={ui.label}>{notes.join("\n")}</Text>
          </View>
        </View>
      )}
      <View style={styles.items}>
        <SectionHeader title="Danh sách món" />
        {activeTab === "ready" && !!servableItems.length && (
          <Button
            title="Mang hết"
            accessibilityLabel="Mang hết món sẵn sàng"
            icon="checkmark-done-outline"
            size="sm"
            disabled={servingAll}
            onPress={() => setConfirmItems(servableItems.map((item) => item.id))}
          />
        )}
        {activeItems.length ? (
          activeItems.map(renderItem)
        ) : (
          <Text style={ui.muted}>
            {activeTab === "ready"
              ? "Chưa có món sẵn sàng để mang."
              : activeTab === "other" && items.length
                ? "Chưa có món đang làm."
                : "Chưa có món đã gửi."}
          </Text>
        )}
      </View>
      <View style={styles.total}>
        <View style={styles.focusText}>
          <Text style={ui.label}>{members.length > 1 ? "Tổng cả nhóm" : "Tổng tạm tính"}</Text>
          <Text style={ui.caption}>{paymentLabel}</Text>
        </View>
        <Text selectable style={styles.amount}>
          {money(total)}
        </Text>
      </View>
      {!!more.length && (
        <View style={styles.moreActions}>
          {more.map((action) => (
            <Button
              key={action.key}
              title={action.title}
              icon={action.icon}
              onPress={action.onPress}
              variant="secondary"
              size="sm"
              style={styles.compactButton}
            />
          ))}
        </View>
      )}
      {canCoordinate && (
        <Section title="Ghép / tách bàn" collapsible>
          <SessionOperations key={session.id} session={session} />
        </Section>
      )}
      <Section title="Thông tin lượt phục vụ" collapsible>
        <Text style={ui.text}>
          {reservation?.customer.name || session.guestName || "Khách tại bàn"}
        </Text>
        <Text style={ui.muted}>Bắt đầu lượt lúc {dateTimeLabel(session.handedOverAt)}</Text>
        <Text style={ui.muted}>Phụ trách: {owners.join(", ") || "Chưa tiếp nhận"}</Text>
      </Section>
      {releasing && (
        <ConfirmDialog
          title="Hủy bàn"
          message={
            members.length > 1
              ? `Khách về mà chưa gọi món nào. Cả ${members.length} bàn của nhóm ghép sẽ được trả về trạng thái trống, không cần thu tiền.`
              : "Khách về mà chưa gọi món nào. Bàn sẽ được trả về trạng thái trống, không cần thu tiền."
          }
          confirmLabel="Hủy bàn"
          onCancel={() => setReleasing(false)}
          onConfirm={() => {
            setReleasing(false);
            act({ type: "release-table", sessionId: focus.id });
          }}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { maxWidth: 720, paddingTop: spacing.compact, gap: spacing.compact },
  // Text on top, the primary action full width underneath, so long copy never squeezes the button.
  focus: { gap: spacing.sm },
  taskSummary: {
    flexDirection: "row",
    alignItems: "flex-start",
    minWidth: 0,
    gap: spacing.sm,
  },
  focusIcon: {
    width: 28,
    height: 28,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.control,
    borderCurve: "continuous",
  },
  focusText: { flex: 1, minWidth: 0, gap: spacing.xs },
  taskTitle: { ...ui.label, fontFamily: fonts.bold },
  compactButton: { alignSelf: "flex-start", maxWidth: "100%" },
  moreActions: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  footer: { width: "100%", maxWidth: 720, alignSelf: "center", gap: spacing.sm },
  notes: {
    flexDirection: "row",
    gap: spacing.sm,
    padding: spacing.compact,
    borderRadius: radius.control,
    borderCurve: "continuous",
    backgroundColor: colors.warningSoft,
  },
  noteLabel: { ...ui.caption, fontFamily: fonts.bold, color: colors.warning },
  items: { gap: spacing.sm },
  total: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: spacing.sm,
    padding: spacing.compact,
    borderRadius: radius.control,
    borderCurve: "continuous",
    backgroundColor: colors.primarySoft,
  },
  amount: { ...ui.heading, color: colors.primary, fontVariant: ["tabular-nums"], flexShrink: 1 },
});
