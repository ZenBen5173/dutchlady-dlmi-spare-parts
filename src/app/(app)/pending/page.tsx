import { redirect } from "next/navigation";

/** My logs now lives on the History page; the evening reminder still links here. */
export default function PendingPage() {
  redirect("/history?tab=mine");
}
