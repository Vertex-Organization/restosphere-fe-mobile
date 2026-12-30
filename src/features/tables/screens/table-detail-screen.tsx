import { useLocalSearchParams } from "expo-router";
import { View } from "react-native";
import { Text } from "@/components/ui/text";
import { Screen } from "@/components/layout/screen";
import { EmptyState, Section, ui } from "@/components/ui";
import { ReservationListItem } from "@/features/reservations/components/reservation-list-item";
import { StatusBadge } from "@/features/reservations/components/status-badge";
import { endsAt, heldRange, holdsTable, reservationTableIds } from "@/features/reservations/rules";
import { useApp } from "@/store/app-store";
import { dateTimeLabel } from "@/utils/dates";
export default function TableDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, now } = useApp();
  const table = state.tables.find((t) => t.id === id);
  if (!table)
    return (
      <Screen>
        <EmptyState title="Không tìm thấy bàn" />
      </Screen>
    );
  const related = state.reservations
    .filter((r) => reservationTableIds(r).includes(id))
    .sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime());
  const current = related.find((r) => r.status === "SEATED");
  const holds = related
    .filter((r) => holdsTable(r) && (r.status === "SEATED" || endsAt(heldRange(r)) > now))
    .sort(
      (a, b) =>
        Number(b.status === "SEATED") - Number(a.status === "SEATED") ||
        new Date(heldRange(a).startsAt).getTime() - new Date(heldRange(b).startsAt).getTime(),
    );
  const heldIds = new Set(holds.map((r) => r.id));
  const otherRelated = related.filter((r) => !heldIds.has(r.id));
  const areaName = state.areas.find((a) => a.id === table.areaId)?.name;
  return (
    <Screen contentContainerStyle={{ gap: 10, paddingTop: 10 }}>
      <View style={[ui.panel, { gap: 6 }]}>
        <View style={ui.row}>
          <Text accessibilityRole="header" style={ui.heading}>
            Bàn {table.code}
          </Text>
          <StatusBadge status={table.status} />
        </View>
        <Text style={ui.caption} numberOfLines={2}>
          {[areaName, `${table.capacity} chỗ`].filter(Boolean).join(" · ")}
        </Text>
        {current && (
          <Text style={ui.label}>
            {current.customer.name} · {current.actualGuests ?? current.guests} khách
          </Text>
        )}
      </View>
      <Section title="Khung giờ giữ bàn">
        {!!holds.length && state.settings.bufferMinutes > 0 && (
          <Text style={ui.caption}>
            Chừa {state.settings.bufferMinutes} phút dọn bàn giữa hai lượt.
          </Text>
        )}
        {holds.length ? (
          holds.map((r) => (
            <ReservationListItem
              key={r.id}
              reservation={r}
              trailing={
                <Text style={ui.caption}>
                  {r.status === "SEATED" ? "Sử dụng bàn" : "Giữ chỗ"} ·{" "}
                  {dateTimeLabel(heldRange(r).startsAt)} – {dateTimeLabel(endsAt(heldRange(r)))}
                </Text>
              }
            />
          ))
        ) : (
          <Text style={ui.muted}>Chưa có khung giờ giữ bàn.</Text>
        )}
      </Section>
      {!!otherRelated.length && (
        <Section title={`Lịch khác (${otherRelated.length})`} collapsible>
          {otherRelated.map((r) => (
            <ReservationListItem key={r.id} reservation={r} />
          ))}
        </Section>
      )}
    </Screen>
  );
}
