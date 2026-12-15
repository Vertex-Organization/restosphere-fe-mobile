import { useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import {
  Animated,
  Easing,
  FlatList,
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions,
} from "react-native";
import { Screen } from "@/components/layout/screen";
import { AppIcon, DateField, EmptyState, SearchInput, ui } from "@/components/ui";
import { Text } from "@/components/ui/text";
import { useApp } from "@/store/app-store";
import { colors, fonts, radius, shadows } from "@/theme";
import { dayKey, shiftDay } from "@/utils/dates";
import { ReservationListItem } from "../components/reservation-list-item";
import {
  BOOKING_FILTERS,
  countBookingFilters,
  filterBookings,
  selectReservations,
  type BookingFilter,
} from "../rules";

/** Quick fade-in; jumps straight back to today on press. */
function TodayButton({ compact, onPress }: { compact: boolean; onPress(): void }) {
  const [appear] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(appear, {
      toValue: 1,
      duration: 140,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  }, [appear]);
  return (
    <Animated.View style={{ opacity: appear }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Về hôm nay"
        onPress={onPress}
        style={({ pressed }) => [
          styles.today,
          compact && styles.todayCompact,
          pressed && styles.pressed,
        ]}
      >
        <AppIcon name="refresh" size={compact ? 20 : 16} color={colors.white} />
        {!compact && <Text style={styles.todayText}>Hôm nay</Text>}
      </Pressable>
    </Animated.View>
  );
}

const WEEKDAYS = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
/** "Hôm nay · T3, 15/12" style label for the day bar; the year only when it is not this one. */
function dayTitle(day: string, today: string, short: boolean) {
  const [y, m, d] = day.split("-").map(Number);
  const weekday = WEEKDAYS[new Date(y, m - 1, d).getDay()];
  const year = y === Number(today.slice(0, 4)) ? "" : `/${y}`;
  const dm = `${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}${year}`;
  // Small phones drop the weekday next to a relative name so the bar never cuts the date.
  const near = day === today || day === shiftDay(today, 1) || day === shiftDay(today, -1);
  const date = short && near ? dm : `${weekday}, ${dm}`;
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
  // Phones narrower than this get an icon-only "Hôm nay" and a shorter day label.
  const narrow = useWindowDimensions().width < 380;
  const [day, setDay] = useState(createdDay ?? today);
  const [shownCreated, setShownCreated] = useState(created);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<BookingFilter>("ALL");
  const [filterOpen, setFilterOpen] = useState(false);
  const [menuFade] = useState(() => new Animated.Value(0));
  // The status list drops open under the button with a short fade.
  const toggleFilter = () => {
    if (!filterOpen) {
      menuFade.setValue(0);
      Animated.timing(menuFade, {
        toValue: 1,
        duration: 150,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
    }
    setFilterOpen(!filterOpen);
  };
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
      duration: 160,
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
  const todayButton = <TodayButton compact={narrow} onPress={() => goTo(today)} />;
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
      <View style={[ui.content, styles.controls]}>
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
            <Animated.View
              style={[
                styles.dayPick,
                { opacity: enter.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) },
              ]}
            >
              <DateField
                compact
                bare
                label="Ngày đặt bàn"
                displayText={dayTitle(day, today, narrow)}
                value={new Date(`${day}T12:00:00`)}
                onChange={(d) => goTo(dayKey(d))}
              />
            </Animated.View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Ngày sau"
              onPress={() => goTo(shiftDay(day, 1))}
              style={({ pressed }) => [styles.dayStep, pressed && styles.stepPressed]}
            >
              <AppIcon name="chevron-forward" size={20} color={colors.ink} />
            </Pressable>
          </View>
          {day < today && todayButton}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: filterOpen }}
          accessibilityLabel={`Lọc theo trạng thái: ${filterLabel}, ${counts[filter]} lịch`}
          onPress={toggleFilter}
          style={({ pressed }) => [
            styles.filterButton,
            (filterOpen || filter !== "ALL") && styles.filterButtonOn,
            pressed && styles.stepPressed,
          ]}
        >
          <AppIcon name="funnel-outline" size={18} color={colors.primary} />
          <Text style={styles.filterTitle}>Lọc</Text>
          <View style={styles.filterValue}>
            <Text style={styles.filterValueText}>{filterLabel}</Text>
            <View style={styles.filterBadge}>
              <Text style={styles.filterBadgeText}>{counts[filter]}</Text>
            </View>
            <AppIcon
              name={filterOpen ? "chevron-up" : "chevron-down"}
              size={16}
              color={colors.muted}
            />
          </View>
        </Pressable>
        {filterOpen && (
          <Animated.View style={[styles.filterMenu, { opacity: menuFade }]}>
            {BOOKING_FILTERS.map((f, i) => {
              const active = f.key === filter;
              return (
                <Pressable
                  key={f.key}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={`${f.label}, ${counts[f.key]} lịch`}
                  onPress={() => {
                    pick(f.key);
                    setFilterOpen(false);
                  }}
                  style={({ pressed }) => [
                    styles.filterRow,
                    i > 0 && styles.filterRowLine,
                    active && styles.filterRowOn,
                    pressed && !active && { backgroundColor: colors.surface },
                  ]}
                >
                  <AppIcon
                    name="checkmark"
                    size={18}
                    color={active ? colors.primary : "transparent"}
                  />
                  <Text style={[styles.filterRowText, active && styles.filterRowTextOn]}>
                    {f.label}
                  </Text>
                  <Text style={[styles.filterRowCount, !counts[f.key] && { color: colors.subtle }]}>
                    {counts[f.key]}
                  </Text>
                </Pressable>
              );
            })}
          </Animated.View>
        )}
      </View>
      <Animated.View
        style={{
          flex: 1,
          opacity: enter,
          transform: [
            {
              translateX: enter.interpolate({
                inputRange: [0, 1],
                outputRange: [direction * 16, 0],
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
  controls: { paddingTop: 0, paddingBottom: 12, gap: 6, flexGrow: 0 },
  dayRow: { flexDirection: "row", alignItems: "stretch", gap: 8 },
  dayBar: {
    flex: 1,
    minWidth: 0,
    minHeight: 46,
    flexDirection: "row",
    alignItems: "stretch",
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.control,
    overflow: "hidden",
    backgroundColor: colors.white,
    boxShadow: shadows.card,
  },
  dayStep: { width: 40, alignItems: "center", justifyContent: "center" },
  stepPressed: { backgroundColor: colors.surface },
  dayPick: { flex: 1, minWidth: 0, justifyContent: "center" },
  today: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    borderRadius: radius.control,
    backgroundColor: colors.primary,
  },
  todayCompact: { width: 46, paddingHorizontal: 0, justifyContent: "center" },
  todayText: { fontSize: 14, lineHeight: 18, fontFamily: fonts.bold, color: colors.white },
  filterButton: {
    minHeight: 46,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.control,
    backgroundColor: colors.white,
    boxShadow: shadows.card,
  },
  filterButtonOn: { borderColor: colors.primaryBorder },
  filterTitle: { fontSize: 14, lineHeight: 20, fontFamily: fonts.medium, color: colors.muted },
  filterValue: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 8,
  },
  filterValueText: { fontSize: 15, lineHeight: 20, fontFamily: fonts.bold, color: colors.ink },
  filterBadge: {
    minWidth: 24,
    paddingHorizontal: 7,
    paddingVertical: 2,
    alignItems: "center",
    borderRadius: radius.badge,
    backgroundColor: colors.primary,
  },
  filterBadgeText: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.bold,
    color: colors.white,
    fontVariant: ["tabular-nums"],
  },
  filterMenu: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.control,
    overflow: "hidden",
    backgroundColor: colors.white,
    boxShadow: shadows.card,
  },
  filterRow: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 12,
  },
  filterRowLine: { borderTopWidth: 1, borderTopColor: colors.border },
  filterRowOn: { backgroundColor: colors.primarySoft },
  filterRowText: {
    flex: 1,
    fontSize: 15,
    lineHeight: 20,
    fontFamily: fonts.medium,
    color: colors.ink,
  },
  filterRowTextOn: { fontFamily: fonts.bold, color: colors.primary },
  filterRowCount: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.bold,
    color: colors.ink,
    fontVariant: ["tabular-nums"],
  },
  pressed: { opacity: 0.7, transform: [{ scale: 0.97 }] },
});
