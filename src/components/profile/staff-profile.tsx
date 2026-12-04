import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/components/ui/text";
import { AppIcon, type IconName, ui } from "@/components/ui";
import { ROLE_LABELS } from "@/features/auth/roles";
import type { Staff } from "@/features/auth/types";
import { colors, fonts, radius, spacing, typography } from "@/theme";

export function StaffProfile({ staff, areaName }: { staff: Staff; areaName?: string }) {
  const staffCode = `NV-${staff.id.replace(/-/g, "").slice(0, 6).toUpperCase()}`;
  const initials = staff.name
    .trim()
    .split(/\s+/)
    .slice(-2)
    .map((part) => part[0])
    .join("")
    .toLocaleUpperCase("vi");

  return (
    <>
      <View style={styles.identity}>
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={styles.avatar}
        >
          <Text maxFontSizeMultiplier={1.25} style={styles.initials}>
            {initials}
          </Text>
        </View>
        <View style={styles.identityText}>
          <Text accessibilityRole="header" style={styles.name}>
            {staff.name}
          </Text>
          <Text style={styles.role}>{ROLE_LABELS[staff.role]}</Text>
        </View>
      </View>
      <View style={styles.workDetails}>
        <WorkDetail icon="time-outline" label="Ca làm việc" value={staff.shift || "Chưa phân ca"} />
        <WorkDetail
          icon="location-outline"
          label="Khu vực"
          value={areaName || "Chưa phân khu vực"}
        />
      </View>

      <ProfileSection title="Thông tin tài khoản">
        <AccountDetail icon="id-card-outline" label="Mã nhân viên" value={staffCode} />
        <View style={ui.divider} />
        <AccountDetail icon="person-outline" label="Tài khoản đăng nhập" value={staff.username} />
      </ProfileSection>
    </>
  );
}

function WorkDetail({ icon, label, value }: { icon: IconName; label: string; value: string }) {
  return (
    <View style={styles.workDetail}>
      <View style={styles.workLabelRow}>
        <AppIcon name={icon} size={16} />
        <Text style={styles.workLabel}>{label}</Text>
      </View>
      <Text style={ui.label}>{value}</Text>
    </View>
  );
}

function AccountDetail({ icon, label, value }: { icon: IconName; label: string; value: string }) {
  return (
    <View style={styles.detail}>
      <AppIcon name={icon} size={19} color={colors.muted} />
      <View style={styles.detailText}>
        <Text style={ui.caption}>{label}</Text>
        <Text selectable style={ui.text}>
          {value}
        </Text>
      </View>
    </View>
  );
}

export function ProfileSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.sectionTitle}>
        {title}
      </Text>
      <View style={styles.group}>{children}</View>
    </View>
  );
}

export function ProfileAction({
  title,
  icon,
  onPress,
}: {
  title: string;
  icon: IconName;
  onPress(): void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      style={({ pressed }) => [styles.action, pressed && styles.actionPressed]}
    >
      <View style={styles.actionIcon}>
        <AppIcon name={icon} size={18} color={colors.primary} />
      </View>
      <Text style={styles.actionText}>{title}</Text>
      <AppIcon name="chevron-forward" size={16} color={colors.muted} />
    </Pressable>
  );
}

export function DeviceDataNote() {
  return (
    <View style={styles.note}>
      <AppIcon name="information-circle-outline" size={18} color={colors.muted} />
      <Text style={styles.noteText}>
        Dữ liệu được cập nhật từ máy chủ mỗi 15 giây. Các thao tác cần kết nối mạng.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  identity: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingVertical: spacing.xs,
  },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: radius.panel,
    borderCurve: "continuous",
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  initials: { ...typography.heading, color: colors.white },
  identityText: { flex: 1, minWidth: 0, gap: spacing.xs },
  role: { ...typography.label, color: colors.primary },
  name: { ...typography.title, fontSize: 24, lineHeight: 29, color: colors.ink },
  workDetails: {
    backgroundColor: colors.primarySoft,
    borderRadius: radius.panel,
    borderCurve: "continuous",
    flexDirection: "row",
    flexWrap: "wrap",
    columnGap: spacing.md,
    rowGap: spacing.compact,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.compact,
  },
  workDetail: {
    gap: spacing.xs,
    flexBasis: 104,
    flexGrow: 1,
    minWidth: 0,
  },
  workLabelRow: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  workLabel: { ...typography.caption, color: colors.primary, flexShrink: 1 },
  section: { gap: spacing.sm },
  sectionTitle: { ...typography.body, fontFamily: fonts.bold, color: colors.ink },
  group: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.panel,
    borderCurve: "continuous",
    overflow: "hidden",
  },
  detail: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.compact,
    gap: spacing.compact,
  },
  detailText: { flex: 1, minWidth: 0 },
  action: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 48,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    gap: spacing.compact,
  },
  actionPressed: { backgroundColor: colors.primarySoft },
  actionIcon: {
    width: 32,
    height: 32,
    borderRadius: radius.control,
    borderCurve: "continuous",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.primarySoft,
  },
  actionText: { ...ui.text, flex: 1 },
  note: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm },
  noteText: { ...ui.caption, flex: 1 },
});
