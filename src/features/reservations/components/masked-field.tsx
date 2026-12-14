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
 * never move, so delete only removes digits. Focusing the box empties it so the date is
 * typed from the start; leaving it empty brings the previous value back.
 *
 * The real input stays empty and only reports keys, so where the caret sits (a mouse click
 * in the middle of the box on desktop) can never put a digit out of order.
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
  // The value before focusing, put back when the box is left without typing anything.
  const [before, setBefore] = useState("");
  const slots = maskSlots(value, mask);
  const next = slots.find((slot) => slot.kind === "empty");
  function type(text: string) {
    const digits = text.replace(/\D/g, "");
    if (digits) onChange(onlyDigits(value + digits, mask));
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
          accessibilityValue={{ text: maskText(value, mask) }}
          value=""
          onChangeText={type}
          onKeyPress={(e) => {
            if (e.nativeEvent.key === "Backspace") onChange(value.slice(0, -1));
          }}
          keyboardType="number-pad"
          caretHidden
          contextMenuHidden
          onFocus={() => {
            setFocused(true);
            setBefore(value);
            onChange("");
          }}
          onBlur={() => {
            setFocused(false);
            if (!value && before) onChange(before);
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
