"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ClipboardCheck, GraduationCap } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Empty } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/client";

let ready: boolean | null = null;

/**
 * Count sessions need migrations 0012 and 0018. Until both have run on the database, show a plain notice instead of
 * errors. Also keeps the pages to storekeepers and admins.
 */
export function CountGate({ children }: { children: React.ReactNode }) {
  const { can } = useApp();
  const [ok, setOk] = useState(ready);

  useEffect(() => {
    if (ready !== null) return;
    supabaseBrowser()
      .from("stock_counts")
      .select("submitted_at")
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
      <div className="mx-auto max-w-4xl">
        <Empty
          icon={ClipboardCheck}
          title="Stock count is not set up yet"
          text="It needs a database update (migrations 0012 and 0018). Ask the admin to run it, then reload this page."
        />
        <div className="mt-4 text-center">
          <Link href="/try/count" className="btn-primary">
            <GraduationCap className="size-4" /> Try it with sample parts
          </Link>
        </div>
      </div>
    );
  return <>{children}</>;
}
