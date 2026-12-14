import { router } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/components/ui/text";
import { Screen } from "@/components/layout/screen";
import { AppIcon, Button, EmptyState, Message, SectionHeader, ui } from "@/components/ui";
import { TableGrid } from "@/features/tables/components/table-grid";
import { tableCode } from "@/features/tables/labels";
import { useApp } from "@/store/app-store";
import { colors, fonts, radius, spacing } from "@/theme";
import { dateLabel, dayKey, shiftDay, timeLabel } from "@/utils/dates";
import {
  awaitingAcceptance,
  mergedBefore,
  needsCleaning,
  pendingChange,
  representativeSession,
  serviceLabel,
  sessionItems,
  sharedBillSessions,
  visibleNotifications,
  visibleSessions,
} from "../selectors";
import { SessionCard, openServiceScreen, useWaiterAction } from "../components/service-ui";
import { notificationKinds } from "./notifications-screen";

function relativeTime(at: string, now: Date) {
  const minutes = Math.floor((now.getTime() - new Date(at).getTime()) / 60_000);
  if (minutes < 1) return "Vừa xong";
  if (minutes < 60) return `${minutes} phút trước`;
  const today = dayKey(now);
  if (dayKey(at) === today) return timeLabel(at);
  if (dayKey(at) === shiftDay(today, -1)) return "Hôm qua";
  return dateLabel(at);
}

