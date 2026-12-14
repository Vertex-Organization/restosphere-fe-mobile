import { useRef, useState, type ComponentRef } from "react";
import { Pressable, StyleSheet, TextInput, View, type TextStyle } from "react-native";
import { Text } from "@/components/ui/text";
import { ui } from "@/components/ui";
import { colors, fonts, radius } from "@/theme";
import { maskSlots, maskText, onlyDigits } from "../date-input";

// outlineStyle "none" is web-only, so it is not in React Native's style types.
const NO_FOCUS_RING = { outlineStyle: "none" } as unknown as TextStyle;

/**
 * A fixed dd/mm/yyyy or hh:mm box. Digits fill the slots left to right and the separators
 * never move, so the keyboard's delete key only removes digits. Tapping a filled box and
 * typing starts it over, so staff never have to clear it first.
 */
export function MaskedField({
  label,
  mask,
  value,
  onChange,
  error,
}: {
  label: string;
  mask: string;
  value: string;
  onChange(digits: string): void;
  error?: string;
}) {
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const [focused, setFocused] = useState(false);
  // The first digit typed after focusing replaces what was there; deleting edits it instead.
  const [fresh, setFresh] = useState(false);
  const slots = maskSlots(value, mask);
  const next = slots.find((slot) => slot.kind === "empty");
  function change(text: string) {
    const digits = text.replace(/\D/g, "");
    if (fresh && digits.length > value.length) {
      onChange(onlyDigits(digits.slice(value.length), mask));
    } else {
      onChange(onlyDigits(digits, mask));
    }
    setFresh(false);
  }
  return (
    <View style={{ gap: 6 }}>
      <Text style={ui.label}>{label}</Text>
      <Pressable
        accessible={false}
        onPress={() => input.current?.focus()}
        style={[
          styles.box,
          { borderColor: error ? colors.danger : focused ? colors.primary : colors.border },
        ]}
      >
        <View style={styles.slots} pointerEvents="none">
          {slots.map((slot, i) => {
            const caret = focused && slot === next;
            return (
              <Text
                key={i}
                style={[
                  styles.slot,
                  slot.kind === "empty" && styles.empty,
                  slot.kind === "separator" && styles.separator,
                  caret && styles.caret,
                  fresh && slot.kind === "digit" && styles.replace,
                ]}
              >
                {slot.kind === "empty" ? "_" : slot.char}
              </Text>
            );
          })}
        </View>
        <TextInput
          ref={input}
          accessibilityLabel={label}
          accessibilityHint={`Nhập số theo dạng ${mask}`}
          value={maskText(value, mask)}
          onChangeText={change}
          keyboardType="number-pad"
          caretHidden
          contextMenuHidden
          onFocus={() => {
            setFocused(true);
            setFresh(value.length > 0);
          }}
          onBlur={() => {
            setFocused(false);
            setFresh(false);
          }}
          style={[styles.hidden, NO_FOCUS_RING]}
        />
      </Pressable>
      {error && (
        <Text accessibilityLiveRegion="polite" style={{ color: colors.danger }}>
          {error}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    minHeight: 48,
    justifyContent: "center",
    paddingHorizontal: 12,
    borderWidth: 1,
    borderRadius: radius.control,
    backgroundColor: colors.white,
  },
  slots: { flexDirection: "row", alignItems: "center" },
  slot: {
    fontSize: 17,
    lineHeight: 24,
    fontFamily: fonts.medium,
    color: colors.ink,
    fontVariant: ["tabular-nums"],
    minWidth: 10,
    textAlign: "center",
  },
  empty: { color: colors.subtle },
  separator: { color: colors.muted, paddingHorizontal: 1 },
  // The slot the next digit goes into.
  caret: { color: colors.primary, borderBottomWidth: 2, borderBottomColor: colors.primary },
  // A box about to be retyped shows its digits softer until the first key.
  replace: { color: colors.muted },
  hidden: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    opacity: 0,
    color: "transparent",
  },
});
