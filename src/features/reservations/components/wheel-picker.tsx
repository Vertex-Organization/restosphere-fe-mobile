import { useRef, useState, type ComponentRef, type ReactNode } from "react";
import { Modal, Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@/components/ui/text";
import { AppIcon, Button, ui } from "@/components/ui";
import { colors, fonts, radius, shadows } from "@/theme";

const ITEM = 44;
const VISIBLE = 5;
const PAD = ITEM * Math.floor(VISIBLE / 2);

type Item = { value: number; label: string };

/**
 * One scrolling column. It settles on the row under the band once scrolling stops, and a
 * tapped row scrolls into the band too.
 */
function Wheel({
  items,
  value,
  onChange,
  label,
}: {
  items: Item[];
  value: number;
  onChange(value: number): void;
  label: string;
}) {
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const settle = useRef<ReturnType<typeof setTimeout> | null>(null);
  const start = Math.max(
    0,
    items.findIndex((item) => item.value === value),
  );
  const [active, setActive] = useState(start);
  const pick = (index: number, animated = true) => {
    const i = Math.min(items.length - 1, Math.max(0, index));
    setActive(i);
    scroller.current?.scrollTo({ y: i * ITEM, animated });
    onChange(items[i].value);
  };
  return (
    <ScrollView
      ref={scroller}
      accessibilityLabel={label}
      style={styles.wheel}
      contentContainerStyle={{ paddingVertical: PAD }}
      showsVerticalScrollIndicator={false}
      snapToInterval={Platform.OS === "web" ? undefined : ITEM}
      decelerationRate="fast"
      scrollEventThrottle={16}
      onLayout={() => scroller.current?.scrollTo({ y: start * ITEM, animated: false })}
      onScroll={(e) => {
        const i = Math.min(
          items.length - 1,
          Math.max(0, Math.round(e.nativeEvent.contentOffset.y / ITEM)),
        );
        if (i !== active) setActive(i);
        if (settle.current) clearTimeout(settle.current);
        // No momentum events on the web: settle a moment after the last scroll instead.
        settle.current = setTimeout(() => pick(i), 140);
      }}
    >
      {items.map((item, i) => (
        <Pressable
          key={item.value}
          accessibilityRole="button"
          accessibilityState={{ selected: i === active }}
          onPress={() => pick(i)}
          style={styles.item}
        >
          <Text style={[styles.itemText, i === active && styles.itemOn]}>{item.label}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

export type WheelColumn = {
  key: string;
  label: string;
  items: Item[];
  value: number;
  /** Width weight; a year column needs more room than a day. */
  flex?: number;
};

/** "‹ 2026 ›": steps a value one at a time, each way stopping at its limit. */
export function Stepper({
  label,
  value,
  canBack,
  canForward,
  onChange,
}: {
  label: string;
  value: number;
  canBack: boolean;
  canForward: boolean;
  onChange(value: number): void;
}) {
  const arrow = (dir: -1 | 1, enabled: boolean) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={dir < 0 ? `${label} trước` : `${label} sau`}
      accessibilityState={{ disabled: !enabled }}
      disabled={!enabled}
      onPress={() => onChange(value + dir)}
      style={({ pressed }) => [
        styles.arrow,
        !enabled && styles.arrowOff,
        pressed && { backgroundColor: colors.primarySoft },
      ]}
    >
      <AppIcon
        name={dir < 0 ? "chevron-back" : "chevron-forward"}
        size={20}
        color={enabled ? colors.primary : colors.subtle}
      />
    </Pressable>
  );
  return (
    <View style={styles.stepper}>
      {arrow(-1, canBack)}
      <Text accessibilityLabel={`${label} ${value}`} style={styles.stepperValue}>
        {label} {value}
      </Text>
      {arrow(1, canForward)}
    </View>
  );
}

/** A sheet of scrolling columns with a fixed band marking the chosen row. */
export function WheelSheet({
  visible,
  title,
  preview,
  note,
  header,
  columns,
  onChange,
  onCancel,
  onDone,
  doneDisabled,
}: {
  /** Shown above the columns, e.g. a year stepper. */
  header?: ReactNode;
  visible: boolean;
  title: string;
  /** The value as chosen so far, e.g. "Thứ ba, 15/12/2026". */
  preview: string;
  /** Why the value cannot be used, shown in place of nothing. */
  note?: string;
  columns: WheelColumn[];
  onChange(key: string, value: number): void;
  onCancel(): void;
  onDone(): void;
  doneDisabled?: boolean;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <Pressable accessibilityLabel="Đóng" style={styles.backdrop} onPress={onCancel} />
      <View style={[styles.sheet, { paddingBottom: 16 + insets.bottom }]}>
        <View style={styles.head}>
          <Text style={ui.caption}>{title}</Text>
          <Text style={styles.preview}>{preview}</Text>
          {!!note && <Text style={styles.note}>{note}</Text>}
        </View>
        {header}
        <View style={styles.columns}>
          <View pointerEvents="none" style={styles.band} />
          {columns.map((column) => (
            <View key={column.key} style={{ flex: column.flex ?? 1 }}>
              <Wheel
                key={`${column.key}-${column.items[0]?.value}-${column.items.length}`}
                label={column.label}
                items={column.items}
                value={column.value}
                onChange={(value) => onChange(column.key, value)}
              />
            </View>
          ))}
        </View>
        <View style={styles.actions}>
          <View style={{ flex: 1 }}>
            <Button title="Hủy" variant="secondary" onPress={onCancel} />
          </View>
          <View style={{ flex: 2 }}>
            <Button title="Xong" onPress={onDone} disabled={doneDisabled} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: colors.overlay },
  sheet: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    maxWidth: 520,
    width: "100%",
    alignSelf: "center",
    gap: 14,
    paddingTop: 18,
    paddingHorizontal: 20,
    backgroundColor: colors.white,
    borderTopLeftRadius: radius.panel,
    borderTopRightRadius: radius.panel,
    boxShadow: shadows.card,
  },
  head: { alignItems: "center", gap: 2 },
  preview: { fontSize: 20, lineHeight: 28, fontFamily: fonts.bold, color: colors.ink },
  note: { fontSize: 13, lineHeight: 18, fontFamily: fonts.medium, color: colors.danger },
  columns: { flexDirection: "row", gap: 8, height: ITEM * VISIBLE },
  band: {
    position: "absolute",
    left: 0,
    right: 0,
    top: PAD,
    height: ITEM,
    borderRadius: radius.control,
    backgroundColor: colors.primarySoft,
  },
  wheel: { flex: 1 },
  item: { height: ITEM, alignItems: "center", justifyContent: "center" },
  itemText: {
    fontSize: 17,
    lineHeight: 24,
    fontFamily: fonts.medium,
    color: colors.muted,
    fontVariant: ["tabular-nums"],
  },
  itemOn: { fontFamily: fonts.bold, color: colors.primary },
  actions: { flexDirection: "row", gap: 10 },
  stepper: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  stepperValue: { fontSize: 17, lineHeight: 24, fontFamily: fonts.bold, color: colors.ink },
  arrow: {
    width: 44,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.control,
    backgroundColor: colors.white,
  },
  arrowOff: { backgroundColor: colors.background, borderColor: colors.background },
});
