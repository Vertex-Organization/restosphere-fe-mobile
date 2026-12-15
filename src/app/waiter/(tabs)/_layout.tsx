import { WorkspaceTabs, type WorkspaceTab } from "@/components/layout/workspace-tabs";
import { WaiterNav } from "@/features/waiter/components/waiter-nav";

const tabs: WorkspaceTab[] = [
  {
    name: "overview",
    title: "Tổng quan",
    icon: "grid-outline",
    activeIcon: "grid",
    compactHeader: true,
  },
  {
    name: "tables",
    title: "Bàn",
    icon: "restaurant-outline",
    activeIcon: "restaurant",
    compactHeader: true,
  },
  {
    name: "ready",
    title: "Món sẵn sàng",
    tabLabel: "Sẵn sàng",
    icon: "checkmark-circle-outline",
    activeIcon: "checkmark-circle",
  },
  { name: "profile", title: "Cá nhân", icon: "person-outline", activeIcon: "person" },
];
export default function WaiterTabsLayout() {
  // Waiter draws its own bar with the round quick-action button, like reception.
  return (
    <WaiterNav>
      <WorkspaceTabs
        tabs={tabs}
        notificationsHref="/waiter/notifications"
        profileHref="/waiter/profile"
        hideTabBar
      />
    </WaiterNav>
  );
}
