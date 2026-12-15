import {
  QuickActionNav,
  type NavItem,
  type QuickChoice,
  type Side,
} from "@/components/layout/quick-action-nav";

const ITEMS: NavItem[] = [
  {
    href: "/reception/overview",
    path: "/reception/overview",
    label: "Trang chủ",
    icon: "home-outline",
    activeIcon: "home",
  },
  {
    href: "/reception/bookings",
    path: "/reception/bookings",
    label: "Đặt bàn",
    icon: "calendar-outline",
    activeIcon: "calendar",
  },
  {
    href: "/reception/tables",
    path: "/reception/tables",
    label: "Bàn",
    icon: "restaurant-outline",
    activeIcon: "restaurant",
  },
  {
    href: "/reception/profile",
    path: "/reception/profile",
    label: "Cá nhân",
    icon: "person-outline",
    activeIcon: "person",
  },
];

/** Left half takes a booking, right half checks a guest in. */
const CHOICES: Record<Side, QuickChoice> = {
  left: { href: "/reception/reservations/form", label: "Tạo đặt bàn", icon: "calendar-outline" },
  right: { href: "/reception/check-in", label: "Đón khách", icon: "scan-outline" },
};

/** Which main page a path belongs to; detail pages keep the page they were opened from lit. */
function activePath(pathname: string) {
  if (pathname.startsWith("/reception/tables")) return "/reception/tables";
  if (pathname.startsWith("/reception/profile")) return "/reception/profile";
  if (pathname.startsWith("/reception/overview") || pathname === "/reception")
    return "/reception/overview";
  if (pathname.startsWith("/reception/notifications")) return "";
  return pathname.startsWith("/reception/bookings") ||
    pathname.startsWith("/reception/reservations")
    ? "/reception/bookings"
    : "";
}

/**
 * Reception's own navigation, shown on every reception page (tabs and the pages opened from
 * them). The round button opens a half circle: left half takes a booking, right half checks a
 * guest in.
 */
export function ReceptionNav({ children }: { children: React.ReactNode }) {
  return (
    <QuickActionNav
      items={ITEMS}
      choices={CHOICES}
      activePath={activePath}
      fabLabel="Tạo đặt bàn hoặc đón khách"
      fabHint="Giữ và kéo sang trái để tạo đặt bàn, sang phải để đón khách"
    >
      {children}
    </QuickActionNav>
  );
}
