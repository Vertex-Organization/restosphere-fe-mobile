import {
  QuickActionNav,
  type NavItem,
  type QuickChoice,
  type Side,
} from "@/components/layout/quick-action-nav";

const ITEMS: NavItem[] = [
  {
    href: "/waiter/overview",
    path: "/waiter/overview",
    label: "Tổng quan",
    icon: "grid-outline",
    activeIcon: "grid",
  },
  {
    href: "/waiter/tables",
    path: "/waiter/tables",
    label: "Bàn",
    icon: "restaurant-outline",
    activeIcon: "restaurant",
  },
  {
    href: "/waiter/ready",
    path: "/waiter/ready",
    label: "Sẵn sàng",
    icon: "checkmark-circle-outline",
    activeIcon: "checkmark-circle",
  },
  {
    href: "/waiter/profile",
    path: "/waiter/profile",
    label: "Cá nhân",
    icon: "person-outline",
    activeIcon: "person",
  },
];

/** Left half opens a walk-in table, right half shows the dishes waiting to be served. */
const CHOICES: Record<Side, QuickChoice> = {
  left: { href: "/waiter/open-table", label: "Mở bàn", icon: "person-add-outline" },
  right: { href: "/waiter/ready", label: "Món cần lên", icon: "fast-food-outline" },
};

function activePath(pathname: string) {
  if (pathname.startsWith("/waiter/tables")) return "/waiter/tables";
  if (pathname.startsWith("/waiter/ready")) return "/waiter/ready";
  if (pathname.startsWith("/waiter/profile")) return "/waiter/profile";
  if (pathname.startsWith("/waiter/overview") || pathname === "/waiter") return "/waiter/overview";
  return "";
}

/**
 * Waiter's navigation on the tab pages, the same as reception's: the round button opens a half
 * circle, left half opens a table, right half shows the dishes the kitchen has finished.
 */
export function WaiterNav({ children }: { children: React.ReactNode }) {
  return (
    <QuickActionNav
      items={ITEMS}
      choices={CHOICES}
      activePath={activePath}
      fabLabel="Mở bàn hoặc xem món cần lên"
      fabHint="Giữ và kéo sang trái để mở bàn, sang phải để xem món cần lên"
    >
      {children}
    </QuickActionNav>
  );
}
