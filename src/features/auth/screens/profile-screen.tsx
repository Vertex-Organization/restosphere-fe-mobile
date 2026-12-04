import { router } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { Screen } from "@/components/layout/screen";
import {
  DeviceDataNote,
  ProfileAction,
  ProfileSection,
  StaffProfile,
} from "@/components/profile/staff-profile";
import { Button, ConfirmDialog, ui } from "@/components/ui";
import { useApp } from "@/store/app-store";
import { spacing } from "@/theme";

export default function ProfileScreen() {
  const { state, signOut } = useApp();
  const [confirm, setConfirm] = useState(false);
  const staff = state.session;
  if (!staff) return null;

  const isWaiter = staff.role === "WAITER";
  const areaName = state.areas.find((area) => area.id === staff.areaId)?.name;
  const unread = state.notifications.filter((notification) => !notification.read).length;

  return (
    <Screen tabbed contentContainerStyle={styles.content}>
      <StaffProfile staff={staff} areaName={areaName} />
      <ProfileSection title="Lối tắt">
        <ProfileAction
          title={!isWaiter && unread ? `Thông báo · ${unread} chưa đọc` : "Xem thông báo"}
          icon="notifications-outline"
          onPress={() =>
            router.push(isWaiter ? "/waiter/notifications" : "/reception/notifications")
          }
        />
        {isWaiter && (
          <>
            <View style={ui.divider} />
            <ProfileAction
              title="Xem lịch sử phục vụ"
              icon="time-outline"
              onPress={() => router.push("/waiter/history")}
            />
          </>
        )}
      </ProfileSection>
      <Button
        title="Đăng xuất"
        icon="log-out-outline"
        variant="danger"
        onPress={() => setConfirm(true)}
      />
      <DeviceDataNote />
      {confirm && (
        <ConfirmDialog
          title="Đăng xuất"
          message={
            isWaiter
              ? "Kết thúc phiên trên thiết bị này? Giỏ món và dữ liệu phục vụ vẫn được lưu."
              : "Kết thúc phiên trên thiết bị này? Dữ liệu làm việc vẫn được lưu trên máy chủ."
          }
          onCancel={() => setConfirm(false)}
          onConfirm={() => {
            void signOut();
          }}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { maxWidth: 560, paddingTop: spacing.compact, gap: spacing.md },
});
