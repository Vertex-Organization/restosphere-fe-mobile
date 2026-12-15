import { useRef, type CSSProperties } from "react";
import { View } from "react-native";
import { colors, fonts, radius } from "@/theme";
import { dayKey, timeLabel } from "@/utils/dates";
import type { DateFieldProps, DatePickerPanelProps } from "./date-field";
import { ui } from "./styles";
import { Text } from "./text";

/** The day shown as "14/12/2026", whatever the browser's own date format is. */
const dayMonthYear = (value: Date) => dayKey(value).split("-").reverse().join("/");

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
  const dateOnly = mode === "date";
  const picker = useRef<HTMLInputElement>(null);
  const openPicker = () => {
    const input = picker.current;
    if (!input) return;
    try {
      input.showPicker();
    } catch {
      input.focus();
    }
  };
  const fieldStyle: CSSProperties = {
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
    ...(bare && {
      border: 0,
      borderRadius: 0,
      background: "transparent",
      textAlign: "center",
      fontFamily: fonts.bold,
      fontSize: 14,
      padding: 0,
    }),
  };
  return (
    <View style={{ gap: 6 }}>
      {!compact && <Text style={ui.label}>{label}</Text>}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        {leading}
        {dateOnly ? (
          <div style={{ position: "relative", flex: 1, minWidth: 0, display: "flex" }}>
            {/* The native date input shows the browser's own format (often mm/dd/yyyy), so it
                stays hidden underneath and only opens its calendar; the field reads dd/mm/yyyy. */}
            <input
              aria-label={label}
              type="text"
              readOnly
              inputMode="none"
              value={displayText ?? dayMonthYear(value)}
              style={{ ...fieldStyle, cursor: "pointer" }}
              onClick={openPicker}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " " || event.key === "ArrowDown") {
                  event.preventDefault();
                  openPicker();
                }
              }}
            />
            <input
              ref={picker}
              type="date"
              tabIndex={-1}
              aria-hidden
              value={dayKey(value)}
              min={minimumDate ? dayKey(minimumDate) : undefined}
              max={maximumDate ? dayKey(maximumDate) : undefined}
              style={{
                position: "absolute",
                inset: 0,
                width: "100%",
                height: "100%",
                padding: 0,
                border: 0,
                opacity: 0,
                pointerEvents: "none",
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
          </div>
        ) : (
          <input
            aria-label={label}
            type="time"
            value={timeLabel(value)}
            style={fieldStyle}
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
        )}
        {trailing}
      </View>
      {!!hint && <Text style={ui.muted}>{hint}</Text>}
    </View>
  );
}

/** The browser opens its own picker from the field, so there is no panel to draw. */
export function DatePickerPanel(_props: DatePickerPanelProps) {
  return null;
}
