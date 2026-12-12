import { router, useNavigation, type Href } from "expo-router";

/**
 * Opens a reception detail screen without stacking a copy of it. When that screen
 * (same route and id) is already further down the stack, go back to it instead of
 * pushing it again, so detail ↔ table hops never pile up screens to back out of.
 */
export function useOpenInStack() {
  const navigation = useNavigation();
  return (route: "reservations/[id]" | "tables/[id]", id: string) => {
    const href = `/reception/${route.replace("[id]", id)}` as Href;
    const routes = navigation.getState()?.routes ?? [];
    const open = routes.some(
      (r) => r.name === route && (r.params as { id?: string } | undefined)?.id === id,
    );
    if (open) router.dismissTo(href);
    else router.push(href);
  };
}
