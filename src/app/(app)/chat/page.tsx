import { redirect } from "next/navigation";

// Quick log is now the floating bot in the bottom-right corner of every page.
export default function ChatPage() {
  redirect("/dashboard");
}
