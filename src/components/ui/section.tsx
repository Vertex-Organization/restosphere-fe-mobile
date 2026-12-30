import { useState, type ReactNode } from "react";
import { Pressable, View } from "react-native";
import { Text } from "@/components/ui/text";
import { colors, fonts } from "@/theme";
import { AppIcon } from "./app-icon";
import { ui } from "./styles";

export function Section({
  title,
  children,
  collapsible = false,
}: {
  title: string;
  children: ReactNode;
  collapsible?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <View style={collapsible ? { gap: 8 } : { gap: 16, paddingTop: 8 }}>
      {collapsible ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          onPress={() => setOpen(!open)}
          style={({ pressed }) => ({
            minHeight: 44,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
            borderBottomWidth: 1,
            borderBottomColor: colors.border,
            opacity: pressed ? 0.65 : 1,
          })}
        >
          <Text style={[ui.label, { flex: 1 }]}>{title}</Text>
          <AppIcon name={open ? "chevron-up" : "chevron-down"} size={16} />
        </Pressable>
      ) : (
        <Text accessibilityRole="header" style={ui.heading}>
          {title}
        </Text>
      )}
      {(!collapsible || open) && children}
    </View>
  );
}
export function SectionHeader({
  title,
  count,
  action,
  onPress,
  toggle,
  trailing,
}: {
  title: string;
  count?: number;
  action?: string;
  onPress?(): void;
  toggle?: { expanded: boolean; onPress(): void };
  trailing?: ReactNode;
}) {
  const Heading = toggle ? Pressable : View;
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 8,
      }}
    >
      <Heading
        accessibilityRole={toggle ? "button" : undefined}
        accessibilityState={toggle ? { expanded: toggle.expanded } : undefined}
        onPress={toggle?.onPress}
        style={{
          flex: 1,
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          minHeight: toggle ? 44 : undefined,
        }}
      >
        <Text
          accessibilityRole={toggle ? undefined : "header"}
          style={[ui.heading, { flexShrink: 1 }]}
        >
          {title}
        </Text>
        {count !== undefined && (
          <Text style={[ui.caption, { color: colors.primary, fontFamily: fonts.medium }]}>
            {count}
          </Text>
        )}
        {toggle && <AppIcon name={toggle.expanded ? "chevron-up" : "chevron-down"} size={16} />}
      </Heading>
      {trailing ??
        (action && onPress && (
          <Pressable
            accessibilityRole="button"
            onPress={onPress}
            style={({ pressed }) => ({
              minHeight: 44,
              paddingLeft: 8,
              justifyContent: "center",
              opacity: pressed ? 0.6 : 1,
            })}
          >
            <Text style={[ui.label, { color: colors.primary }]}>{action} →</Text>
          </Pressable>
        ))}
    </View>
  );
}
