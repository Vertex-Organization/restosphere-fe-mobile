import { useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { View } from "react-native";
import { Screen } from "@/components/layout/screen";
import { Button, EmptyState, SearchInput, Select } from "@/components/ui";
import { useApp } from "@/store/app-store";
import { TableGridList } from "@/features/tables/components/table-grid";
import { spacing } from "@/theme";
import { normalizeSearch } from "@/utils/search";
import { mergedBefore, needsCleaning, sessionSearchText, visibleSessions } from "../selectors";
import { SessionCard } from "../components/service-ui";

const filterLabels = { all: "Tất cả", mine: "Của tôi" } as const;

export default function WaiterTablesScreen() {
  const { state } = useApp();
  const { filter: requestedFilter } = useLocalSearchParams<{ filter?: string }>();
  const keys = Object.keys(filterLabels) as (keyof typeof filterLabels)[];
  const filter = keys.find((key) => key === requestedFilter) ?? "mine";
  const [query, setQuery] = useState("");
  const all = visibleSessions(state)
    .filter((session) => !session.closedAt || needsCleaning(state, session))
    .map((session) => ({
      session,
      matches: { all: true, mine: session.waiterId === state.session?.id },
    }));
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
    .map(({ session }) => session)
    .filter((session, index, rows) => !mergedBefore(session, rows.slice(0, index)));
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
              <View style={{ width: "46%", maxWidth: 200 }}>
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
