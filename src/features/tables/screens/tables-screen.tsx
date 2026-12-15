import { router, useLocalSearchParams, useNavigation } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  Animated,
  Easing,
  Pressable,
  ScrollView,
  StyleSheet,
  Platform,
  View,
  type ViewStyle,
  type ScrollViewInstance,
} from "react-native";
import { Text } from "@/components/ui/text";
import { Screen } from "@/components/layout/screen";
import { AppIcon, Button, EmptyState, Field, ui } from "@/components/ui";
import { useApp } from "@/store/app-store";
import { colors, fonts, radius, shadows } from "@/theme";
import { tableRows, useTableColumns } from "../components/table-grid";
import { TableItem } from "../components/table-item";
import type { RestaurantTable } from "../types";

// Space under an area name before its first row of tables.
const HEAD_GAP = 10;
// position: sticky is web-only, so it is not in React Native's style types.
const WEB_STICKY =
  Platform.OS === "web" ? ({ position: "sticky", top: 0 } as unknown as ViewStyle) : null;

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
type JumpApi = { set(id: string): void };

function AreaJump({
  areas,
  onJump,
  register,
}: {
  areas: { id: string; name: string }[];
  onJump(id: string): void;
  register(api: JumpApi): void;
}) {
  // The highlight lives here so scrolling only re-renders these three buttons.
  const [active, setActive] = useState(areas[0]?.id ?? "");
  useEffect(() => register({ set: setActive }), [register]);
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
            onPress={() => onJump(a.id)}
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
  const [fade] = useState(() => new Animated.Value(1));
  const scroller = useRef<ScrollViewInstance>(null);
  // Top of each area inside the scroll content, measured on layout and read only in handlers.
  const offsets = useRef<Record<string, number>>({});
  const heads = useRef<Record<string, number>>({});
  const jumpApi = useRef<JumpApi | null>(null);
  const shownArea = useRef("");
  // While a jump scrolls, the areas it passes must not light up on the way.
  const jumpTarget = useRef("");
  const scrollY = useRef(0);
  // Area to return to once a filter change has re-laid the list out.
  const keepArea = useRef("");
  // The restore jump itself fires one scroll event that must not relabel the area.
  const skipScroll = useRef(false);
  const [register] = useState(() => (api: JumpApi) => {
    jumpApi.current = api;
  });

  const valid = !capacity || /^\d+$/.test(capacity);
  const areas = [...state.areas]
    .filter((a) => a.active !== false)
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  // Tables taken out of service are not offered to reception at all; the rest read A01, A02…
  const usable = state.tables
    .filter((t) => t.status !== "OUT_OF_SERVICE")
    .sort((a, b) => a.code.localeCompare(b.code, "vi", { numeric: true }));
  const fits = (t: RestaurantTable) => valid && (!capacity || t.capacity >= Number(capacity));
  const count = (value: StatusFilter) =>
    usable.filter((t) => fits(t) && (!value || t.status === value)).length;
  const sections = areas.map((a) => {
    const inArea = usable.filter((t) => t.areaId === a.id);
    const tables = inArea.filter((t) => fits(t) && (!status || t.status === status));
    return {
      id: a.id,
      name: a.name,
      free: inArea.filter((t) => t.status === "AVAILABLE").length,
      total: inArea.length,
      rows: tableRows(tables, columns),
    };
  });
  const show = (id: string) => {
    if (id === shownArea.current) return;
    shownArea.current = id;
    jumpApi.current?.set(id);
  };
  const track = (y: number, atEnd: boolean) => {
    // When every area fits on screen nothing is "scrolled to": keep the one last chosen.
    if (atEnd && y < 4) return;
    // The last area whose header has reached the top is the one in view; at the very
    // bottom that is the last area, even when it is too short to reach the top.
    const inView = atEnd
      ? areas[areas.length - 1]
      : areas.filter((a) => (offsets.current[a.id] ?? 0) <= y + 24).pop();
    if (!inView) return;
    if (jumpTarget.current) {
      if (inView.id !== jumpTarget.current) return;
      jumpTarget.current = "";
    }
    show(inView.id);
  };
  useEffect(() => {
    const jumpTo = (id: string) => {
      const y = offsets.current[id] ?? 0;
      // Nothing scrolls when the list is already there, so only lock for a real move.
      jumpTarget.current = Math.abs(scrollY.current - y) > 4 ? id : "";
      shownArea.current = id;
      jumpApi.current?.set(id);
      scroller.current?.scrollTo({ y, animated: true });
    };
    navigation.setOptions({
      headerRight: () => <AreaJump areas={areas} onJump={jumpTo} register={register} />,
    });
  }, [navigation, areas, register]);

  /** Filters reshape the list; remember the area in view so the list comes back to it. */
  const refilter = () => {
    keepArea.current = shownArea.current || areas[0]?.id || "";
    jumpTarget.current = "";
    // A filter that leaves the list the same height never reports a size change; let go
    // after a moment so scrolling updates the area buttons again.
    setTimeout(() => {
      keepArea.current = "";
    }, 250);
  };
  const changeCapacity = (value: string) => {
    refilter();
    setCapacity(value);
  };
  const setStatus = (value: StatusFilter) => {
    if (value === status) return;
    refilter();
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
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={capacity ? `Lọc số khách: từ ${capacity} chỗ` : "Lọc theo số khách"}
            accessibilityState={{ expanded: capacityOpen }}
            onPress={() => setCapacityOpen((shown) => !shown)}
            style={({ pressed }) => [
              styles.filter,
              styles.seatsFilter,
              (capacityOpen || !!capacity) && styles.filterOn,
              pressed && styles.pressed,
            ]}
          >
            <AppIcon
              name="people-outline"
              size={20}
              color={capacityOpen || capacity ? colors.white : colors.ink}
            />
            <Text
              style={[styles.filterLabel, (capacityOpen || !!capacity) && { color: colors.white }]}
            >
              {capacity && valid ? `từ ${capacity}` : "Số chỗ"}
            </Text>
          </Pressable>
        </View>
        {capacityOpen && (
          <View style={ui.panel}>
            <Field
              label="Sức chứa tối thiểu"
              keyboardType="number-pad"
              value={capacity}
              onChangeText={changeCapacity}
              placeholder="Số khách"
              error={valid ? undefined : "Nhập số nguyên không âm."}
            />
            {!!capacity && (
              <Button
                title="Xóa lọc sức chứa"
                variant="secondary"
                onPress={() => changeCapacity("")}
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
          // A finger on the list takes over from a jump still in flight.
          onTouchStart={() => {
            jumpTarget.current = "";
          }}
          keyboardShouldPersistTaps="handled"
          stickyHeaderIndices={Platform.OS === "web" ? undefined : sections.map((_, i) => i * 2)}
          scrollEventThrottle={32}
          onScroll={(e) => {
            const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
            scrollY.current = contentOffset.y;
            // A filter just reshaped the list: its own clamp scroll is not the user moving.
            if (keepArea.current) return;
            if (skipScroll.current) {
              skipScroll.current = false;
              return;
            }
            track(
              contentOffset.y,
              contentOffset.y + layoutMeasurement.height >= contentSize.height - 4,
            );
          }}
          contentContainerStyle={[ui.content, styles.listContent]}
          onContentSizeChange={() => {
            const id = keepArea.current;
            if (!id) return;
            keepArea.current = "";
            skipScroll.current = true;
            // Wait one frame so every area has reported its new position.
            requestAnimationFrame(() => {
              scroller.current?.scrollTo({ y: offsets.current[id] ?? 0, animated: false });
            });
          }}
        >
          {sections.flatMap((section) => {
            const head = (
              <View
                key={`${section.id}-head`}
                style={[styles.sectionHead, WEB_STICKY]}
                onLayout={(e) => {
                  heads.current[section.id] = e.nativeEvent.layout.height;
                }}
              >
                <Text style={styles.sectionTitle}>{section.name}</Text>
                <Text style={styles.sectionMeta}>
                  {section.free}/{section.total} bàn trống
                </Text>
              </View>
            );
            const rows = section.rows.length ? (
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
            );
            // Web: each area is its own box, so its pinned name slides away when the next
            // area arrives instead of stacking under it.
            if (Platform.OS === "web")
              return [
                <View
                  key={section.id}
                  onLayout={(e) => {
                    offsets.current[section.id] = e.nativeEvent.layout.y;
                  }}
                >
                  {head}
                  <View style={styles.body}>{rows}</View>
                </View>,
              ];
            // Native: headers are direct children for stickyHeaderIndices, which already push
            // each other; a pinned header reports y in its own wrapper, so the area is
            // located from its body: body top minus the header block above it.
            return [
              head,
              <View
                key={`${section.id}-body`}
                style={styles.body}
                onLayout={(e) => {
                  offsets.current[section.id] =
                    e.nativeEvent.layout.y - (heads.current[section.id] ?? 0) - HEAD_GAP;
                }}
              >
                {rows}
              </View>,
            ];
          })}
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
  head: { paddingTop: 12, paddingBottom: 6, gap: 8, flexGrow: 0 },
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
  seatsFilter: { flexGrow: 0, flexShrink: 0, flexBasis: 60, width: 60, gap: 2 },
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
  // paddingTop 1 offsets the header's marginTop -1: a native sticky header at y < 0
  // makes ScrollView build a non-monotonic inputRange and crash.
  listContent: { paddingTop: 1, gap: 0, paddingBottom: 120 },
  sectionHead: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: 8,
    // Pinned while its area scrolls: an opaque strip with a rule underneath, so the
    // cards passing beneath never show through above or behind the area name.
    marginTop: -1,
    paddingTop: 15,
    paddingBottom: 10,
    marginBottom: HEAD_GAP,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.background,
    zIndex: 1,
  },
  sectionTitle: { fontSize: 16, lineHeight: 22, fontFamily: fonts.bold, color: colors.ink },
  sectionMeta: { fontSize: 13, lineHeight: 18, fontFamily: fonts.medium, color: colors.success },
  body: { gap: 10, paddingBottom: 8 },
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
