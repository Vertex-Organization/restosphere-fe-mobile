import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Animated, Easing, FlatList, Pressable, StyleSheet, View } from "react-native";
import { Screen } from "@/components/layout/screen";
import { AppIcon, DateField, EmptyState, SearchInput, ui } from "@/components/ui";
import { Text } from "@/components/ui/text";
import { useApp } from "@/store/app-store";
import { colors, fonts } from "@/theme";
import { dayKey, shiftDay } from "@/utils/dates";
import { ReservationListItem } from "../components/reservation-list-item";
import {
  BOOKING_FILTERS,
  countBookingFilters,
  filterBookings,
  selectReservations,
  type BookingFilter,
} from "../rules";

const WEEKDAYS = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
/** "Hôm nay · T3, 15/12" style label for the day bar; the year only when it is not this one. */
function dayTitle(day: string, today: string) {
  const [y, m, d] = day.split("-").map(Number);
  const weekday = WEEKDAYS[new Date(y, m - 1, d).getDay()];
  const year = y === Number(today.slice(0, 4)) ? "" : `/${y}`;
  const date = `${weekday}, ${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}${year}`;
  if (day === today) return `Hôm nay · ${date}`;
  if (day === shiftDay(today, 1)) return `Ngày mai · ${date}`;
  if (day === shiftDay(today, -1)) return `Hôm qua · ${date}`;
  return date;
}

