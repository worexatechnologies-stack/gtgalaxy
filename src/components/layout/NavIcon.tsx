import {
  Armchair,
  BarChart3,
  Bell,
  Coffee,
  Coins,
  DoorOpen,
  Footprints,
  Grid2x2,
  Landmark,
  LayoutDashboard,
  Scale,
  Settings,
  ShieldCheck,
  Spade,
  Trophy,
  UserCog,
  UserCheck,
  Users,
} from "lucide-react";
import type { NavItem } from "@/types";

const iconMap: Record<
  NavItem["iconName"],
  React.ComponentType<{ className?: string }>
> = {
  LayoutDashboard,
  Users,
  ShieldCheck,
  DoorOpen,
  Armchair,
  Grid2x2,
  Coins,
  Spade,
  Footprints,
  Landmark,
  Scale,
  BarChart3,
  Bell,
  UserCog,
  UserCheck,
  Settings,
  Coffee,
  Trophy,
};

export function NavIcon({
  name,
  className,
}: {
  name: NavItem["iconName"];
  className?: string;
}) {
  const Icon = iconMap[name];
  return <Icon className={className} />;
}
