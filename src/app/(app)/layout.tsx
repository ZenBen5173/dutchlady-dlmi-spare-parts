import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { currentProfile } from "@/lib/supabase/server";
import { AppProvider } from "@/components/AppProvider";
import { Shell } from "@/components/Shell";
import { DEMO_COOKIE } from "@/lib/demo/flag";
import { SIDEBAR_COOKIE } from "@/lib/sidebar";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const profile = await currentProfile();
  if (!profile || !profile.active) redirect("/login?inactive=1");
  const jar = await cookies();
  const collapsed = jar.get(SIDEBAR_COOKIE)?.value === "1";
  const demo = jar.get(DEMO_COOKIE)?.value === "1";
  return (
    <AppProvider profile={profile}>
      <Shell initialCollapsed={collapsed} demo={demo}>{children}</Shell>
    </AppProvider>
  );
}
