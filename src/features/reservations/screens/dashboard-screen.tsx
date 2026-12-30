import { router } from "expo-router";
import { useState } from "react";
import { Animated, Easing, FlatList, Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/components/ui/text";
import { Screen } from "@/components/layout/screen";
import { AppIcon, Button, ConfirmDialog, EmptyState, Message, ui } from "@/components/ui";
import { useApp } from "@/store/app-store";
import { colors, fonts, radius, shadows } from "@/theme";
import { ReservationListItem } from "../components/reservation-list-item";
import {
  arrivalQueue,
  awaitingDepositPayment,
  canCheckIn,
  depositApprovalText,
  needsDepositApproval,
  pendingQueue,
  reservationTableIds,
  suggestTables,
  tableCodes,
} from "../rules";
import type { Reservation } from "../types";

type Tab = "pending" | "deposit" | "arrivals";
const WEEKDAYS = ["Chủ nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];
const two = (n: number) => String(n).padStart(2, "0");
/** e.g. "Thứ Ba, 15/12/2026": shown only, not a filter. */
const todayLabel = (d: Date) =>
  `${WEEKDAYS[d.getDay()]}, ${two(d.getDate())}/${two(d.getMonth() + 1)}/${d.getFullYear()}`;
const TABS: { key: Tab; label: string }[] = [
  { key: "pending", label: "Chờ duyệt" },
  { key: "deposit", label: "Chờ cọc" },
  { key: "arrivals", label: "Sắp đến" },
];
/** A pending booking can be confirmed here unless the guest still owes a requested deposit. */
const confirmable = (r: Reservation) => !awaitingDepositPayment(r);

export default function DashboardScreen() {
  const { state, now, run } = useApp();
  const [tab, setTab] = useState<Tab>("pending");
  const [confirm, setConfirm] = useState<Reservation | "all" | null>(null);
  const [error, setError] = useState("");
  const [tabWidth, setTabWidth] = useState(0);
  const [indicator] = useState(() => new Animated.Value(0));
  const [enter] = useState(() => new Animated.Value(1));
  const [direction, setDirection] = useState(1);

  const queue = pendingQueue(state);
  // Approved bookings waiting for the guest's deposit get their own tab.
  const pending = queue.filter((r) => !awaitingDepositPayment(r));
  const deposits = queue.filter(awaitingDepositPayment);
  const arrivals = arrivalQueue(state, now);
  const ready = pending.filter(confirmable);
  const list = tab === "pending" ? pending : tab === "deposit" ? deposits : arrivals;
  const counts: Record<Tab, number> = {
    pending: pending.length,
    deposit: deposits.length,
    arrivals: arrivals.length,
  };

  // Switching tabs slides the underline and brings the new list in from the side it lies on.
  const switchTo = (next: Tab) => {
    if (next === tab) return;
    const index = TABS.findIndex((t) => t.key === next);
    setDirection(index > TABS.findIndex((t) => t.key === tab) ? 1 : -1);
    setTab(next);
    setError("");
    Animated.timing(indicator, {
      toValue: index,
      duration: 200,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
    enter.setValue(0);
    Animated.timing(enter, {
      toValue: 1,
      duration: 220,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  };

  const single = confirm && confirm !== "all" ? confirm : null;
  const candidate =
    single &&
    (reservationTableIds(single).length
      ? tableCodes(state.tables, reservationTableIds(single))
      : suggestTables(state, single, single.id, now)
          .map((t) => t.code)
          .join(" + "));

  const confirmAll = async () => {
    const failed: string[] = [];
    for (const r of ready) {
      try {
        await run({ type: "confirm", id: r.id });
      } catch (e) {
        failed.push(`${r.code}: ${(e as Error).message}`);
      }
    }
    setConfirm(null);
    setError(
      failed.length ? `Chưa xác nhận được ${failed.length} lịch. ${failed.join(" · ")}` : "",
    );
  };

  const slide = {
    opacity: enter,
    transform: [
      {
        translateX: enter.interpolate({ inputRange: [0, 1], outputRange: [direction * 28, 0] }),
      },
    ],
  };

  return (
    <Screen tabbed scroll={false}>
      <View style={[ui.content, styles.head]}>
        <View style={{ gap: 12 }}>
          <View style={styles.today}>
            <AppIcon name="calendar-clear-outline" size={16} color={colors.ink} />
            <Text style={styles.todayText}>Hôm nay · {todayLabel(now)}</Text>
          </View>
          <View
            accessibilityRole="tablist"
            style={styles.tabs}
            onLayout={(e) => setTabWidth((e.nativeEvent.layout.width - 3) / TABS.length)}
          >
            {tabWidth > 0 && (
              <Animated.View
                style={[
                  styles.indicator,
                  {
                    width: tabWidth,
                    transform: [
                      {
                        translateX: indicator.interpolate({
                          inputRange: [0, 1],
                          outputRange: [0, tabWidth],
                        }),
                      },
                    ],
                  },
                ]}
              />
            )}
            {TABS.map((t) => {
              const active = tab === t.key;
              return (
                <Pressable
                  key={t.key}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={`${t.label}, ${counts[t.key]} lịch`}
                  onPress={() => switchTo(t.key)}
                  style={({ pressed }) => [
                    styles.tab,
                    // Three tabs on a narrow phone: the count goes under the label, never wraps.
                    tabWidth > 0 && tabWidth < 124 && styles.tabStacked,
                    pressed && { opacity: 0.6 },
                  ]}
                >
                  <Text style={[styles.tabText, active && styles.tabTextActive]}>{t.label}</Text>
                  <View style={[styles.count, active && styles.countActive]}>
                    <Text style={[styles.countText, active && { color: colors.primary }]}>
                      {counts[t.key]}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
          {tab === "pending" && ready.length > 1 && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Xác nhận tất cả ${ready.length} lịch`}
              onPress={() => {
                setError("");
                setConfirm("all");
              }}
              style={({ pressed }) => [
                styles.bulk,
                pressed && { backgroundColor: colors.surface, transform: [{ scale: 0.99 }] },
              ]}
            >
              <AppIcon name="checkmark-done-outline" size={20} color={colors.primary} />
              <Text style={styles.bulkText}>Xác nhận tất cả {ready.length} lịch</Text>
            </Pressable>
          )}
          {!!error && <Message>{error}</Message>}
        </View>
      </View>
      <Animated.View style={[{ flex: 1 }, slide]}>
        <FlatList
          data={list}
          contentContainerStyle={[ui.content, { paddingTop: 0, gap: 8 }]}
          contentInsetAdjustmentBehavior="automatic"
          keyExtractor={(r) => r.id}
          renderItem={({ item: r }) => (
            <View>
              <ReservationListItem
                reservation={r}
                compact
                showDate={tab !== "arrivals"}
                trailing={
                  tab !== "arrivals" ? (
                    confirmable(r) ? (
                      <Button
                        title={needsDepositApproval(r) ? "Duyệt" : "Xác nhận"}
                        accessibilityLabel={`Xác nhận ${r.code}`}
                        size="sm"
                        onPress={() => {
                          setError("");
                          setConfirm(r);
                        }}
                      />
                    ) : (
                      <Button
                        title="Xem cọc"
                        variant="secondary"
                        size="sm"
                        onPress={() => router.push(`/reception/reservations/${r.id}`)}
                      />
                    )
                  ) : (
                    <Button
                      title="Đón"
                      accessibilityLabel={`Đón khách ${r.customer.name}`}
                      size="sm"
                      onPress={() => {
                        // Too early: say why here instead of opening a check-in that will refuse.
                        const check = canCheckIn(r, now, state.settings.earlyCheckInMinutes);
                        if (check.ok) router.push(`/reception/check-in?id=${r.id}`);
                        else setError(`${r.customer.name}: ${check.reason}`);
                      }}
                    />
                  )
                }
              />
            </View>
          )}
          ListEmptyComponent={
            <View>
              <EmptyState
                title={
                  tab === "pending"
                    ? "Không có lịch chờ duyệt"
                    : tab === "deposit"
                      ? "Không có lịch chờ cọc"
                      : "Chưa có khách sắp đến"
                }
                description={
                  tab === "pending"
                    ? "Lịch khách đặt trên web sẽ hiện ở đây để xác nhận."
                    : tab === "deposit"
                      ? "Lịch đã duyệt và đã gửi link cọc, chờ khách chuyển tiền."
                      : "Lịch đã xác nhận của hôm nay sẽ hiện ở đây theo giờ đến."
                }
              />
            </View>
          }
        />
      </Animated.View>
      {confirm === "all" && (
        <ConfirmDialog
          title="Xác nhận tất cả"
          message={`Xác nhận ${ready.length} lịch đang chờ và giữ bàn phù hợp cho từng lịch?${
            ready.some(needsDepositApproval)
              ? " Lịch có món đặt trước sẽ được gửi link cọc qua email, tự xác nhận khi khách chuyển đủ."
              : ""
          }`}
          onCancel={() => setConfirm(null)}
          onConfirm={confirmAll}
        />
      )}
      {single && (
        <ConfirmDialog
          title={needsDepositApproval(single) ? "Duyệt & gửi link cọc" : "Xác nhận đặt bàn"}
          message={
            needsDepositApproval(single)
              ? depositApprovalText(single, candidate)
              : `Xác nhận ${single.code} và giữ bàn ${candidate || "phù hợp"} cho khách?`
          }
          onCancel={() => setConfirm(null)}
          onConfirm={async () => {
            try {
              await run({ type: "confirm", id: single.id });
            } catch (e) {
              setError((e as Error).message);
            }
            setConfirm(null);
          }}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  today: { flexDirection: "row", alignItems: "center", gap: 6 },
  todayText: { fontSize: 15, lineHeight: 20, fontFamily: fonts.medium, color: colors.ink },
  head: { paddingTop: 0, paddingBottom: 10, flexGrow: 0 },
  tabs: {
    flexDirection: "row",
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.control,
    overflow: "hidden",
    backgroundColor: colors.white,
    boxShadow: shadows.card,
  },
  tab: {
    flex: 1,
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  tabStacked: { flexDirection: "column", gap: 2, paddingVertical: 6 },
  tabText: { fontSize: 15, lineHeight: 20, fontFamily: fonts.bold, color: colors.ink },
  tabTextActive: { color: colors.white },
  count: {
    minWidth: 26,
    paddingHorizontal: 6,
    paddingVertical: 1,
    alignItems: "center",
    borderRadius: radius.badge,
    backgroundColor: colors.primary,
  },
  countActive: { backgroundColor: colors.white },
  countText: { fontSize: 13, lineHeight: 18, fontFamily: fonts.bold, color: colors.white },
  indicator: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    backgroundColor: colors.primary,
  },
  bulk: {
    minHeight: 46,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    borderRadius: radius.control,
    backgroundColor: colors.white,
    boxShadow: shadows.card,
  },
  bulkText: { fontSize: 15, lineHeight: 20, fontFamily: fonts.bold, color: colors.primary },
});
