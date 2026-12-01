import { LayoutDashboard, ListChecks, Users, Receipt, Settings, HandCoins, type LucideIcon } from "lucide-react";

export const NAV: { href: string; label: string; icon: LucideIcon }[] = [
  { href: "/overview", label: "Overview", icon: LayoutDashboard },
  { href: "/payments", label: "Payments", icon: Receipt },
  { href: "/expenses", label: "Expenses", icon: HandCoins },
  { href: "/residents", label: "Residents", icon: Users },
  { href: "/setup", label: "Setup", icon: ListChecks },
  { href: "/settings", label: "Settings", icon: Settings },
];
