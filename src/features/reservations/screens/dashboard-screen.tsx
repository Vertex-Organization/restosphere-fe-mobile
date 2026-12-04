import { router } from "expo-router";
import { useState } from "react";
import { FlatList, Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/components/ui/text";
import { Screen } from "@/components/layout/screen";
import {
  AppIcon,
  Button,
  ConfirmDialog,
  EmptyState,
  Message,
  SectionHeader,
  ui,
  type IconName,
} from "@/components/ui";
import { useApp } from "@/store/app-store";
import { colors, fonts, radius } from "@/theme";
import { dayKey } from "@/utils/dates";
import { ReservationListItem } from "../components/reservation-list-item";
import {
  canCheckIn,
  reservationTableIds,
  selectReservations,
  suggestTables,
  tableCodes,
} from "../rules";
import type { Reservation } from "../types";

export default function DashboardScreen() {
  const { state, now, run } = useApp();
  const [confirm, setConfirm] = useState<Reservation | null>(null);
  const [error, setError] = useState("");
  const today = selectReservations(state, dayKey(now));
  const confirmed = today.filter((r) => r.status === "CONFIRMED");
  const pending = today.filter((r) => r.status === "PENDING");
  const queue = [
    ...pending,
    ...confirmed.filter(
      (r) =>
        new Date(r.startsAt) >= now &&
        new Date(r.startsAt).getTime() <= now.getTime() + 120 * 60_000,
    ),
    ...confirmed.filter((r) => new Date(r.startsAt) < now),
  ];
  const candidate =
    confirm &&
    (reservationTableIds(confirm).length
      ? tableCodes(state.tables, reservationTableIds(confirm))
      : suggestTables(state, confirm, confirm.id, now)
          .map((t) => t.code)
          .join(" + "));
  const quickActions: { title: string; caption: string; icon: IconName; onPress(): void }[] = [
    {
      title: "Tạo đặt bàn",
      caption: "Đặt bàn",
      icon: "add-outline",
      onPress: () => router.push("/reception/reservations/form"),
    },
    {
      title: "Đón khách",
      caption: "Đón khách",
      icon: "scan-outline",
      onPress: () => router.push("/reception/check-in"),
    },
    {
      title: "Xem bàn trống",
      caption: "Bàn trống",
      icon: "restaurant-outline",
      onPress: () => router.push("/reception/tables?status=AVAILABLE"),
    },
  ];
  return (
    <Screen tabbed scroll={false}>
      <FlatList
        data={queue}
        contentContainerStyle={[ui.content, { paddingTop: 6, gap: 8 }]}
        contentInsetAdjustmentBehavior="automatic"
        keyExtractor={(r) => r.id}
        ListHeaderComponent={
          <View style={{ gap: 6 }}>
            <View style={styles.actionGrid}>
              {quickActions.map((action, index) => (
                <Pressable
                  key={action.title}
                  accessibilityRole="button"
                  accessibilityLabel={action.title}
                  onPress={action.onPress}
                  style={({ pressed }) => [
                    styles.action,
                    {
                      borderRightWidth: index === quickActions.length - 1 ? 0 : 1,
                      backgroundColor:
                        index === 0
                          ? pressed
                            ? colors.primaryPressed
                            : colors.primary
                          : pressed
                            ? colors.surface
                            : colors.white,
                    },
                  ]}
                >
                  <AppIcon
                    name={action.icon}
                    size={18}
                    color={index === 0 ? colors.white : colors.primary}
                  />
                  <Text
                    style={[
                      ui.caption,
                      {
                        color: index === 0 ? colors.white : colors.ink,
                        fontSize: 12,
                        lineHeight: 16,
                        fontFamily: fonts.medium,
                        textAlign: "center",
                      },
                    ]}
                  >
                    {action.caption}
                  </Text>
                </Pressable>
              ))}
            </View>
            <SectionHeader
              title="Việc cần làm"
              count={queue.length}
              action="Xem tất cả"
              onPress={() => router.push("/reception/bookings")}
            />
            {!!error && <Message>{error}</Message>}
          </View>
        }
        renderItem={({ item: r }) => {
          const canReceive = canCheckIn(r, now, state.settings.earlyCheckInMinutes).ok;
          return (
            <ReservationListItem
              reservation={r}
              compact
              trailing={
                r.status === "PENDING" ? (
                  r.deposit && !r.deposit.paidAt ? (
                    <Button
                      title="Xem cọc"
                      variant="secondary"
                      size="sm"
                      onPress={() => router.push(`/reception/reservations/${r.id}`)}
                    />
                  ) : (
                    <Button
                      title="Xác nhận"
                      accessibilityLabel="Xác nhận đặt bàn"
                      size="sm"
                      onPress={() => {
                        setError("");
                        setConfirm(r);
                      }}
                    />
                  )
                ) : (
                  <Button
                    title={canReceive ? "Đón khách" : "Xem lịch"}
                    variant={canReceive ? "primary" : "secondary"}
                    size="sm"
                    onPress={() =>
                      router.push(
                        canReceive
                          ? `/reception/check-in?id=${r.id}`
                          : `/reception/reservations/${r.id}`,
                      )
                    }
                  />
                )
              }
            />
          );
        }}
        ListEmptyComponent={
          <EmptyState
            title="Hiện chưa có việc cần xử lý"
            description="Lịch sắp đến và lịch chờ xác nhận sẽ xuất hiện ở đây."
          />
        }
      />
      {confirm && (
        <ConfirmDialog
          title="Xác nhận đặt bàn"
          message={`Xác nhận ${confirm.code} và giữ bàn ${candidate || "phù hợp"} cho khách?`}
          onCancel={() => setConfirm(null)}
          onConfirm={async () => {
            try {
              await run({ type: "confirm", id: confirm.id });
              setConfirm(null);
            } catch (e) {
              setError((e as Error).message);
              setConfirm(null);
            }
          }}
        />
      )}
    </Screen>
  );
}
const styles = StyleSheet.create({
  actionGrid: { flexDirection: "row", borderRadius: radius.control, overflow: "hidden" },
  action: {
    flex: 1,
    minWidth: 0,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 3,
    paddingVertical: 4,
    gap: 1,
    borderRightColor: colors.border,
    minHeight: 48,
  },
});
