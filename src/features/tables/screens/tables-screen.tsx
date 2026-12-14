import { router, useLocalSearchParams, useNavigation } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  Animated,
  Easing,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type ScrollViewInstance,
} from "react-native";
import { Text } from "@/components/ui/text";
import { Screen } from "@/components/layout/screen";
import { Button, EmptyState, Field, IconButton, ui } from "@/components/ui";
import { useApp } from "@/store/app-store";
import { colors, fonts, radius, shadows } from "@/theme";
import { tableRows, useTableColumns } from "../components/table-grid";
import { TableItem } from "../components/table-item";
import type { RestaurantTable } from "../types";

const STATUS_FILTERS = [
  { value: "", label: "Tất cả" },
  { value: "OCCUPIED", label: "Đang sử dụng" },
  { value: "AVAILABLE", label: "Sẵn sàng" },
] as const;
type StatusFilter = (typeof STATUS_FILTERS)[number]["value"];

/** "Khu A · Trong nhà" -> "A", for the quick-jump buttons. */
function areaShort(name: string) {
  return name
    .split("·")[0]
    .replace(/^Khu\s+/i, "")
    .trim();
}

/** A | B | C next to the page title: jumps to an area and marks the one in view. */
function AreaJump({
  areas,
  active,
  onJump,
}: {
  areas: { id: string; name: string }[];
  active: string;
  onJump(index: number): void;
}) {
  return (
    <View style={styles.jump}>
      {areas.map((a, index) => {
        const on = a.id === active;
        return (
          <Pressable
            key={a.id}
            accessibilityRole="button"
            accessibilityLabel={`Tới ${a.name}`}
            accessibilityState={{ selected: on }}
            onPress={() => onJump(index)}
            style={({ pressed }) => [
              styles.jumpItem,
              index > 0 && styles.jumpDivider,
              on && styles.jumpOn,
              pressed && !on && { backgroundColor: colors.surface },
            ]}
          >
            <Text style={[styles.jumpText, on && { color: colors.white }]}>
              {areaShort(a.name)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export default function TablesScreen() {
  const { state } = useApp();
  const navigation = useNavigation();
  const columns = useTableColumns();
  const params = useLocalSearchParams<{ status?: string }>();
  const status: StatusFilter = STATUS_FILTERS.some((f) => f.value === params.status)
    ? (params.status as StatusFilter)
    : "";
  const [capacityOpen, setCapacityOpen] = useState(false);
  const [capacity, setCapacity] = useState("");
  const [visibleArea, setVisibleArea] = useState("");
  const [fade] = useState(() => new Animated.Value(1));
  const scroller = useRef<ScrollViewInstance>(null);
  // Top of each area inside the scroll content, measured on layout and read only in handlers.
  const offsets = useRef<Record<string, number>>({});
  const heads = useRef<Record<string, number>>({});

  const valid = !capacity || /^\d+$/.test(capacity);
  const areas = [...state.areas]
    .filter((a) => a.active !== false)
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  const fits = (t: RestaurantTable) => valid && (!capacity || t.capacity >= Number(capacity));
  const count = (value: StatusFilter) =>
    state.tables.filter((t) => fits(t) && (!value || t.status === value)).length;
  const sections = areas.map((a) => {
    const inArea = state.tables.filter((t) => t.areaId === a.id);
    const tables = inArea.filter((t) => fits(t) && (!status || t.status === status));
    return {
      id: a.id,
      name: a.name,
      free: inArea.filter((t) => t.status === "AVAILABLE").length,
      total: inArea.length,
      rows: tableRows(tables, columns),
    };
  });
  const active = visibleArea || areas[0]?.id || "";

  const jump = (index: number) => {
    const id = areas[index].id;
    setVisibleArea(id);
    scroller.current?.scrollTo({ y: offsets.current[id] ?? 0, animated: true });
  };
  const track = (y: number, atEnd: boolean) => {
    // The last area whose header has reached the top is the one in view; at the very
    // bottom that is the last area, even when it is too short to reach the top.
    const inView = atEnd
      ? areas[areas.length - 1]
      : areas.filter((a) => (offsets.current[a.id] ?? 0) <= y + 24).pop();
    if (inView && inView.id !== visibleArea) setVisibleArea(inView.id);
  };
  useEffect(() => {
    navigation.setOptions({
      headerRight: () => <AreaJump areas={areas} active={active} onJump={jump} />,
    });
  });

  const setStatus = (value: StatusFilter) => {
    if (value === status) return;
    router.setParams({ status: value });
    fade.setValue(0.3);
    Animated.timing(fade, {
      toValue: 1,
      duration: 150,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  };

  return (
    <Screen tabbed scroll={false}>
      <View style={[ui.content, styles.head]}>
        <View style={styles.filterRow}>
          <View style={styles.filters}>
            {STATUS_FILTERS.map((f) => {
              const on = f.value === status;
              return (
                <Pressable
                  key={f.value}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={`${f.label}, ${count(f.value)} bàn`}
                  onPress={() => setStatus(f.value)}
                  style={({ pressed }) => [
                    styles.filter,
                    on && styles.filterOn,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={[styles.filterCount, on && { color: colors.white }]}>
                    {count(f.value)}
                  </Text>
                  <Text style={[styles.filterLabel, on && { color: colors.white }]}>{f.label}</Text>
                </Pressable>
              );
            })}
          </View>
          <IconButton
            icon="options-outline"
            label={capacity ? `Lọc sức chứa: từ ${capacity} chỗ` : "Lọc theo sức chứa"}
            selected={capacityOpen || !!capacity}
            onPress={() => setCapacityOpen((shown) => !shown)}
          />
        </View>
        {capacityOpen && (
          <View style={ui.panel}>
            <Field
              label="Sức chứa tối thiểu"
              keyboardType="number-pad"
              value={capacity}
              onChangeText={setCapacity}
              placeholder="Số khách"
              error={valid ? undefined : "Nhập số nguyên không âm."}
            />
            {!!capacity && (
              <Button
                title="Xóa lọc sức chứa"
                variant="secondary"
                onPress={() => setCapacity("")}
              />
            )}
          </View>
        )}
        {!!capacity && valid && !capacityOpen && (
          <Text style={ui.caption}>Đang lọc bàn từ {capacity} chỗ</Text>
        )}
      </View>
      <Animated.View style={{ flex: 1, opacity: fade }}>
        <ScrollView
          ref={scroller}
          keyboardShouldPersistTaps="handled"
          stickyHeaderIndices={sections.map((_, i) => i * 2)}
          scrollEventThrottle={32}
          onScroll={(e) => {
            const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
            track(
              contentOffset.y,
              contentOffset.y + layoutMeasurement.height >= contentSize.height - 4,
            );
          }}
          contentContainerStyle={[ui.content, styles.listContent]}
        >
          {sections.flatMap((section) => [
            <View
              key={`${section.id}-head`}
              style={styles.sectionHead}
              onLayout={(e) => {
                heads.current[section.id] = e.nativeEvent.layout.height;
              }}
            >
              <Text style={styles.sectionTitle}>{section.name}</Text>
              <Text style={styles.sectionMeta}>
                {section.free}/{section.total} bàn trống
              </Text>
            </View>,
            <View
              key={`${section.id}-body`}
              style={styles.body}
              // Sticky headers report y inside their own wrapper, so each area is located
              // from its body instead: body top minus header height.
              onLayout={(e) => {
                offsets.current[section.id] =
                  e.nativeEvent.layout.y - (heads.current[section.id] ?? 0);
              }}
            >
              {section.rows.length ? (
                section.rows.map((row) => (
                  <View key={row[0].id} style={styles.row}>
                    {row.map((t) => (
                      <View key={t.id} style={styles.cell}>
                        <TableItem table={t} hideArea />
                      </View>
                    ))}
                    {Array.from({ length: columns - row.length }, (_, i) => (
                      <View key={i} style={styles.cell} />
                    ))}
                  </View>
                ))
              ) : (
                <Text style={styles.none}>Không có bàn phù hợp trong khu này.</Text>
              )}
            </View>,
          ])}
          {!sections.length && (
            <EmptyState
              title="Chưa có khu vực"
              description="Quản lý cần tạo khu vực và bàn trước."
            />
          )}
        </ScrollView>
      </Animated.View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { paddingTop: 0, paddingBottom: 6, gap: 8, flexGrow: 0 },
  filterRow: { flexDirection: "row", alignItems: "stretch", gap: 8 },
  filters: { flex: 1, minWidth: 0, flexDirection: "row", gap: 6 },
  filter: {
    flex: 1,
    minWidth: 0,
    minHeight: 50,
    paddingVertical: 5,
    paddingHorizontal: 2,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.control,
    backgroundColor: colors.white,
    boxShadow: shadows.card,
  },
  filterOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  filterCount: {
    fontSize: 16,
    lineHeight: 20,
    fontFamily: fonts.bold,
    color: colors.ink,
    fontVariant: ["tabular-nums"],
  },
  filterLabel: {
    fontSize: 12,
    lineHeight: 15,
    textAlign: "center",
    fontFamily: fonts.medium,
    color: colors.ink,
  },
  pressed: { transform: [{ scale: 0.96 }] },
  listContent: { paddingTop: 0, gap: 0, paddingBottom: 120 },
  sectionHead: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: 8,
    paddingTop: 14,
    paddingBottom: 8,
    backgroundColor: colors.background,
  },
  sectionTitle: { fontSize: 16, lineHeight: 22, fontFamily: fonts.bold, color: colors.ink },
  sectionMeta: { fontSize: 13, lineHeight: 18, fontFamily: fonts.medium, color: colors.success },
  body: { gap: 10, paddingBottom: 6 },
  row: { flexDirection: "row", gap: 10 },
  cell: { flex: 1, minWidth: 0 },
  none: { fontSize: 13, lineHeight: 18, color: colors.muted },
  jump: {
    flexDirection: "row",
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.control,
    overflow: "hidden",
    backgroundColor: colors.white,
  },
  jumpItem: { width: 40, height: 36, alignItems: "center", justifyContent: "center" },
  jumpDivider: { borderLeftWidth: 1, borderLeftColor: colors.border },
  jumpOn: { backgroundColor: colors.primary },
  jumpText: { fontSize: 15, lineHeight: 20, fontFamily: fonts.bold, color: colors.ink },
});
