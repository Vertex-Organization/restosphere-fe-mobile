import { type ComponentRef, useRef, useState } from "react";
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from "react-native";
import { Text } from "@/components/ui/text";
import { SafeAreaView } from "react-native-safe-area-context";
import { colors, fonts, radius, spacing } from "@/theme";
import { AppIcon } from "./app-icon";
import { ui } from "./styles";

const LIST_MAX_HEIGHT = 300;
const LIST_SHADOW = "0 4px 14px rgba(22, 50, 59, 0.12)";

type Anchor = { x: number; y: number; width: number; height: number };

export function Select({
  label,
  value,
  options,
  onChange,
  placeholder,
  disabled,
  compact = false,
  strong = false,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange(value: string): void;
  placeholder?: string;
  disabled?: boolean;
  compact?: boolean;
  /** Solid primary trigger, for the main filters of a screen. */
  strong?: boolean;
}) {
  const triggerRef = useRef<ComponentRef<typeof Pressable>>(null);
  const { height: windowHeight, width: windowWidth } = useWindowDimensions();
  const [anchor, setAnchor] = useState<Anchor>();
  const [open, setOpen] = useState(false);
  const isWeb = Platform.OS === "web";
  const anchored = isWeb || compact;
  const selected = options.find((o) => o.value === value);
  const text = selected?.label ?? placeholder ?? "";

  function openList() {
    if (disabled) return;
    if (!anchored) return setOpen(true);
    triggerRef.current?.measureInWindow((x, y, width, height) => {
      setAnchor({ x, y, width, height });
      setOpen(true);
    });
  }
  function pick(next: string) {
    setOpen(false);
    if (next !== value) onChange(next);
  }
  const rows = options.map((o) => {
    const active = o.value === value;
    return (
      <Pressable
        key={o.value}
        accessibilityRole="menuitem"
        accessibilityState={{ selected: active }}
        onPress={() => pick(o.value)}
        style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => ({
          paddingVertical: 12,
          paddingHorizontal: 14,
          backgroundColor: active || pressed || hovered ? colors.surface : colors.white,
        })}
      >
        <Text
          style={[
            compact ? ui.label : ui.text,
            { fontFamily: active ? fonts.bold : fonts.regular },
          ]}
        >
          {o.label}
        </Text>
      </Pressable>
    );
  });
  const below = anchor ? anchor.y + anchor.height + 4 : 0;
  const listLimit = compact ? 420 : LIST_MAX_HEIGHT;
  const spaceBelow = windowHeight - below - spacing.sm;
  const spaceAbove = anchor ? anchor.y - spacing.sm : 0;
  const placeAbove = !!anchor && spaceBelow < listLimit && spaceAbove > spaceBelow;
  const maxHeight = Math.min(listLimit, Math.max(0, placeAbove ? spaceAbove : spaceBelow));
  const menuWidth =
    anchor && compact
      ? Math.min(windowWidth - spacing.md, Math.max(anchor.width, 208))
      : anchor?.width;
  return (
    <View style={{ gap: 6 }}>
      {!compact && <Text style={ui.label}>{label}</Text>}
      <Pressable
        ref={triggerRef}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${text}`}
        accessibilityState={{ disabled: !!disabled, expanded: open }}
        disabled={disabled}
        onPress={openList}
        style={{
          minHeight: compact ? 44 : 48,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          paddingHorizontal: compact ? spacing.sm : 14,
          paddingVertical: compact ? spacing.xs : 0,
          backgroundColor: strong ? colors.primary : compact ? colors.primarySoft : colors.white,
          borderRadius: radius.control,
          borderCurve: "continuous",
          borderWidth: 1,
          borderColor: strong ? colors.primary : compact ? colors.primaryBorder : colors.border,
          opacity: disabled ? 0.5 : 1,
        }}
      >
        <Text
          numberOfLines={1}
          ellipsizeMode="tail"
          style={[
            compact ? ui.caption : ui.text,
            {
              flex: 1,
              color: strong
                ? colors.white
                : compact
                  ? colors.primary
                  : selected
                    ? colors.ink
                    : colors.muted,
            },
            compact && { fontFamily: fonts.medium },
          ]}
        >
          {text}
        </Text>
        <AppIcon
          name={open ? "chevron-up" : "chevron-down"}
          size={compact ? 14 : 18}
          color={strong ? colors.white : compact ? colors.primary : colors.muted}
        />
      </Pressable>
      {open && (
        <Modal
          visible
          transparent
          animationType={anchored ? "none" : "slide"}
          onRequestClose={() => setOpen(false)}
        >
          {anchored && anchor && menuWidth !== undefined ? (
            <View style={{ flex: 1 }}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Đóng danh sách"
                onPress={() => setOpen(false)}
                style={StyleSheet.absoluteFill}
              />
              <View
                style={{
                  position: "absolute",
                  left: compact
                    ? Math.max(
                        spacing.sm,
                        Math.min(
                          anchor.x + anchor.width - menuWidth,
                          windowWidth - menuWidth - spacing.sm,
                        ),
                      )
                    : anchor.x,
                  width: menuWidth,
                  ...(placeAbove ? { bottom: windowHeight - anchor.y + 4 } : { top: below }),
                  maxHeight,
                  backgroundColor: colors.white,
                  borderRadius: radius.control,
                  borderCurve: "continuous",
                  borderWidth: 1,
                  borderColor: colors.border,
                  boxShadow: LIST_SHADOW,
                  overflow: "hidden",
                }}
              >
                <ScrollView accessibilityRole="menu" keyboardShouldPersistTaps="handled">
                  {rows}
                </ScrollView>
              </View>
            </View>
          ) : (
            <View style={{ flex: 1, backgroundColor: colors.overlay, justifyContent: "flex-end" }}>
              <Pressable
                accessibilityLabel="Đóng danh sách"
                onPress={() => setOpen(false)}
                style={{ flex: 1 }}
              />
              <SafeAreaView
                edges={["bottom"]}
                style={{
                  backgroundColor: colors.white,
                  borderTopLeftRadius: radius.panel,
                  borderTopRightRadius: radius.panel,
                  borderCurve: "continuous",
                  paddingTop: 8,
                }}
              >
                <Text style={[ui.heading, { paddingHorizontal: 14, paddingVertical: 8 }]}>
                  {label}
                </Text>
                <ScrollView accessibilityRole="menu" style={{ maxHeight: LIST_MAX_HEIGHT }}>
                  {rows}
                </ScrollView>
              </SafeAreaView>
            </View>
          )}
        </Modal>
      )}
    </View>
  );
}
