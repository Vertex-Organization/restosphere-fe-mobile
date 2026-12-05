import { useState } from "react";
import { View } from "react-native";
import { Screen } from "@/components/layout/screen";
import { EmptyState, FilterChip, Message, Section } from "@/components/ui";
import { FilterButton } from "@/components/ui/filter-chip";
import { useApp } from "@/store/app-store";
import { ITEM_LABELS } from "../labels";
import { canOrder, sessionItems } from "@/features/waiter/selectors";
import {
  ItemRow,
  MissingSession,
  PriorityRequest,
  SessionHeading,
  useServiceSession,
  useWaiterAction,
} from "@/features/waiter/components/service-ui";

export default function ProgressScreen() {
  const { state } = useApp();
  const session = useServiceSession();
  const { act, error } = useWaiterAction();
  const [filter, setFilter] = useState("all");
  const [filtersOpen, setFiltersOpen] = useState(false);
  if (!session) return <MissingSession />;
  const items = sessionItems(state, session.id).filter(
    (i) => filter === "all" || i.status === filter,
  );
  return (
    <Screen contentContainerStyle={{ gap: 8, paddingTop: 10 }}>
      <SessionHeading session={session} />
      <FilterButton
        title={
          filter === "all" ? "Tất cả trạng thái" : ITEM_LABELS[filter as keyof typeof ITEM_LABELS]
        }
        label="Lọc trạng thái món"
        expanded={filtersOpen}
        onPress={() => setFiltersOpen(!filtersOpen)}
      />
      {filtersOpen && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {[
            "all",
            "SUBMITTED",
            "PREPARING",
            "READY",
            "SERVED",
            "REJECTED",
            "CANCELLED",
            "VOIDED",
          ].map((status) => (
            <FilterChip
              key={status}
              title={status === "all" ? "Tất cả" : ITEM_LABELS[status as keyof typeof ITEM_LABELS]}
              selected={filter === status}
              onPress={() => {
                setFilter(status);
                setFiltersOpen(false);
              }}
            />
          ))}
        </View>
      )}
      {!!error && <Message>{error}</Message>}
      {state.orders
        .filter((o) => o.sessionId === session.id)
        .map((order) => {
          const batch = items.filter((i) => i.orderId === order.id);
          return (
            !!batch.length && (
              <Section key={order.id} title={`Lượt gọi món ${order.sequence}`}>
                <View style={{ gap: 6 }}>
                  {batch.map((i) => (
                    <ItemRow
                      key={i.id}
                      item={i}
                      onServe={
                        session.waiterId === state.session?.id && !session.closedAt
                          ? () => act({ type: "serve", sessionId: session.id, itemId: i.id })
                          : undefined
                      }
                    />
                  ))}
                </View>
                {canOrder(state, session) &&
                  batch.some((i) => ["SUBMITTED", "PREPARING"].includes(i.status)) && (
                    <PriorityRequest session={session} order={order} />
                  )}
              </Section>
            )
          );
        })}
      {!items.length && (
        <EmptyState
          title="Không có món ở trạng thái này"
          description="Chọn trạng thái khác hoặc gửi món từ giỏ."
        />
      )}
    </Screen>
  );
}
