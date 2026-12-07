import { redirect } from "next/navigation";
import { currentProfile } from "@/lib/supabase/server";
import { AppProvider } from "@/components/AppProvider";
import { Shell } from "@/components/Shell";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const profile = await currentProfile();
  if (!profile || !profile.active) redirect("/login?inactive=1");
  return (
    <AppProvider profile={profile}>
      <Shell>{children}</Shell>
    </AppProvider>
  );
}
