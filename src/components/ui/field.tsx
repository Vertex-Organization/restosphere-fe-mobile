import { useState, type ReactNode } from "react";
import { TextInput, View, type TextInputProps, type TextStyle } from "react-native";
import { colors, fonts, radius } from "@/theme";
import { AppIcon, type IconName } from "./app-icon";
import { ui } from "./styles";
import { Text } from "./text";

// The wrapper's teal border already marks focus; the browser's own dark ring is dropped.
// outlineStyle "none" is web-only, so it is not in React Native's style types.
const NO_FOCUS_RING = { outlineStyle: "none" } as unknown as TextStyle;

export function Field({
  label,
  hideLabel = false,
  error,
  icon,
  trailing,
  ...props
}: TextInputProps & {
  label: string;
  hideLabel?: boolean;
  error?: string;
  icon?: IconName;
  trailing?: ReactNode;
}) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      {!hideLabel && <Text style={ui.label}>{label}</Text>}
      <View
        style={{
          flexDirection: "row",
          alignItems: props.multiline ? "flex-start" : "center",
          borderRadius: radius.control,
          borderWidth: 1,
          borderColor: error ? colors.danger : focused ? colors.primary : colors.border,
          backgroundColor: colors.white,
          paddingLeft: icon ? 12 : 0,
        }}
      >
        {icon && <AppIcon name={icon} size={20} color={colors.subtle} />}
        <TextInput
          accessibilityLabel={label}
          placeholderTextColor={colors.subtle}
          {...props}
          onFocus={(e) => {
            setFocused(true);
            props.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            props.onBlur?.(e);
          }}
          style={[
            {
              minHeight: 48,
              flex: 1,
              minWidth: 0,
              backgroundColor: colors.white,
              color: colors.ink,
              fontSize: 16,
              fontFamily: fonts.regular,
              padding: 12,
              borderRadius: radius.control,
              textAlignVertical: props.multiline ? "top" : "center",
            },
            NO_FOCUS_RING,
            props.style,
          ]}
        />
        {trailing}
      </View>
      {error && (
        <Text accessibilityLiveRegion="polite" style={{ color: colors.danger }}>
          {error}
        </Text>
      )}
    </View>
  );
}
export function SearchInput({
  value,
  onChangeText,
  placeholder = "Tên khách, số điện thoại, mã đặt bàn…",
  compact = false,
}: {
  value: string;
  onChangeText(value: string): void;
  placeholder?: string;
  compact?: boolean;
}) {
  return (
    <Field
      label="Tìm kiếm"
      hideLabel={compact}
      icon="search-outline"
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      autoCapitalize="none"
      autoCorrect={false}
      returnKeyType="search"
      style={compact ? { minHeight: 42, paddingVertical: 6, paddingLeft: 8 } : undefined}
    />
  );
}