export default function WaiterOverviewScreen() {
  const { state, now } = useApp();
  const { act, error } = useWaiterAction();
  const visible = visibleSessions(state);
  const pending = visible.filter((session) => !session.closedAt && !session.acceptedAt);
  const mine = visible.filter((session) => session.waiterId === state.session?.id);
  const cleaning = mine.filter((session) => needsCleaning(state, session));
  const active = mine.filter((session) => !session.closedAt);
  const serving = active.filter((session) => serviceLabel(state, session) === "Đang phục vụ");
  const work = active
    .filter((session) => !!session.acceptedAt && !session.guestLeftAt)
    .map((session) => ({ session, items: sessionItems(state, session.id) }));
  const ready = work.flatMap(({ session, items }) => {
    const count = items.reduce(
      (total, item) => total + (item.status === "READY" ? item.quantity : 0),
      0,
    );
    return count ? [{ session, count }] : [];
  });
  const kitchen = work.reduce(
    (total, { items }) =>
      total +
      items.reduce(
        (count, item) =>
          count + (item.status === "SUBMITTED" || item.status === "PREPARING" ? item.quantity : 0),
        0,
      ),
    0,
  );
  const waitingPayment = active.filter(
    (session) => serviceLabel(state, session) === "Chờ thanh toán",
  );
  const waitingApproval = active.filter((session) => !!pendingChange(state, session));
  const latestNotifications = visibleNotifications(state)
    .map((notification) => ({
      ...notification,
      unread: !notification.readBy.includes(state.session?.id ?? ""),
    }))
    .sort((a, b) => Number(b.unread) - Number(a.unread) || b.at.localeCompare(a.at))
    .slice(0, 2);
  const summary = [
    { label: "Bàn đang phục vụ", count: serving.length, color: colors.primary },
    { label: "Phần chờ bếp", count: kitchen, color: colors.info },
    { label: "Bàn chờ thanh toán", count: waitingPayment.length, color: colors.warning },
    { label: "Bàn chờ duyệt", count: waitingApproval.length, color: colors.warning },
  ];
  const queue = [
    ...pending.map((session) => ({ session, task: "receive" as const })),
    ...ready.map(({ session }) => ({ session, task: "serve" as const })),
    ...cleaning.map((session) => ({ session, task: "clean" as const })),
  ].filter(
    ({ session }, index, rows) =>
      !mergedBefore(
        state,
        session,
        rows.slice(0, index).map((row) => row.session),
      ),
  );
  const readySummary = (session: (typeof visible)[number]) => {
    const readyItems = [session, ...sharedBillSessions(state, session).map((m) => m.session)]
      .flatMap((s) => sessionItems(state, s.id))
      .filter((item) => item.status === "READY");
    const count = readyItems.reduce((total, item) => total + item.quantity, 0);
    const names = [...new Set(readyItems.map((item) => item.name))].join(", ");
    return `${count} phần xong: ${names}`;
  };
  const shortcuts = [
    {
      caption: "Của tôi",
      label: "Bàn phụ trách",
      count: active.length + cleaning.length,
      color: colors.ink,
      onPress: () =>
        router.navigate({ pathname: "/waiter/tables", params: { filter: "mine", status: "all" } }),
    },
    {
      caption: "Chờ nhận",
      label: "Chờ nhận bàn",
      count: pending.length,
      color: colors.warning,
      onPress: () =>
        router.navigate({
          pathname: "/waiter/tables",
          params: { filter: "all", status: "waiting" },
        }),
    },
    {
      caption: "Món sẵn",
      label: "Phần sẵn sàng",
      count: ready.reduce((total, dish) => total + dish.count, 0),
      color: colors.success,
      onPress: () => router.navigate("/waiter/ready"),
    },
    {
      caption: "Thực đơn",
      label: "Tra cứu thực đơn",
      color: colors.primary,
      onPress: () => router.push("/waiter/catalog"),
    },
  ];

  return (
    <Screen tabbed contentContainerStyle={styles.content}>
      <View style={styles.shortcuts}>
        {shortcuts.map(({ caption, label, count, color, onPress }, index) => (
          <Pressable
            key={label}
            accessibilityRole="button"
            accessibilityLabel={count === undefined ? label : `${label}: ${count}`}
            onPress={onPress}
            style={({ pressed }) => [
              styles.shortcut,
              index > 0 && styles.divider,
              {
                backgroundColor: pressed
                  ? colors.surface
                  : count === undefined
                    ? colors.primarySoft
                    : colors.white,
              },
            ]}
          >
            {count === undefined ? (
              <AppIcon name="fish-outline" size={18} color={color} />
            ) : (
              <Text style={[styles.count, { color }]}>{count}</Text>
            )}
            <Text style={styles.caption}>{caption}</Text>
          </Pressable>
        ))}
      </View>
      {!!error && <Message>{error}</Message>}
      {queue.length ? (
        <View style={styles.tasks}>
          <SectionHeader title="Bàn cần xử lý" count={queue.length} />
          <TableGrid
            data={queue}
            keyExtractor={({ session }) => session.id}
            renderCard={({ session, task }) => {
              if (task === "receive") {
                const waiting = awaitingAcceptance(state, session);
                const several = waiting.length > 1;
                return (
                  <SessionCard
                    session={session}
                    footer={
                      <Button
                        title={several ? `Tiếp nhận cả ${waiting.length} bàn` : "Nhận bàn"}
                        accessibilityLabel={`Nhận bàn · Bàn ${waiting
                          .map((s) => tableCode(state.tables, s.tableId))
                          .join(", ")}`}
                        size="sm"
                        variant="secondary"
                        onPress={() =>
                          act({ type: "accept-tables", sessionIds: waiting.map((s) => s.id) }, () =>
                            openServiceScreen("menu", representativeSession(state, session)),
                          )
                        }
                      />
                    }
                  />
                );
              }
              if (task === "serve") {
                return (
                  <SessionCard
                    session={session}
                    footer={
                      <>
                        <Text style={styles.readySummary} numberOfLines={2}>
                          {readySummary(session)}
                        </Text>
                        <Button
                          title="Xem món chờ"
                          accessibilityLabel={`Xem món chờ · Bàn ${tableCode(state.tables, session.tableId)}`}
                          size="sm"
                          onPress={() => router.navigate("/waiter/ready")}
                        />
                      </>
                    }
                  />
                );
              }
              return <SessionCard session={session} />;
            }}
          />
        </View>
      ) : (
        <EmptyState
          title="Chưa có việc cần làm ngay"
          description="Bàn mới, món chờ mang và bàn cần dọn sẽ xuất hiện tại đây."
        />
      )}
      <View style={styles.tasks}>
        <SectionHeader title="Tình hình phục vụ" />
        <View style={styles.summary}>
          {summary.map(({ label, count, color }) => (
            <View key={label} style={styles.metric}>
              <Text style={[styles.metricValue, { color: count ? color : colors.muted }]}>
                {count}
              </Text>
              <Text style={styles.metricLabel}>{label}</Text>
            </View>
          ))}
        </View>
      </View>
      <View>
        <SectionHeader
          title="Thông báo nhanh"
          action="Xem tất cả"
          onPress={() => router.push("/waiter/notifications")}
        />
        <View style={styles.notificationList}>
          {latestNotifications.length ? (
            latestNotifications.map((notification, index) => {
              const title = notificationKinds[notification.kind]?.category ?? notification.title;
              return (
                <View
                  key={notification.id}
                  style={[styles.notification, index > 0 && styles.notificationDivider]}
                  accessible
                  accessibilityLabel={`${title}, ${notification.body}, ${notification.unread ? "chưa đọc" : "đã đọc"}`}
                >
                  <AppIcon
                    name={notification.unread ? "ellipse" : "ellipse-outline"}
                    size={10}
                    color={notification.unread ? colors.primary : colors.muted}
                  />
                  <View style={styles.notificationText}>
                    <Text
                      style={[ui.label, notification.unread && styles.unreadTitle]}
                      numberOfLines={2}
                    >
                      {title}
                    </Text>
                    {!!notification.body && (
                      <Text style={ui.caption} numberOfLines={1}>
                        {notification.body}
                      </Text>
                    )}
                  </View>
                  <Text style={ui.caption}>{relativeTime(notification.at, now)}</Text>
                </View>
              );
            })
          ) : (
            <Text style={styles.notificationEmpty}>Chưa có thông báo.</Text>
          )}
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingTop: spacing.sm, gap: spacing.compact },
  shortcuts: {
    flexDirection: "row",
    backgroundColor: colors.white,
    borderRadius: radius.control,
    borderCurve: "continuous",
    overflow: "hidden",
  },
  shortcut: {
    flex: 1,
    minWidth: 0,
    minHeight: 48,
    justifyContent: "center",
    alignItems: "center",
    gap: spacing.xs,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.xs,
  },
  divider: { borderLeftWidth: 1, borderLeftColor: colors.border },
  count: { ...ui.label, fontFamily: fonts.bold, fontVariant: ["tabular-nums"] },
  caption: { ...ui.caption, textAlign: "center" },
  tasks: { gap: spacing.sm },
  readySummary: { ...ui.caption, color: colors.success },
  summary: {
    flexDirection: "row",
    flexWrap: "wrap",
    padding: spacing.xs,
    backgroundColor: colors.white,
    borderRadius: radius.control,
    borderCurve: "continuous",
  },
  metric: {
    width: "50%",
    flexDirection: "row",
    alignItems: "baseline",
    gap: spacing.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  metricValue: { ...ui.label, fontFamily: fonts.bold, fontVariant: ["tabular-nums"] },
  metricLabel: { ...ui.caption, flex: 1, minWidth: 0 },
  notificationList: {
    backgroundColor: colors.white,
    borderRadius: radius.control,
    borderCurve: "continuous",
  },
  notification: {
    flexDirection: "row",
    alignItems: "center",
    padding: spacing.sm,
    gap: spacing.sm,
  },
  notificationDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  notificationText: { flex: 1, minWidth: 0 },
  unreadTitle: { fontFamily: fonts.bold },
  notificationEmpty: { ...ui.caption, padding: spacing.sm },
});
