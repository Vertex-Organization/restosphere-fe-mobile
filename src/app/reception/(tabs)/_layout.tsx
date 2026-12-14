import { WorkspaceTabs, type WorkspaceTab } from "@/components/layout/workspace-tabs";

const tabs: WorkspaceTab[] = [
  {
    name: "overview",
    title: "Trang chủ",
    icon: "home-outline",
    activeIcon: "home",
    compactHeader: false,
  },
  {
    name: "bookings",
    title: "Đặt bàn",
    icon: "calendar-outline",
    activeIcon: "calendar",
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
    name: "profile",
    title: "Cá nhân",
    icon: "person-outline",
    activeIcon: "person",
  },
];

export default function ReceptionTabsLayout() {
  return (
    <WorkspaceTabs
      tabs={tabs}
      notificationsHref="/reception/notifications"
      profileHref="/reception/profile"
      hideTabBar
      separatedHeader
    />
  );
}
