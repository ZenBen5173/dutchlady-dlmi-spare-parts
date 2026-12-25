"use client";
import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { Wrench, X } from "lucide-react";
import { SPRING } from "@/lib/motion";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Notification } from "@/lib/types";

/** Comes up the moment a take makes a machine's use abnormal, on any page, and stays until someone closes it or moves on. */
export function MachineAlert() {
  const router = useRouter();
  const pathname = usePathname();
  const [note, setNote] = useState<Notification | null>(null);
  useEffect(() => setNote(null), [pathname]);

  useEffect(() => {
    const sb = supabaseBrowser();
    const ch = sb
      .channel("machine-alert")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications" }, (p) => {
        const n = p.new as Notification;
        if (n.kind === "machine_check") setNote(n);
      })
      .subscribe();
    return () => {
      sb.removeChannel(ch);
    };
  }, []);

  async function see(n: Notification) {
    setNote(null);
    router.push(n.link ?? "/reports?tab=machines");
    await supabaseBrowser().from("notifications").update({ read_at: new Date().toISOString() }).eq("id", n.id);
  }

  return (
    <div className="no-print pointer-events-none fixed inset-x-0 top-18 z-40 flex justify-center px-4 md:justify-end md:px-6">
      <AnimatePresence>
        {note && (
          <motion.div
            key={note.id}
            role="alert"
            initial={{ opacity: 0, y: -24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -16, transition: { duration: 0.15 } }}
            transition={SPRING.default}
            className="pointer-events-auto flex w-full max-w-md gap-3 rounded-2xl border border-red-200 bg-card p-4 shadow-card-lg"
          >
            <motion.span
              className="grid size-10 shrink-0 place-items-center rounded-xl bg-red-100 text-red-700"
              animate={{ rotate: [0, -12, 12, -8, 8, 0] }}
              transition={{ duration: 0.6, delay: 0.25 }}
            >
              <Wrench className="size-5" aria-hidden />
            </motion.span>
            <div className="min-w-0 flex-1">
              <p className="section-title">{note.title}. This is not normal.</p>
              <p className="mt-0.5 text-sm text-muted-foreground">{note.body}</p>
              <button type="button" className="btn-primary mt-3 min-h-11" onClick={() => see(note)}>
                See why
              </button>
            </div>
            <button type="button" onClick={() => setNote(null)} aria-label="Close" className="-m-2 grid size-11 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground">
              <X className="size-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
