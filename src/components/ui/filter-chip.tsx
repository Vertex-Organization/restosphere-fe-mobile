import { Pressable, type StyleProp, type ViewStyle } from "react-native";
import { Text } from "@/components/ui/text";
import { colors, fonts, radius } from "@/theme";
import { AppIcon } from "./app-icon";
import { ui } from "./styles";

export function FilterChip({
  title,
  selected,
  onPress,
}: {
  title: string;
  selected: boolean;
  onPress(): void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 44,
        paddingHorizontal: 14,
        paddingVertical: 10,
        justifyContent: "center",
        borderRadius: radius.control,
        borderWidth: 1,
        borderColor: selected ? colors.primary : colors.border,
        backgroundColor: selected ? colors.primary : pressed ? colors.surface : colors.white,
      })}
    >
      <Text style={[ui.label, { color: selected ? colors.white : colors.muted }]}>{title}</Text>
    </Pressable>
  );
}

export function FilterButton({
  title,
  label,
  expanded,
  onPress,
  style,
}: {
  title: string;
  label: string;
  expanded: boolean;
  onPress(): void;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ expanded }}
      onPress={onPress}
      style={({ pressed }) => [
        {
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          minHeight: 44,
          minWidth: 0,
          gap: 4,
          paddingHorizontal: 8,
          paddingVertical: 4,
          backgroundColor: pressed ? colors.surface : colors.primarySoft,
          borderRadius: radius.control,
          borderWidth: 1,
          borderColor: colors.primaryBorder,
        },
        style,
      ]}
    >
      <Text style={[ui.caption, { flexShrink: 1, color: colors.primary, fontFamily: fonts.medium }]}>
        {title}
      </Text>
      <AppIcon name={expanded ? "chevron-up" : "chevron-down"} size={14} />
    </Pressable>
  );
}
