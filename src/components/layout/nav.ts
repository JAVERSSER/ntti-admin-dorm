import { Award, BookOpen, Building2, DoorOpen, GraduationCap, Users, Receipt, Settings, HandCoins, type LucideIcon } from "lucide-react";

export const NAV: { href: string; label: string; icon: LucideIcon }[] = [
  { href: "/payments", label: "Payments", icon: Receipt },
  { href: "/expenses", label: "Expenses", icon: HandCoins },
  { href: "/residents", label: "Residents", icon: Users },
  { href: "/rooms", label: "Rooms", icon: DoorOpen },
  { href: "/degrees", label: "Degrees", icon: Award },
  { href: "/majors", label: "Majors", icon: BookOpen },
  { href: "/grades", label: "Grades", icon: GraduationCap },
  { href: "/institutions", label: "Schools", icon: Building2 },
  { href: "/settings", label: "Settings", icon: Settings },
];