export default function BookingsScreen() {
  const { state, now } = useApp();
  // A booking just made on the form opens its day here, marked so reception can spot it.
  const { day: createdDay, created } = useLocalSearchParams<{ day?: string; created?: string }>();
  const today = dayKey(now);
  const [day, setDay] = useState(createdDay ?? today);
  const [shownCreated, setShownCreated] = useState(created);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<BookingFilter>("ALL");
  const [direction, setDirection] = useState(1);
  const [enter] = useState(() => new Animated.Value(1));
  if (created !== shownCreated) {
    setShownCreated(created);
    if (createdDay) setDay(createdDay);
    setFilter("ALL");
  }

  // Search narrows the day first; the chips then split what is left.
  const found = selectReservations(state, day, query);
  const counts = countBookingFilters(found);
  const data = filterBookings(found, filter);

  /** New content slides in from the side the user moved towards. */
  const slideIn = (towards: number) => {
    setDirection(towards);
    enter.setValue(0);
    Animated.timing(enter, {
      toValue: 1,
      duration: 220,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  };
  const pick = (next: BookingFilter) => {
    if (next === filter) return;
    const index = (key: BookingFilter) => BOOKING_FILTERS.findIndex((f) => f.key === key);
    setFilter(next);
    slideIn(index(next) > index(filter) ? 1 : -1);
  };
  const goTo = (next: string) => {
    if (next === day) return;
    setDay(next);
    slideIn(next > day ? 1 : -1);
  };

  // "Hôm nay" sits on the side today lies on, away from the arrow just pressed.
  const todayButton = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Về hôm nay"
      onPress={() => goTo(today)}
      style={({ pressed }) => [styles.today, pressed && styles.pressed]}
    >
      <AppIcon name={day > today ? "play-back" : "play-forward"} size={12} color={colors.white} />
      <Text style={styles.todayText}>Hôm nay</Text>
    </Pressable>
  );
  const filterLabel = BOOKING_FILTERS.find((f) => f.key === filter)?.label ?? "";
  return (
    <Screen tabbed scroll={false}>
      <View style={[ui.content, styles.head]}>
        <SearchInput
          compact
          value={query}
          onChangeText={setQuery}
          placeholder="Tên, SĐT, mã lịch…"
        />
        <View style={styles.dayRow}>
          {day > today && todayButton}
          <View style={styles.dayBar}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Ngày trước"
              onPress={() => goTo(shiftDay(day, -1))}
              style={({ pressed }) => [styles.dayStep, pressed && styles.stepPressed]}
            >
              <AppIcon name="chevron-back" size={20} color={colors.ink} />
            </Pressable>
            <View style={styles.dayPick}>
              <DateField
                compact
                bare
                label="Ngày đặt bàn"
                displayText={dayTitle(day, today)}
                value={new Date(`${day}T12:00:00`)}
                onChange={(d) => goTo(dayKey(d))}
              />
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Ngày sau"
              onPress={() => goTo(shiftDay(day, 1))}
              style={({ pressed }) => [
                styles.dayStep,
                styles.dayStepRight,
                pressed && styles.stepPressed,
              ]}
            >
              <AppIcon name="chevron-forward" size={20} color={colors.ink} />
            </Pressable>
          </View>
          {day < today && todayButton}
        </View>
      </View>
      <View style={[ui.content, styles.gridWrap]}>
        <View style={styles.grid}>
          {BOOKING_FILTERS.map((f, index) => {
            const active = f.key === filter;
            const empty = !counts[f.key];
            return (
              <Pressable
                key={f.key}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`${f.label}, ${counts[f.key]} lịch`}
                onPress={() => pick(f.key)}
                style={({ pressed }) => [
                  styles.cell,
                  index % 4 === 3 && { borderRightWidth: 0 },
                  index >= 4 && { borderBottomWidth: 0 },
                  pressed && !active && styles.cellPressed,
                  active && styles.cellActive,
                ]}
              >
                <Text
                  style={[
                    styles.cellCount,
                    empty && { color: colors.subtle },
                    active && { color: colors.white },
                  ]}
                >
                  {counts[f.key]}
                </Text>
                <Text
                  numberOfLines={1}
                  style={[
                    styles.cellLabel,
                    empty && { color: colors.subtle },
                    active && { color: colors.white },
                  ]}
                >
                  {f.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
      <Animated.View
        style={{
          flex: 1,
          opacity: enter,
          transform: [
            {
              translateX: enter.interpolate({
                inputRange: [0, 1],
                outputRange: [direction * 28, 0],
              }),
            },
          ],
        }}
      >
        <FlatList
          data={data}
          keyExtractor={(r) => r.id}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[ui.content, { paddingTop: 4, gap: 8 }]}
          renderItem={({ item }) => (
            <ReservationListItem reservation={item} justCreated={item.id === created} />
          )}
          ListEmptyComponent={
            <EmptyState
              title={
                query
                  ? "Không tìm thấy lịch phù hợp"
                  : filter === "ALL"
                    ? "Chưa có lịch trong ngày này"
                    : `Không có lịch "${filterLabel}" trong ngày này`
              }
              description={
                query
                  ? `Đang tìm trong mục "${filterLabel}". Thử từ khóa khác hoặc chọn Tất cả.`
                  : "Đổi ngày hoặc chọn mục khác để xem lịch."
              }
            />
          }
        />
      </Animated.View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { paddingTop: 0, paddingBottom: 10, gap: 8, flexGrow: 0 },
  dayRow: { flexDirection: "row", alignItems: "stretch", gap: 6 },
  dayBar: {
    flex: 1,
    minWidth: 0,
    minHeight: 46,
    flexDirection: "row",
    alignItems: "stretch",
    borderWidth: 1.5,
    borderColor: colors.ink,
    backgroundColor: colors.white,
  },
  dayStep: {
    width: 40,
    alignItems: "center",
    justifyContent: "center",
    borderRightWidth: 1,
    borderRightColor: colors.border,
  },
  dayStepRight: { borderRightWidth: 0, borderLeftWidth: 1, borderLeftColor: colors.border },
  stepPressed: { backgroundColor: colors.surface },
  dayPick: { flex: 1, minWidth: 0, justifyContent: "center" },
  today: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    backgroundColor: colors.ink,
  },
  todayText: { fontSize: 14, lineHeight: 18, fontFamily: fonts.bold, color: colors.white },
  gridWrap: { paddingTop: 0, paddingBottom: 10, flexGrow: 0 },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    borderWidth: 1.5,
    borderColor: colors.ink,
    backgroundColor: colors.white,
  },
  cell: {
    width: "25%",
    minHeight: 54,
    paddingVertical: 6,
    paddingHorizontal: 2,
    alignItems: "center",
    justifyContent: "center",
    gap: 1,
    borderRightWidth: 1,
    borderBottomWidth: 1,
    borderColor: colors.border,
  },
  cellPressed: { backgroundColor: colors.surface },
  cellActive: { backgroundColor: colors.ink },
  cellCount: {
    fontSize: 18,
    lineHeight: 22,
    fontFamily: fonts.bold,
    color: colors.ink,
    fontVariant: ["tabular-nums"],
  },
  cellLabel: { fontSize: 12, lineHeight: 16, fontFamily: fonts.medium, color: colors.ink },
  pressed: { opacity: 0.7, transform: [{ scale: 0.97 }] },
});
