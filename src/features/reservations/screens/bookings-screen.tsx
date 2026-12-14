import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Animated, Easing, FlatList, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Screen } from "@/components/layout/screen";
import { DateField, EmptyState, IconButton, SearchInput, ui } from "@/components/ui";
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
        <DateField
          compact
          label="Ngày đặt bàn"
          value={new Date(`${day}T12:00:00`)}
          onChange={(d) => goTo(dayKey(d))}
          leading={
            <IconButton
              icon="chevron-back"
              label="Ngày trước"
              onPress={() => goTo(shiftDay(day, -1))}
            />
          }
          trailing={
            <>
              <IconButton
                icon="chevron-forward"
                label="Ngày sau"
                onPress={() => goTo(shiftDay(day, 1))}
              />
              {day !== today && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Về hôm nay"
                  onPress={() => goTo(today)}
                  style={({ pressed }) => [styles.today, pressed && styles.pressed]}
                >
                  <Text style={styles.todayText}>Hôm nay</Text>
                </Pressable>
              )}
            </>
          }
        />
      </View>
      <View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={[ui.content, styles.chips]}
        >
          {BOOKING_FILTERS.map((f) => {
            const active = f.key === filter;
            return (
              <Pressable
                key={f.key}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`${f.label}, ${counts[f.key]} lịch`}
                onPress={() => pick(f.key)}
                style={({ pressed }) => [
                  styles.chip,
                  active && styles.chipActive,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={[styles.chipText, active && { color: colors.white }]}>{f.label}</Text>
                <Text
                  style={[
                    styles.chipCount,
                    active && { color: colors.white },
                    !counts[f.key] && !active && { color: colors.subtle },
                  ]}
                >
                  {counts[f.key]}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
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
  today: {
    minHeight: 44,
    paddingHorizontal: 12,
    justifyContent: "center",
    borderWidth: 1.5,
    borderColor: colors.ink,
    backgroundColor: colors.white,
  },
  todayText: { fontSize: 14, lineHeight: 18, fontFamily: fonts.bold, color: colors.ink },
  chips: { paddingTop: 0, paddingBottom: 10, flexDirection: "row", gap: 6, width: "auto" },
  chip: {
    minHeight: 38,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  chipActive: { backgroundColor: colors.ink, borderColor: colors.ink },
  chipText: { fontSize: 14, lineHeight: 18, fontFamily: fonts.medium, color: colors.ink },
  chipCount: { fontSize: 13, lineHeight: 18, fontFamily: fonts.bold, color: colors.ink },
  pressed: { opacity: 0.7, transform: [{ scale: 0.97 }] },
});
