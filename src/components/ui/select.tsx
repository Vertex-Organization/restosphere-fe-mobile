import { type ComponentRef, useRef, useState } from "react";
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { colors, radius } from "@/theme";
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
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange(value: string): void;
  placeholder?: string;
  disabled?: boolean;
}) {
  const triggerRef = useRef<ComponentRef<typeof Pressable>>(null);
  const { height: windowHeight } = useWindowDimensions();
  const [anchor, setAnchor] = useState<Anchor>();
  const [open, setOpen] = useState(false);
  const isWeb = Platform.OS === "web";
  const selected = options.find((o) => o.value === value);
  const text = selected?.label ?? placeholder ?? "";

  function openList() {
    if (disabled) return;
    if (!isWeb) return setOpen(true);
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
        <Text style={[ui.text, { fontWeight: active ? "700" : "400" }]}>{o.label}</Text>
      </Pressable>
    );
  });
  const below = anchor ? anchor.y + anchor.height + 4 : 0;
  const placeAbove = !!anchor && below + LIST_MAX_HEIGHT > windowHeight && anchor.y > LIST_MAX_HEIGHT;
  return (
    <View style={{ gap: 6 }}>
      <Text style={ui.label}>{label}</Text>
      <Pressable
        ref={triggerRef}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${text}`}
        accessibilityState={{ disabled: !!disabled, expanded: open }}
        disabled={disabled}
        onPress={openList}
        style={{
          minHeight: 48,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          paddingHorizontal: 14,
          backgroundColor: colors.white,
          borderRadius: radius.control,
          borderCurve: "continuous",
          borderWidth: 1,
          borderColor: colors.border,
          opacity: disabled ? 0.5 : 1,
        }}
      >
        <Text
          numberOfLines={1}
          style={[ui.text, { flex: 1, color: selected ? colors.ink : colors.muted }]}
        >
          {text}
        </Text>
        <AppIcon name="chevron-down" size={18} color={colors.muted} />
      </Pressable>
      {open && (
        <Modal
          visible
          transparent
          animationType={isWeb ? "none" : "slide"}
          onRequestClose={() => setOpen(false)}
        >
          {isWeb && anchor ? (
            <Pressable
              accessibilityLabel="Đóng danh sách"
              onPress={() => setOpen(false)}
              style={{ flex: 1 }}
            >
              <View
                style={{
                  position: "absolute",
                  left: anchor.x,
                  width: anchor.width,
                  ...(placeAbove
                    ? { bottom: windowHeight - anchor.y + 4 }
                    : { top: below }),
                  maxHeight: LIST_MAX_HEIGHT,
                  backgroundColor: colors.white,
                  borderRadius: radius.control,
                  borderCurve: "continuous",
                  borderWidth: 1,
                  borderColor: colors.border,
                  boxShadow: LIST_SHADOW,
                  overflow: "hidden",
                }}
              >
                <ScrollView accessibilityRole="menu">{rows}</ScrollView>
              </View>
            </Pressable>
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
