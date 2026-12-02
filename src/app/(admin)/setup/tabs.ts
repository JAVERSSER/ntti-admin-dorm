export const SETUP_TABS = [
  { key: "residents", label: "Residents" },
  { key: "rooms", label: "Rooms" },
  { key: "schools", label: "Schools" },
  { key: "degrees", label: "Degrees" },
  { key: "majors", label: "Majors" },
  { key: "grades", label: "Grades" },
] as const;

export type SetupTab = (typeof SETUP_TABS)[number]["key"];

export function toSetupTab(v: unknown): SetupTab {
  return SETUP_TABS.find((t) => t.key === v)?.key ?? "residents";
}
