import { router, useLocalSearchParams, useNavigation } from "expo-router";
import { useEffect, useRef, useState, type ComponentRef } from "react";
import {
  Animated,
  Easing,
  Modal,
  Pressable,
  ScrollView,
  TextInput,
  StyleSheet,
  Platform,
  View,
  Dimensions,
  type TextStyle,
  type ViewStyle,
  type ScrollViewInstance,
} from "react-native";
import { Text } from "@/components/ui/text";
import { Screen } from "@/components/layout/screen";
import { AppIcon, EmptyState, ui } from "@/components/ui";
import { useApp } from "@/store/app-store";
import { colors, fonts, radius } from "@/theme";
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
type Anchor = { x: number; y: number; w: number; h: number };

function AreaJump({
  areas,
  onJump,
  register,
  filtered,
  filterOpen,
  onFilter,
}: {
  areas: { id: string; name: string }[];
  onJump(id: string): void;
  register(api: JumpApi): void;
  /** How many filters are on (status, seats); 0 shows the plain button. */
  filtered: number;
  filterOpen: boolean;
  onFilter(anchor: Anchor): void;
}) {
  // The highlight lives here so scrolling only re-renders these three buttons.
  const [active, setActive] = useState(areas[0]?.id ?? "");
  const button = useRef<ComponentRef<typeof View>>(null);
  useEffect(() => register({ set: setActive }), [register]);
  const on = filtered > 0;
  return (
    <View style={styles.tools}>
      <View style={styles.jump}>
        {areas.map((a, index) => {
          const current = a.id === active;
          return (
            <Pressable
              key={a.id}
              accessibilityRole="button"
              accessibilityLabel={`Tới ${a.name}`}
              accessibilityState={{ selected: current }}
              onPress={() => onJump(a.id)}
              style={({ pressed }) => [
                styles.jumpItem,
                index > 0 && styles.jumpDivider,
                current && styles.jumpOn,
                pressed && !current && { backgroundColor: colors.surface },
              ]}
            >
              <Text style={[styles.jumpText, current && { color: colors.white }]}>
                {areaShort(a.name)}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Pressable
        ref={button}
        accessibilityRole="button"
        accessibilityLabel={on ? `Bộ lọc bàn, đang bật ${filtered}` : "Bộ lọc bàn"}
        accessibilityState={{ expanded: filterOpen }}
        onPress={() => button.current?.measureInWindow((x, y, w, h) => onFilter({ x, y, w, h }))}
        style={({ pressed }) => [
          styles.filterButton,
          on && styles.filterButtonOn,
          pressed && styles.pressed,
        ]}
      >
        <AppIcon name="funnel-outline" size={18} color={on ? colors.white : colors.primary} />
        {on && (
          <View style={styles.filterBadge}>
            <Text style={styles.filterBadgeText}>{filtered}</Text>
          </View>
        )}
      </Pressable>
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
  const [capacity, setCapacity] = useState(0);
  const [filterOpen, setFilterOpen] = useState(false);
  const [seatFocus, setSeatFocus] = useState(false);
  const [menuAt, setMenuAt] = useState({ top: 0, right: 0 });
  const [menuFade] = useState(() => new Animated.Value(0));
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

  const areas = [...state.areas]
    .filter((a) => a.active !== false)
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  // Tables taken out of service are not offered to reception at all; the rest read A01, A02…
  const usable = state.tables
    .filter((t) => t.status !== "OUT_OF_SERVICE")
    .sort((a, b) => a.code.localeCompare(b.code, "vi", { numeric: true }));
  const fits = (t: RestaurantTable) => t.capacity >= capacity;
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
  const filtered = (status ? 1 : 0) + (capacity ? 1 : 0);
  // The filter list drops open under the funnel button, right edges lined up.
  const [openFilter] = useState(() => (at: Anchor) => {
    setMenuAt({
      top: at.y + at.h + 6,
      right: Math.max(8, Dimensions.get("window").width - (at.x + at.w)),
    });
    menuFade.setValue(0);
    Animated.timing(menuFade, {
      toValue: 1,
      duration: 150,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
    setFilterOpen(true);
  });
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
      headerRight: () => (
        <AreaJump
          areas={areas}
          onJump={jumpTo}
          register={register}
          filtered={filtered}
          filterOpen={filterOpen}
          onFilter={openFilter}
        />
      ),
    });
  }, [navigation, areas, register, filtered, filterOpen, openFilter]);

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
  const flash = () => {
    fade.setValue(0.3);
    Animated.timing(fade, {
      toValue: 1,
      duration: 150,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  };
  const changeCapacity = (value: number) => {
    setFilterOpen(false);
    if (value === capacity) return;
    refilter();
    setCapacity(value);
    flash();
  };
  // Typing filters as it goes and keeps the list open; only digits are taken.
  const typeCapacity = (text: string) => {
    const value = Number(text.replace(/\D/g, "")) || 0;
    if (value === capacity) return;
    refilter();
    setCapacity(value);
  };
  // Picking a status keeps the list open so seats can be set in the same go.
  const setStatus = (value: StatusFilter) => {
    if (value === status) return;
    refilter();
    router.setParams({ status: value });
    flash();
  };
  const statusLabel = STATUS_FILTERS.find((f) => f.value === status)?.label ?? "";
  const filterNote = [status && statusLabel, capacity && `từ ${capacity} chỗ`]
    .filter(Boolean)
    .join(" · ");

  return (
    <Screen tabbed scroll={false}>
      {!!filtered && (
        <View style={[ui.content, styles.head]}>
          <Text style={styles.filterNote}>
            Đang lọc: <Text style={styles.filterNoteValue}>{filterNote}</Text>
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              changeCapacity(0);
              setStatus("");
            }}
            hitSlop={8}
          >
            <Text style={styles.clear}>Bỏ lọc</Text>
          </Pressable>
        </View>
      )}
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
      <Modal
        visible={filterOpen}
        transparent
        animationType="none"
        onRequestClose={() => setFilterOpen(false)}
      >
        <Pressable
          accessibilityLabel="Đóng bộ lọc"
          style={StyleSheet.absoluteFill}
          onPress={() => setFilterOpen(false)}
        />
        <Animated.View
          style={[styles.menu, { top: menuAt.top, right: menuAt.right, opacity: menuFade }]}
        >
          <View style={styles.menuHead}>
            <Text style={styles.menuHeading}>Lọc bàn</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Đóng bộ lọc"
              hitSlop={6}
              onPress={() => setFilterOpen(false)}
              style={({ pressed }) => [styles.menuClose, pressed && styles.pressed]}
            >
              <AppIcon name="close" size={18} color={colors.muted} />
            </Pressable>
          </View>
          <Text style={styles.menuTitle}>Trạng thái</Text>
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
                  styles.menuRow,
                  on && styles.menuRowOn,
                  pressed && !on && { backgroundColor: colors.surface },
                ]}
              >
                <AppIcon name="checkmark" size={18} color={on ? colors.primary : "transparent"} />
                <Text style={[styles.menuText, on && styles.menuTextOn]}>{f.label}</Text>
                <Text style={styles.menuCount}>{count(f.value)}</Text>
              </Pressable>
            );
          })}
          <View style={styles.menuLine} />
          <Text style={styles.menuTitle}>Số khách</Text>
          <View style={styles.seats}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Bớt một khách"
              disabled={!capacity}
              onPress={() => typeCapacity(String(capacity - 1))}
              style={({ pressed }) => [
                styles.step,
                !capacity && styles.stepOff,
                pressed && styles.pressed,
              ]}
            >
              <AppIcon name="remove" size={20} color={capacity ? colors.primary : colors.subtle} />
            </Pressable>
            <TextInput
              accessibilityLabel="Số khách tối thiểu"
              value={capacity ? String(capacity) : ""}
              onChangeText={typeCapacity}
              onSubmitEditing={() => setFilterOpen(false)}
              onFocus={() => setSeatFocus(true)}
              onBlur={() => setSeatFocus(false)}
              keyboardType="number-pad"
              returnKeyType="done"
              maxLength={2}
              placeholder="Tất cả"
              placeholderTextColor={colors.muted}
              style={[styles.seatInput, seatFocus && styles.seatInputOn]}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Thêm một khách"
              disabled={capacity >= 99}
              onPress={() => typeCapacity(String(capacity + 1))}
              style={({ pressed }) => [styles.step, pressed && styles.pressed]}
            >
              <AppIcon name="add" size={20} color={colors.primary} />
            </Pressable>
          </View>
          <Text style={styles.seatHint}>
            {filterNote || "Tất cả bàn"} ·{" "}
            <Text style={styles.seatHintCount}>{count(status)} bàn</Text>
          </Text>
        </Animated.View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: {
    paddingTop: 10,
    paddingBottom: 0,
    flexGrow: 0,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  filterNote: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    fontFamily: fonts.regular,
    color: colors.muted,
  },
  filterNoteValue: { fontFamily: fonts.bold, color: colors.primary },
  clear: { fontSize: 13, lineHeight: 18, fontFamily: fonts.bold, color: colors.primary },
  tools: { flexDirection: "row", alignItems: "center", gap: 8 },
  filterButton: {
    width: 38,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.control,
    backgroundColor: colors.white,
  },
  filterButtonOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  filterBadge: {
    position: "absolute",
    top: 2,
    right: 2,
    minWidth: 15,
    paddingHorizontal: 3,
    alignItems: "center",
    borderRadius: radius.badge,
    backgroundColor: colors.brandGold,
  },
  filterBadgeText: {
    fontSize: 10,
    lineHeight: 14,
    fontFamily: fonts.bold,
    color: colors.ink,
    fontVariant: ["tabular-nums"],
  },
  menu: {
    position: "absolute",
    width: 248,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.control,
    overflow: "hidden",
    backgroundColor: colors.white,
    boxShadow: "0 8px 24px rgba(22, 50, 59, 0.14)",
  },
  menuTitle: {
    paddingHorizontal: 14,
    paddingTop: 4,
    paddingBottom: 4,
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.bold,
    color: colors.muted,
  },
  menuRow: {
    minHeight: 42,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 12,
  },
  menuRowOn: { backgroundColor: colors.primarySoft },
  menuText: { flex: 1, fontSize: 15, lineHeight: 20, fontFamily: fonts.medium, color: colors.ink },
  menuTextOn: { fontFamily: fonts.bold, color: colors.primary },
  menuCount: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.bold,
    color: colors.ink,
    fontVariant: ["tabular-nums"],
  },
  menuLine: { height: 1, marginVertical: 8, backgroundColor: colors.border },
  seats: { flexDirection: "row", gap: 6, paddingHorizontal: 12, paddingTop: 4 },
  seatInput: {
    flex: 1,
    minWidth: 0,
    height: 42,
    paddingHorizontal: 8,
    textAlign: "center",
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.control,
    backgroundColor: colors.white,
    fontSize: 16,
    fontFamily: fonts.bold,
    color: colors.ink,
    // No browser focus ring; the teal border marks focus instead.
    outlineStyle: "none",
  } as unknown as TextStyle,
  seatInputOn: { borderColor: colors.primary },
  step: {
    width: 44,
    height: 42,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.control,
    backgroundColor: colors.white,
  },
  stepOff: { backgroundColor: colors.surface },
  seatHintCount: { fontFamily: fonts.bold, color: colors.primary },
  menuHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingLeft: 14,
    paddingRight: 8,
    paddingBottom: 4,
  },
  menuHeading: { fontSize: 15, lineHeight: 20, fontFamily: fonts.bold, color: colors.ink },
  menuClose: { width: 32, height: 32, alignItems: "center", justifyContent: "center" },
  seatHint: {
    paddingHorizontal: 14,
    paddingTop: 6,
    paddingBottom: 4,
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.regular,
    color: colors.muted,
  },
  pressed: { transform: [{ scale: 0.96 }] },
  // paddingTop 1 offsets the header's marginTop -1: a native sticky header at y < 0
  // makes ScrollView build a non-monotonic inputRange and crash.
  listContent: { paddingTop: 1, gap: 0, paddingBottom: 120 },
  sectionHead: {
    flexDirection: "row",
    alignItems: "center",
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
  sectionTitle: {
    flexShrink: 1,
    fontSize: 16,
    lineHeight: 22,
    fontFamily: fonts.bold,
    color: colors.ink,
  },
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
