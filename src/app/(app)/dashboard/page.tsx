import { redirect } from "next/navigation";

/** The dashboard is now part of the home page. Kept so old links and bookmarks still work. */
export default function DashboardPage() {
  redirect("/home");
}
