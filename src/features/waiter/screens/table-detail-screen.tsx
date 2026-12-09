import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { Text } from "@/components/ui/text";
import { Screen } from "@/components/layout/screen";
import {
  AppIcon,
  Button,
  ConfirmDialog,
  FilterChip,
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
  groupLabel,
  groupSessions,
  isAssisting,
  isOwner,
  money,
  needsCleaning,
  pendingChange,
  sessionBill,
  sessionDrafts,
  sessionItems,
  sessionTotal,
} from "../selectors";
import type { TableSession } from "../types";

type ItemTab = "all" | "ready" | "other";

type ServiceAction = {
  id: "accept" | "cart" | "clean";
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
  const [selectedTable, setSelectedTable] = useState("all");
  const [confirmItems, setConfirmItems] = useState<string[]>([]);
  const [servingAll, setServingAll] = useState(false);
  const members = groupSessions(state, session);
  const merged = members.length > 1;
  const picked = merged ? members.find((s) => s.id === selectedTable) : undefined;
  // "Tất cả" covers every table of the group; the rest of the screen follows the picked one.
  const scope = picked ? [picked] : members;
  const focus = picked ?? session;
  const combined = scope.length > 1;
  const codeOf = (s: TableSession) =>
    state.tables.find((t) => t.id === s.tableId)?.code ?? s.tableId;
  const canCoordinate = !combined && canChangeSession(state, focus);
  const pending = canCoordinate && pendingChange(state, focus);
  const reservation = state.reservations.find((r) => r.id === focus.reservationId);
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
  const orderable = scope.filter((s) => canOrder(state, s));
  const items = scope.flatMap((s) => sessionItems(state, s.id));
  const sessionOfItem = (item: (typeof items)[number]) => {
    const order = state.orders.find((o) => o.id === item.orderId);
    return members.find((s) => s.id === order?.sessionId) ?? focus;
  };
  const canServe = (s: TableSession) => canHandle(state, s) && !!s.acceptedAt && !s.closedAt;
  const readyItems = items.filter((item) => item.status === "READY");
  const servableItems = readyItems.filter((item) => canServe(sessionOfItem(item)));
  const readyPortions = readyItems.reduce((sum, i) => sum + i.quantity, 0);
  const draftPortionsOf = (s: TableSession) =>
    sessionDrafts(state, s.id).reduce((sum, i) => sum + i.quantity, 0);
  const draftPortions = draftPortionsOf(focus);
  const step =
    servableItems.length || combined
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
  const waiting = combined ? awaitingAcceptance(state, session) : [];
  if (waiting.length > 1)
    actions.push({
      id: "accept",
      key: "accept-group",
      title: `Tiếp nhận cả ${waiting.length} bàn`,
      icon: "hand-left-outline",
      onPress: () => act({ type: "accept-tables", sessionIds: waiting.map((s) => s.id) }),
    });
  for (const s of scope) {
    const of = combined ? ` · Bàn ${codeOf(s)}` : "";
    if (waiting.length <= 1 && !s.acceptedAt && !s.closedAt)
      actions.push({
        id: "accept",
        key: `accept-${s.id}`,
        title: `Tiếp nhận phục vụ bàn${of}`,
        icon: "hand-left-outline",
        onPress: () => act({ type: "accept", sessionId: s.id }),
      });
    if (canOrder(state, s) && draftPortionsOf(s))
      actions.push({
        id: "cart",
        key: `cart-${s.id}`,
        title: `Mở giỏ · ${draftPortionsOf(s)} phần${of}`,
        icon: "basket-outline",
        onPress: () => openServiceScreen("cart", s),
      });
    if (canHandle(state, s) && needsCleaning(state, s))
      actions.push({
        id: "clean",
        key: `clean-${s.id}`,
        title: "Đã dọn",
        icon: "checkmark-done-outline",
        onPress: () => act({ type: "clean", sessionId: s.id, confirmed: true }),
      });
  }
  const primary = actions.find((action) => action.id === step?.action);
  // The combined view has no single next step, so its per-table actions stay in plain sight.
  const shortcuts = combined ? actions : [];
  const more = combined ? [] : actions.filter((action) => action !== primary);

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

  // The combined tab records new dishes on the first table of the group that can order.
  const footer = !!orderable.length && (
    <View style={styles.footer}>
      <Button
        title={items.length ? "Gọi thêm món" : "Gọi món"}
        icon="restaurant-outline"
        disabled={servingAll}
        onPress={() => openServiceScreen("menu", orderable[0], combined)}
      />
    </View>
  );

  return (
    <Screen contentContainerStyle={styles.content} footer={footer}>
      <SessionHeading session={focus} detail group={combined} />
      {merged && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.tableTabs}
          contentContainerStyle={styles.tableTabRow}
        >
          {[{ id: "all", name: "Tất cả" }]
            .concat(members.map((s) => ({ id: s.id, name: codeOf(s) })))
            .map((tab) => (
              <FilterChip
                key={tab.id}
                title={tab.name}
                selected={(picked?.id ?? "all") === tab.id}
                onPress={() => setSelectedTable(tab.id)}
              />
            ))}
        </ScrollView>
      )}
      {!!error && <Message>{error}</Message>}
      {!!helping.length && <Message kind="info">Đang làm hộ {helping.join(", ")}</Message>}
      {!!helpable.length && (
        <Button
          title={combined ? `Hỗ trợ bàn ${groupLabel(helpable.map(codeOf))}` : "Hỗ trợ bàn này"}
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
      {!!shortcuts.length && (
        <View style={styles.moreActions}>
          {shortcuts.map((action) => (
            <Button
              key={action.key}
              title={action.title}
              icon={action.icon}
              onPress={action.onPress}
              size="sm"
              style={styles.compactButton}
            />
          ))}
        </View>
      )}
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
              size="sm"
              style={styles.compactButton}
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
          combined ? (
            scope.map((s) => {
              const rows = activeItems.filter((item) => sessionOfItem(item).id === s.id);
              return rows.length ? (
                <View key={s.id} style={styles.items}>
                  <Text style={styles.taskTitle}>Bàn {codeOf(s)}</Text>
                  {rows.map(renderItem)}
                </View>
              ) : null;
            })
          ) : (
            activeItems.map(renderItem)
          )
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
          <Text style={ui.label}>{combined ? "Tổng cả nhóm" : "Tổng tạm tính"}</Text>
          <Text style={ui.caption}>{paymentLabel}</Text>
        </View>
        <Text selectable style={styles.amount}>
          {money(total)}
        </Text>
      </View>
      {(!!more.length || canCoordinate) && (
        <Section title="Thao tác khác" collapsible>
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
            <Section
              title={pending ? "Ghép / tách bàn · Chờ duyệt" : "Ghép / tách bàn"}
              collapsible
            >
              <SessionOperations key={focus.id} session={focus} />
            </Section>
          )}
        </Section>
      )}
      <Section title="Thông tin lượt phục vụ" collapsible>
        <Text style={ui.text}>
          {reservation?.customer.name || focus.guestName || "Khách tại bàn"}
        </Text>
        <Text style={ui.muted}>Bắt đầu lượt lúc {dateTimeLabel(focus.handedOverAt)}</Text>
        <Text style={ui.muted}>Phụ trách: {owners.join(", ") || "Chưa tiếp nhận"}</Text>
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { maxWidth: 720, paddingTop: spacing.compact, gap: spacing.compact },
  focus: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: spacing.sm,
  },
  taskSummary: {
    flexDirection: "row",
    alignItems: "flex-start",
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 210,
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
  tableTabs: { flexGrow: 0 },
  tableTabRow: { gap: spacing.sm },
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
