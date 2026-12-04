import { useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { View } from "react-native";
import { Screen } from "@/components/layout/screen";
import { Button, EmptyState, SearchInput, Select } from "@/components/ui";
import { useApp } from "@/store/app-store";
import { TableGridList } from "@/features/tables/components/table-grid";
import { spacing } from "@/theme";
import { normalizeSearch } from "@/utils/search";
import {
  needsCleaning,
  pendingChange,
  serviceLabel,
  sessionItems,
  sessionSearchText,
  visibleSessions,
} from "../selectors";
import { SessionCard } from "../components/service-ui";

const filterLabels = {
  all: "Tất cả",
  mine: "Của tôi",
  pending: "Chờ nhận",
  ready: "Có món sẵn",
  serving: "Đang phục vụ",
  payment: "Chờ thanh toán",
  paid: "Đã thanh toán",
  cleaning: "Cần dọn",
  approval: "Chờ duyệt",
} as const;

export default function WaiterTablesScreen() {
  const { state } = useApp();
  const { filter: requestedFilter } = useLocalSearchParams<{ filter?: string }>();
  const keys = Object.keys(filterLabels) as (keyof typeof filterLabels)[];
  const filter = keys.find((key) => key === requestedFilter) ?? "mine";
  const [query, setQuery] = useState("");
  const all = visibleSessions(state)
    .filter((session) => !session.closedAt || needsCleaning(state, session))
    .map((session) => {
      const status = serviceLabel(state, session);
      return {
        session,
        matches: {
          all: true,
          mine: session.waiterId === state.session?.id,
          pending: status === "Chờ tiếp nhận",
          ready:
            !session.closedAt &&
            sessionItems(state, session.id).some((item) => item.status === "READY"),
          serving: status === "Đang phục vụ",
          payment: status === "Chờ thanh toán",
          paid: status === "Đã thanh toán",
          cleaning: status === "Cần dọn bàn",
          approval: !!pendingChange(state, session),
        },
      };
    });
  const options = keys.map((value) => ({
    value,
    label: `${filterLabels[value]} · ${all.filter(({ matches }) => matches[value]).length}`,
  }));
  const search = normalizeSearch(query);
  const data = all
    .filter(
      ({ session, matches }) =>
        matches[filter] && normalizeSearch(sessionSearchText(state, session)).includes(search),
    )
    .map(({ session }) => session);
  return (
    <Screen tabbed scroll={false}>
      <TableGridList
        data={data}
        contentContainerStyle={{ paddingTop: 6 }}
        keyExtractor={(session) => session.id}
        ListHeaderComponent={
          <View style={{ gap: spacing.sm }}>
            <Button title="Mở bàn" onPress={() => router.push("/waiter/open-table")} />
            <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <SearchInput
                  compact
                  value={query}
                  onChangeText={setQuery}
                  placeholder="Tìm bàn, tên khách…"
                />
              </View>
              <View style={{ maxWidth: "50%" }}>
                <Select
                  compact
                  label="Lọc bàn"
                  value={filter}
                  options={options}
                  onChange={(next) => router.setParams({ filter: next })}
                />
              </View>
            </View>
          </View>
        }
        renderCard={(session) => <SessionCard session={session} />}
        ListEmptyComponent={
          <EmptyState
            title="Không có bàn phù hợp"
            description="Thay đổi bộ lọc hoặc từ khóa tìm kiếm."
          />
        }
      />
    </Screen>
  );
}
