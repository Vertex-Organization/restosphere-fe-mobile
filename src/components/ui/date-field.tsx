import { DateTimePicker } from "@expo/ui/community/datetime-picker";
import { useState, type ReactNode } from "react";
import { Platform, View } from "react-native";
import { Text } from "@/components/ui/text";
import { colors } from "@/theme";
import { dayKey, timeLabel } from "@/utils/dates";
import { Button } from "./button";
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
}: DateFieldProps) {
  const [open, setOpen] = useState(false);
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
          style={[{ flex: 1 }, bare && { borderWidth: 0, borderRadius: 0 }]}
          onPress={() => setOpen(!open)}
        />
        {trailing}
      </View>
      {!!hint && <Text style={ui.muted}>{hint}</Text>}
      {open && (
        <View>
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
            onValueChange={(_event, date) => {
              const next = new Date(value);
              if (mode === "date")
                next.setFullYear(date.getFullYear(), date.getMonth(), date.getDate());
              else next.setHours(date.getHours(), date.getMinutes(), 0, 0);
              onChange(next);
              if (Platform.OS !== "ios") setOpen(false);
            }}
            onDismiss={() => setOpen(false)}
          />
          {Platform.OS === "ios" && (
            <Button title="Xong" variant="secondary" onPress={() => setOpen(false)} />
          )}
        </View>
      )}
    </View>
  );
}
