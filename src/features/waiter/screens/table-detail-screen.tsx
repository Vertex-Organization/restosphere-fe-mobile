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
import { SessionOperations } from "../components/session-operations";
import {
  canChangeSession,
  canOrder,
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
  return session ? <TableDetail key={session.id} session={session} /> : <MissingSession />;
}

function TableDetail({ session }: { session: TableSession }) {
  const { state, runWaiter } = useApp();
  const { act, error, setError } = useWaiterAction();
  const [selectedTab, setSelectedTab] = useState<ItemTab>();
  const [confirmItems, setConfirmItems] = useState<string[]>([]);
  const [servingAll, setServingAll] = useState(false);
  const canCoordinate = canChangeSession(state, session);
  const pending = canCoordinate && pendingChange(state, session);
  const reservation = state.reservations.find((r) => r.id === session.reservationId);
  const waiter = state.employees.find((e) => e.id === session.waiterId);
  const mine = session.waiterId === state.session?.id;
  const cleaning = mine && needsCleaning(state, session);
  const bill = sessionBill(state, session.id);
  const paymentLabel =
    bill?.status === "PAID"
      ? "Đã thanh toán"
      : bill || session.paymentRequested
        ? "Chưa thanh toán"
        : "Chưa có thông tin thanh toán";
  const ordering = canOrder(state, session);
  const items = sessionItems(state, session.id);
  const canServe = mine && !session.closedAt;
  const readyItems = items.filter((item) => item.status === "READY");
  const readyPortions = readyItems.reduce((sum, i) => sum + i.quantity, 0);
  const draftPortions = sessionDrafts(state, session.id).reduce((sum, i) => sum + i.quantity, 0);
  const canServeReadyItems =
    canServe &&
    !!session.acceptedAt &&
    !cleaning &&
    !session.paymentRequested &&
    bill?.status !== "PAID" &&
    bill?.status !== "PAYMENT_REQUESTED" &&
    readyItems.length > 0;
  const step = canServeReadyItems
    ? undefined
    : nextStep(state, session, items.length, draftPortions);
  const { ink, surface } = sessionAppearance(state, session);
  const otherItems = items.filter((item) => item.status !== "READY");
  const activeTab = selectedTab ?? (readyItems.length ? "ready" : "all");
  const activeItems =
    activeTab === "ready" ? readyItems : activeTab === "other" ? otherItems : items;
  const itemFilters = [
    { value: "all", label: `Hiện tại · ${items.length} món` },
    { value: "ready", label: `Món sẵn sàng · ${readyPortions} phần` },
    { value: "other", label: `Đang làm · ${otherItems.length} món` },
  ];
  const itemsToConfirm = canServeReadyItems
    ? readyItems.filter((item) => confirmItems.includes(item.id))
    : [];
  const portionsToConfirm = itemsToConfirm.reduce((sum, item) => sum + item.quantity, 0);
  const notes = [reservation?.notes, reservation?.specialRequests].filter(Boolean);

  const actions: ServiceAction[] = [];
  if (!session.acceptedAt)
    actions.push({
      id: "accept",
      title: "Tiếp nhận phục vụ bàn",
      icon: "hand-left-outline",
      onPress: () => act({ type: "accept", sessionId: session.id }),
    });
  if (ordering && draftPortions)
    actions.push({
      id: "cart",
      title: `Mở giỏ · ${draftPortions} phần`,
      icon: "basket-outline",
      onPress: () => openServiceScreen("cart", session),
    });
  if (cleaning)
    actions.push({
      id: "clean",
      title: "Đã dọn",
      icon: "checkmark-done-outline",
      onPress: () => act({ type: "clean", sessionId: session.id, confirmed: true }),
    });
  const primary = actions.find((action) => action.id === step?.action);
  const more = actions.filter((action) => action !== primary);

  async function serveAll() {
    setConfirmItems([]);
    setServingAll(true);
    setError("");
    let servedPortions = 0;
    try {
      for (const item of itemsToConfirm) {
        await runWaiter({ type: "serve", sessionId: session.id, itemId: item.id });
        servedPortions += item.quantity;
      }
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Vui lòng thử lại.";
      setError(`Đã cập nhật ${servedPortions}/${portionsToConfirm} phần. ${message}`);
    } finally {
      setServingAll(false);
    }
  }

  function renderItem(item: (typeof items)[number]) {
    return (
      <ItemRow
        key={item.id}
        item={item}
        onServe={
          canServe && !servingAll
            ? () => act({ type: "serve", sessionId: session.id, itemId: item.id })
            : undefined
        }
      />
    );
  }

  return (
    <Screen contentContainerStyle={styles.content}>
      <SessionHeading session={session} detail />
      {!!error && <Message>{error}</Message>}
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
          {primary && <Button {...primary} size="sm" style={styles.compactButton} />}
        </View>
      )}
      {cleaning && !session.guestLeftAt && (
        <Button
          title="Khách đã về"
          variant="secondary"
          size="sm"
          style={styles.compactButton}
          onPress={() => act({ type: "guest-left", sessionId: session.id, confirmed: true })}
        />
      )}
      {confirmItems.length > 0 && (
        <ConfirmDialog
          title="Xác nhận đã mang hết món sẵn sàng"
          message={
            portionsToConfirm
              ? `Bạn đã mang đủ ${portionsToConfirm} phần món sẵn sàng ra bàn này?`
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
        <SectionHeader
          title="Danh sách món"
          action={ordering ? (items.length ? "Gọi thêm món" : "Gọi món") : undefined}
          onPress={() => !servingAll && openServiceScreen("menu", session)}
        />
        {activeTab === "ready" && canServeReadyItems && (
          <Button
            title="Đã mang hết món sẵn sàng"
            icon="checkmark-done-outline"
            size="sm"
            disabled={servingAll}
            onPress={() => setConfirmItems(readyItems.map((item) => item.id))}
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
          <Text style={ui.label}>Tổng tạm tính</Text>
          <Text style={ui.caption}>{paymentLabel}</Text>
        </View>
        <Text selectable style={styles.amount}>
          {money(sessionTotal(state, session.id))}
        </Text>
      </View>
      {(!!more.length || canCoordinate) && (
        <Section title="Thao tác khác" collapsible>
          {!!more.length && (
            <View style={styles.moreActions}>
              {more.map((action) => (
                <Button
                  key={action.id}
                  {...action}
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
              <SessionOperations session={session} />
            </Section>
          )}
        </Section>
      )}
      <Section title="Thông tin lượt phục vụ" collapsible>
        <Text style={ui.text}>
          {reservation?.customer.name || session.guestName || "Khách tại bàn"}
        </Text>
        <Text style={ui.muted}>Bắt đầu lượt lúc {dateTimeLabel(session.handedOverAt)}</Text>
        <Text style={ui.muted}>
          Phụ trách: {waiter?.name ?? (mine ? state.session?.name : undefined) ?? "Chưa tiếp nhận"}
        </Text>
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
