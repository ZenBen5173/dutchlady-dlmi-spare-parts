import { redirect } from "next/navigation";
import { currentProfile } from "@/lib/supabase/server";

export default async function Home() {
  const p = await currentProfile();
  redirect(p?.role === "buyer" ? "/tasks" : p?.role === "admin" ? "/dashboard" : "/parts");
}
