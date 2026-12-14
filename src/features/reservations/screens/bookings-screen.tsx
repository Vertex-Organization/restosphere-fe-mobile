import { useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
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

const CELL_HEIGHT = 54;

/** Slides in on its side; the circular arrow turns once before the day jumps back. */
function TodayButton({ fromLeft, onPress }: { fromLeft: boolean; onPress(): void }) {
  const [appear] = useState(() => new Animated.Value(0));
  const [spin] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(appear, {
      toValue: 1,
      duration: 220,
      easing: Easing.bezier(0.2, 0, 0, 1),
      useNativeDriver: true,
    }).start();
  }, [appear]);
  return (
    <Animated.View
      style={{
        opacity: appear,
        transform: [
          {
            translateX: appear.interpolate({
              inputRange: [0, 1],
              outputRange: [fromLeft ? -24 : 24, 0],
            }),
          },
        ],
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Về hôm nay"
        onPress={() => {
          spin.setValue(0);
          Animated.timing(spin, {
            toValue: 1,
            duration: 260,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }).start();
          // Let the arrow turn before the button goes away with the jump back to today.
          setTimeout(onPress, 180);
        }}
        style={({ pressed }) => [styles.today, pressed && styles.pressed]}
      >
        <Animated.View
          style={{
            transform: [
              { rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] }) },
            ],
          }}
        >
          <AppIcon name="refresh" size={16} color={colors.white} />
        </Animated.View>
        <Text style={styles.todayText}>Hôm nay</Text>
      </Pressable>
    </Animated.View>
  );
}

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
  const [cellWidth, setCellWidth] = useState(0);
  // The dark block behind the chosen filter glides to the next one.
  const [highlight] = useState(() => new Animated.ValueXY({ x: 0, y: 0 }));
  if (created !== shownCreated) {
    setShownCreated(created);
    if (createdDay) setDay(createdDay);
    setFilter("ALL");
    highlight.setValue({ x: 0, y: 0 });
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
    Animated.timing(highlight, {
      toValue: { x: (index(next) % 4) * cellWidth, y: Math.floor(index(next) / 4) * CELL_HEIGHT },
      duration: 200,
      easing: Easing.bezier(0.2, 0, 0, 1),
      useNativeDriver: true,
    }).start();
  };
  const goTo = (next: string) => {
    if (next === day) return;
    setDay(next);
    slideIn(next > day ? 1 : -1);
  };

  // "Hôm nay" sits on the side today lies on, away from the arrow just pressed.
  const todayButton = <TodayButton fromLeft={day > today} onPress={() => goTo(today)} />;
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
      </View>
      {/* Day bar and filter grid form one raised block with a hard ink shadow. */}
      <View style={[ui.content, styles.panelWrap]}>
        <View style={styles.raised}>
          <View style={styles.panelShadow} />
          <View style={styles.panel}>
            <View style={styles.dayBar}>
              {day > today && todayButton}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Ngày trước"
                onPress={() => goTo(shiftDay(day, -1))}
                style={({ pressed }) => [styles.dayStep, pressed && styles.stepPressed]}
              >
                <AppIcon name="chevron-back" size={20} color={colors.ink} />
              </Pressable>
              <Animated.View
                style={[
                  styles.dayPick,
                  {
                    opacity: enter.interpolate({ inputRange: [0, 1], outputRange: [0.2, 1] }),
                    transform: [
                      {
                        translateX: enter.interpolate({
                          inputRange: [0, 1],
                          outputRange: [direction * 14, 0],
                        }),
                      },
                    ],
                  },
                ]}
              >
                <DateField
                  compact
                  bare
                  label="Ngày đặt bàn"
                  displayText={dayTitle(day, today)}
                  value={new Date(`${day}T12:00:00`)}
                  onChange={(d) => goTo(dayKey(d))}
                />
              </Animated.View>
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
              {day < today && todayButton}
            </View>
            <View
              style={styles.grid}
              onLayout={(e) => {
                const width = e.nativeEvent.layout.width / 4;
                const index = BOOKING_FILTERS.findIndex((f) => f.key === filter);
                setCellWidth(width);
                highlight.setValue({
                  x: (index % 4) * width,
                  y: Math.floor(index / 4) * CELL_HEIGHT,
                });
              }}
            >
              {cellWidth > 0 && (
                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.highlight,
                    { width: cellWidth, transform: highlight.getTranslateTransform() },
                  ]}
                />
              )}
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
  panelWrap: { paddingTop: 0, paddingBottom: 14, flexGrow: 0 },
  raised: { marginRight: 5 },
  panel: { borderWidth: 1.5, borderColor: colors.ink, backgroundColor: colors.white },
  // Solid offset block behind the panel: reads as raised without blur or gradient.
  panelShadow: {
    position: "absolute",
    top: 5,
    left: 5,
    right: -5,
    bottom: -5,
    backgroundColor: colors.ink,
  },
  dayBar: {
    minHeight: 46,
    flexDirection: "row",
    alignItems: "stretch",
    overflow: "hidden",
    borderBottomWidth: 1.5,
    borderBottomColor: colors.ink,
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
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    backgroundColor: colors.ink,
  },
  todayText: { fontSize: 14, lineHeight: 18, fontFamily: fonts.bold, color: colors.white },
  grid: { flexDirection: "row", flexWrap: "wrap" },
  highlight: {
    position: "absolute",
    left: 0,
    top: 0,
    height: CELL_HEIGHT,
    backgroundColor: colors.ink,
  },
  cell: {
    width: "25%",
    height: CELL_HEIGHT,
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
