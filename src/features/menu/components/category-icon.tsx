import FontAwesome6 from "@expo/vector-icons/FontAwesome6";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { type ComponentProps } from "react";
import type { MenuGroup } from "../category-icon";
import Svg, { Path } from "react-native-svg";

const icons: Record<Exclude<MenuGroup, "shellfish" | "coffee" | "dessert">, ComponentProps<typeof MaterialCommunityIcons>["name"]> = {
  all: "view-grid-outline",
  fish: "fish",
  hotpot: "pot-steam-outline",
  rice: "noodles",
  specialty: "star",
  sharing: "account-group",
  alcohol: "beer",
  water: "cup-water",
};

export function CategoryIcon({ group, color, size = 22 }: { group: string; color: string; size?: number }) {
  if (group === "dessert")
    return (
      <Svg width={size} height={size} viewBox="0 0 28 28" accessible={false}>
        <Path d="M3 14 20 4Q26 7 25 14L3 14V24H25V14M3 19H25M20 4 25 14" fill="none" stroke={color} strokeWidth={1.8} strokeLinejoin="round" />
      </Svg>
    );
  if (group === "shellfish" || group === "coffee")
    return <FontAwesome6 name={group === "shellfish" ? "shrimp" : "mug-hot"} size={size} color={color} />;
  return (
    <MaterialCommunityIcons
      name={icons[group as keyof typeof icons] ?? "silverware-fork-knife"}
      size={size}
      color={color}
    />
  );
}
