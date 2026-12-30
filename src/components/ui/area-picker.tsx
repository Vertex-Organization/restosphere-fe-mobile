import { type ComponentRef, useRef, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from "react-native";
import { Text } from "@/components/ui/text";
import { colors, fonts, radius, spacing } from "@/theme";
import { AppIcon } from "./app-icon";
import { ui } from "./styles";

type Anchor = { x: number; y: number; width: number; height: number };
export type AreaOption = { id: string; name: string };

const MENU_WIDTH = 248;

/** "Khu C · Sảnh chính" reads "Khu C" on the button; the list shows the whole name. */
const shortName = (name: string) => name.split("·")[0].trim();

/**
 * Area switch as a drop-down: a map button that shows the area in view and opens a list with
 * every area's full name ("Khu C - Sảnh chính"), instead of a row of A | B | C buttons.
 */
export function AreaPicker({
  areas,
  value,
  onChange,
  allLabel,
}: {
  areas: AreaOption[];
  value: string;
  onChange(id: string): void;
  /** Adds a first row with this label and the empty id, for screens where "no area" is a choice. */
  allLabel?: string;
}) {
  const trigger = useRef<ComponentRef<typeof Pressable>>(null);
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const [anchor, setAnchor] = useState<Anchor>();
  const options = allLabel ? [{ id: "", name: allLabel }, ...areas] : areas;
  const current = options.find((o) => o.id === value);
  const label = current ? (current.id ? shortName(current.name) : current.name) : "Khu";
  const width = Math.min(MENU_WIDTH, windowWidth - spacing.md);

  function open() {
    trigger.current?.measureInWindow((x, y, w, h) => setAnchor({ x, y, width: w, height: h }));
  }
  function pick(id: string) {
    setAnchor(undefined);
    if (id !== value) onChange(id);
  }
  return (
    <View>
      <Pressable
        ref={trigger}
        accessibilityRole="button"
        accessibilityLabel={`Chọn khu, đang xem ${current?.name ?? "chưa chọn"}`}
        accessibilityState={{ expanded: !!anchor }}
        onPress={open}
        style={({ pressed }) => ({
          minHeight: 36,
          maxWidth: 160,
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          paddingHorizontal: 10,
          borderRadius: radius.control,
          borderCurve: "continuous",
          borderWidth: 1,
          borderColor: colors.primaryBorder,
          backgroundColor: pressed || anchor ? colors.primarySoft : colors.white,
        })}
      >
        <AppIcon name="map-outline" size={17} color={colors.primary} />
        <Text
          numberOfLines={1}
          style={{ flexShrink: 1, fontSize: 14, lineHeight: 20, fontFamily: fonts.bold, color: colors.ink }}
        >
          {label}
        </Text>
        <AppIcon name={anchor ? "chevron-up" : "chevron-down"} size={14} color={colors.primary} />
      </Pressable>
      {!!anchor && (
        <Modal visible transparent animationType="none" onRequestClose={() => setAnchor(undefined)}>
          <View style={{ flex: 1 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Đóng danh sách khu"
              onPress={() => setAnchor(undefined)}
              style={StyleSheet.absoluteFill}
            />
            <View
              style={{
                position: "absolute",
                top: anchor.y + anchor.height + 4,
                left: Math.max(
                  spacing.sm,
                  Math.min(anchor.x + anchor.width - width, windowWidth - width - spacing.sm),
                ),
                width,
                maxHeight: Math.max(160, windowHeight - anchor.y - anchor.height - 24),
                backgroundColor: colors.white,
                borderRadius: radius.control,
                borderCurve: "continuous",
                borderWidth: 1,
                borderColor: colors.border,
                boxShadow: "0 4px 14px rgba(22, 50, 59, 0.12)",
                overflow: "hidden",
              }}
            >
              <ScrollView accessibilityRole="menu">
                {options.map((o) => {
                  const on = o.id === value;
                  return (
                    <Pressable
                      key={o.id || "all"}
                      accessibilityRole="menuitem"
                      accessibilityState={{ selected: on }}
                      onPress={() => pick(o.id)}
                      style={({ pressed }) => ({
                        minHeight: 44,
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 8,
                        paddingVertical: 10,
                        paddingHorizontal: 14,
                        backgroundColor: on || pressed ? colors.surface : colors.white,
                      })}
                    >
                      <Text
                        style={[
                          ui.label,
                          { flex: 1, fontFamily: on ? fonts.bold : fonts.regular },
                        ]}
                      >
                        {o.name.replace(/\s*·\s*/, " - ")}
                      </Text>
                      {on && <AppIcon name="checkmark" size={18} color={colors.primary} />}
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
          </View>
        </Modal>
      )}
    </View>
  );
}
