import { normalizeSearch } from "../../utils/search";
import type { MenuCategory, MenuItem } from "./types";

export const isDrinkGroup = (id: string) => ["alcohol", "coffee", "water"].includes(id);
// A hidden category (e.g. "Món theo mùa") is not on sale: no filter, no dishes.
export const visibleMenuItems = (items: MenuItem[], sources: MenuCategory[] = []) =>
  items.filter(
    (item) =>
      item.status !== "DISCONTINUED" &&
      sources.find((c) => c.id === item.categoryId)?.visible !== false,
  );

export function menuFilters(items: MenuItem[], sources: MenuCategory[]) {
  const groups = new Set(visibleMenuItems(items, sources).map((item) => {
    const source = sources.find((c) => c.id === item.categoryId);
    return source ? menuDisplayGroup(item.name, source) : `category:${item.categoryId}`;
  }));
  return [
    ...MENU_GROUPS.filter((group) => group.id === "all" || groups.has(group.id)),
    ...sources.filter((c) => groups.has(`category:${c.id}`))
      .map((c) => ({ id: `category:${c.id}`, name: c.name })),
  ];
}

export const MENU_GROUPS = [
  { id: "all", name: "Tất cả" },
  { id: "specialty", name: "Đặc sản" },
  { id: "sharing", name: "Món dùng chung" },
  { id: "shellfish", name: "Cua · Tôm" },
  { id: "fish", name: "Mực · Cá" },
  { id: "hotpot", name: "Lẩu" },
  { id: "rice", name: "Cơm · Mì" },
  { id: "dessert", name: "Tráng miệng" },
  { id: "alcohol", name: "Bia · Rượu" },
  { id: "coffee", name: "Cà phê · Trà" },
  { id: "water", name: "Nước · Ép · Dừa" },
] as const;

export type MenuGroup = (typeof MENU_GROUPS)[number]["id"];
const has = (text: string, pattern: string) =>
  new RegExp(`(?:^|[^a-z0-9])(?:${pattern})(?=$|[^a-z0-9])`).test(text);
const alcohol = "bia|ruou|beer|wine|soju|sake|cocktail|whisky";
const water = "nuoc|sinh to|dua|juice|soda|coca|pepsi|sting|cam vat|chanh";

export function categoryGroup(name: string): MenuGroup | undefined {
  const key = normalizeSearch(name);
  if (has(key, "dac san")) return "specialty";
  if (has(key, "dung chung|mon chung|chia se")) return "sharing";
  if (has(key, alcohol) && has(key, water)) return undefined;
  if (has(key, "ca phe|tra|coffee|tea")) return "coffee";
  if (has(key, water)) return "water";
  if (has(key, alcohol)) return "alcohol";
  if (has(key, "trang mieng|banh|dessert")) return "dessert";
  if (has(key, "com|mi|bun|noodles|rice")) return "rice";
  if (has(key, "lau|hotpot")) return "hotpot";
  if (has(key, "cua|tom|ghe")) return "shellfish";
  if (has(key, "muc|ca|bach tuoc")) return "fish";
  return undefined;
}

export function menuDisplayGroup(itemName: string, category: { id: string; name: string }): string {
  const key = normalizeSearch(category.name);
  if (has(key, alcohol) && has(key, water)) {
    const item = normalizeSearch(itemName);
    if (has(item, water + "|aquafina|lavie|dasani|evian|vinh hao")) return "water";
    if (has(item, alcohol + "|tiger|heineken|saigon|sai gon|333|budweiser|huda|strongbow"))
      return "alcohol";
    return `category:${category.id}`;
  }
  return categoryGroup(category.name) ?? `category:${category.id}`;
}
