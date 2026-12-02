import { LayoutDashboard, ListChecks, Receipt, Settings, HandCoins, type LucideIcon } from "lucide-react";

export const NAV: { href: string; label: string; icon: LucideIcon }[] = [
  { href: "/overview", label: "Overview", icon: LayoutDashboard },
  { href: "/payments", label: "Payments", icon: Receipt },
  { href: "/expenses", label: "Expenses", icon: HandCoins },
  { href: "/setup", label: "Setup", icon: ListChecks },
  { href: "/settings", label: "Settings", icon: Settings },
];
