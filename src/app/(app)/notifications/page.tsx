"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Bell, CheckCheck, PackageX, ClipboardList } from "lucide-react";
import { Empty, PageHeader } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Notification } from "@/lib/types";
import { cn, timeAgo } from "@/lib/utils";

const ICON: Record<string, React.ElementType> = { out_of_stock: PackageX, at_risk: AlertTriangle, task: ClipboardList };

export default function NotificationsPage() {
  const [rows, setRows] = useState<Notification[]>([]);

  const load = useCallback(async () => {
    const { data } = await supabaseBrowser().from("notifications").select("*").order("created_at", { ascending: false }).limit(100);
    setRows(data ?? []);
  }, []);

  useEffect(() => {
    load();
    const sb = supabaseBrowser();
    const ch = sb.channel("notif-page").on("postgres_changes", { event: "*", schema: "public", table: "notifications" }, load).subscribe();
    return () => {
      sb.removeChannel(ch);
    };
  }, [load]);

  async function markAll() {
    await supabaseBrowser().from("notifications").update({ read_at: new Date().toISOString() }).is("read_at", null);
    load();
  }
  async function markOne(id: number) {
    await supabaseBrowser().from("notifications").update({ read_at: new Date().toISOString() }).eq("id", id);
  }

  return (
    <div>
      <PageHeader
        title="Notifications"
        actions={
          rows.some((r) => !r.read_at) && (
            <button className="btn-secondary" onClick={markAll}>
              <CheckCheck className="size-4" /> Mark all read
            </button>
          )
        }
      />
      {rows.length === 0 ? (
        <Empty icon={Bell} title="No notifications" text="Stock alerts and restock tasks for your role show up here." />
      ) : (
        <div className="card divide-y divide-slate-100">
          {rows.map((n) => {
            const Icon = ICON[n.kind] ?? Bell;
            return (
              <Link
                key={n.id}
                href={n.link ?? "#"}
                onClick={() => markOne(n.id)}
                className={cn("flex gap-3 p-4 hover:bg-slate-50", !n.read_at && "bg-brand-50/50")}
              >
                <Icon className={cn("mt-0.5 size-5 shrink-0", n.kind === "out_of_stock" ? "text-red-500" : n.kind === "at_risk" ? "text-amber-500" : "text-brand-500")} />
                <div className="min-w-0 flex-1">
                  <div className={cn("text-sm", !n.read_at && "font-semibold")}>{n.title}</div>
                  {n.body && <div className="text-sm text-slate-500">{n.body}</div>}
                </div>
                <div className="text-xs whitespace-nowrap text-slate-400">{timeAgo(n.created_at)}</div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
