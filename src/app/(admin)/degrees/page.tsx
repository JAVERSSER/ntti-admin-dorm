import { redirect } from "next/navigation";

// Moved into the Setup page.
export default function Page() {
  redirect("/setup?tab=degrees");
}
