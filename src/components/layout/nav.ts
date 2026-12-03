import { LayoutDashboard, ListChecks, Receipt, Settings, HandCoins, CalendarRange, type LucideIcon } from "lucide-react";

export const NAV: { href: string; label: string; icon: LucideIcon }[] = [
  { href: "/overview", label: "Overview", icon: LayoutDashboard },
  { href: "/payments", label: "Payments", icon: Receipt },
  { href: "/expenses", label: "Expenses", icon: HandCoins },
  { href: "/summary", label: "Monthly summary", icon: CalendarRange },
  { href: "/setup", label: "Residents & lists", icon: ListChecks },
  { href: "/settings", label: "Settings", icon: Settings },
];
