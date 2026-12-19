"use client";
import { useEffect, useState } from "react";
import { ClipboardCheck } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Empty } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/client";

let ready: boolean | null = null;

/**
 * Count sessions need migration 0012. Until it has run on the database, show a plain notice instead of errors.
 * Also keeps the pages to storekeepers and admins.
 */
export function CountGate({ children }: { children: React.ReactNode }) {
  const { can } = useApp();
  const [ok, setOk] = useState(ready);

  useEffect(() => {
    if (ready !== null) return;
    supabaseBrowser()
      .from("stock_counts")
      .select("signed_off_by")
      .limit(1)
      .then(({ error }) => {
        ready = !error;
        setOk(ready);
      });
  }, []);

  if (!can("storekeeper", "admin")) return <Empty title="Storekeepers only" />;
  if (ok === null) return <div className="mx-auto h-40 max-w-4xl animate-pulse rounded-xl bg-muted" />;
  if (!ok)
    return (
      <Empty
        icon={ClipboardCheck}
        title="Stock count is not set up yet"
        text="Counting sessions need a database update (migration 0012). Ask the admin to run it, then reload this page."
      />
    );
  return <>{children}</>;
}
