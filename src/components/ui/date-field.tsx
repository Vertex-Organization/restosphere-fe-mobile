import { DateTimePicker } from "@expo/ui/community/datetime-picker";
import { useState, type ReactNode } from "react";
import { Platform, View } from "react-native";
import { Text } from "@/components/ui/text";
import { colors } from "@/theme";
import { dayKey, timeLabel } from "@/utils/dates";
import { Button } from "./button";
import { TimeWheel } from "./time-wheel";
import { ui } from "./styles";
export interface DateFieldProps {
  label: string;
  value: Date;
  onChange(value: Date): void;
  mode?: "date" | "time";
  minimumDate?: Date;
  maximumDate?: Date;
  hint?: string;
  compact?: boolean;
  leading?: ReactNode;
  trailing?: ReactNode;
  /** Text shown instead of the plain date (e.g. with the weekday). */
  displayText?: string;
  /** No box of its own: sits inside a bar the caller draws. */
  bare?: boolean;
  /**
   * Controlled open state. With `onOpenChange` the caller owns the picker and draws it
   * with `DatePickerPanel` (e.g. full width under two fields that share a row, where the
   * iOS spinner would not fit in half a row).
   */
  open?: boolean;
  onOpenChange?(open: boolean): void;
}

export interface DatePickerPanelProps {
  value: Date;
  onChange(value: Date): void;
  mode?: "date" | "time";
  minimumDate?: Date;
  maximumDate?: Date;
  onClose(): void;
  /** Time mode: hours offered by the wheel (e.g. opening hours); every hour when absent. */
  hours?: number[];
}

/**
 * The picker at the width of its parent: iOS spinner + "Xong"; Android date dialog. Android
 * times use the same scrolling wheels as the iPhone instead of the clock face.
 */
export function DatePickerPanel({
  value,
  onChange,
  mode = "date",
  minimumDate,
  maximumDate,
  onClose,
  hours,
}: DatePickerPanelProps) {
  if (mode === "time" && Platform.OS === "android")
    return (
      <View style={{ gap: 8, alignSelf: "stretch" }}>
        <TimeWheel value={value} onChange={onChange} hours={hours} />
        <Button title="Xong" variant="secondary" onPress={onClose} />
      </View>
    );
  return (
    <View style={{ gap: 8, alignSelf: "stretch" }}>
      <DateTimePicker
        value={value}
        mode={mode}
        minimumDate={minimumDate}
        maximumDate={maximumDate}
        locale="vi-VN"
        is24Hour
        themeVariant="light"
        accentColor={colors.primary}
        display={Platform.OS === "ios" ? "spinner" : "default"}
        positiveButton={{ label: "Chọn" }}
        negativeButton={{ label: "Hủy" }}
        style={Platform.OS === "ios" ? { alignSelf: "stretch" } : undefined}
        onValueChange={(_event, date) => {
          const next = new Date(value);
          if (mode === "date")
            next.setFullYear(date.getFullYear(), date.getMonth(), date.getDate());
          else next.setHours(date.getHours(), date.getMinutes(), 0, 0);
          onChange(next);
          if (Platform.OS !== "ios") onClose();
        }}
        onDismiss={onClose}
      />
      {Platform.OS === "ios" && <Button title="Xong" variant="secondary" onPress={onClose} />}
    </View>
  );
}
export function DateField({
  label,
  value,
  onChange,
  mode = "date",
  minimumDate,
  maximumDate,
  hint,
  compact = false,
  leading,
  trailing,
  displayText,
  bare = false,
  open: openProp,
  onOpenChange,
}: DateFieldProps) {
  const [openState, setOpenState] = useState(false);
  const controlled = !!onOpenChange;
  const open = controlled ? !!openProp : openState;
  const setOpen = controlled ? onOpenChange : setOpenState;
  const formatted =
    displayText ??
    (mode === "date" ? dayKey(value).split("-").reverse().join("/") : timeLabel(value));
  return (
    <View style={{ gap: 6 }}>
      {!compact && <Text style={ui.label}>{label}</Text>}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        {leading}
        <Button
          title={formatted}
          accessibilityLabel={compact ? `${label}, ${formatted}` : undefined}
          variant="secondary"
          size={compact ? "sm" : "md"}
          icon={compact ? undefined : mode === "date" ? "calendar-outline" : "time-outline"}
          singleLine
          style={[{ flex: 1 }, bare && { borderWidth: 0, borderRadius: 0 }]}
          onPress={() => setOpen(!open)}
        />
        {trailing}
      </View>
      {!!hint && <Text style={ui.muted}>{hint}</Text>}
      {open && !controlled && (
        <DatePickerPanel
          value={value}
          onChange={onChange}
          mode={mode}
          minimumDate={minimumDate}
          maximumDate={maximumDate}
          onClose={() => setOpen(false)}
        />
      )}
    </View>
  );
}
