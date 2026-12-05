import { View } from "react-native";
import { colors, fonts, radius } from "@/theme";
import { dayKey, timeLabel } from "@/utils/dates";
import type { DateFieldProps } from "./date-field";
import { ui } from "./styles";
import { Text } from "./text";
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
}: DateFieldProps) {
  const dateOnly = mode === "date";
  return (
    <View style={{ gap: 6 }}>
      {!compact && <Text style={ui.label}>{label}</Text>}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        {leading}
        <input
          aria-label={label}
          type={mode}
          value={dateOnly ? dayKey(value) : timeLabel(value)}
          min={dateOnly && minimumDate ? dayKey(minimumDate) : undefined}
          max={dateOnly && maximumDate ? dayKey(maximumDate) : undefined}
          style={{
            minHeight: compact ? 44 : 48,
            padding: compact ? 4 : 12,
            boxSizing: "border-box",
            borderRadius: radius.control,
            border: `1px solid ${colors.border}`,
            fontSize: compact ? 13 : 16,
            color: colors.ink,
            background: colors.white,
            flex: 1,
            minWidth: 0,
            fontFamily: fonts.regular,
            colorScheme: "light",
          }}
          onChange={(event) => {
            if (!event.target.value) return;
            const next = new Date(value);
            if (dateOnly) {
              const [y, m, d] = event.target.value.split("-").map(Number);
              next.setFullYear(y, m - 1, d);
            } else {
              const [h, m] = event.target.value.split(":").map(Number);
              next.setHours(h, m, 0, 0);
            }
            if (Number.isFinite(next.getTime())) onChange(next);
          }}
        />
        {trailing}
      </View>
      {!!hint && <Text style={ui.muted}>{hint}</Text>}
    </View>
  );
}
