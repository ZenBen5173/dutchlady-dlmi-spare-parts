"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  BarChart3,
  Bell,
  Boxes,
  ClipboardCheck,
  ClipboardList,
  History,
  LogOut,
  Menu,
  ShieldAlert,
  Truck,
  Users,
  Clock,
  X,
  CalendarRange,
  MessageCircle,
  BookOpen,
  Settings,
  FlaskConical,
} from "lucide-react";
import { motion } from "motion/react";
import { useApp } from "./AppProvider";
import { SPRING } from "@/lib/motion";
import { supabaseBrowser } from "@/lib/supabase/client";
import { ROLE_LABEL, type Role } from "@/lib/types";
import { cn } from "@/lib/utils";

type NavItem = { href: string; label: string; icon: React.ElementType; roles?: Role[]; badge?: "pending" | "tasks" };

const NAV: NavItem[] = [
  { href: "/parts", label: "Parts", icon: Boxes },
  { href: "/pending", label: "My logs", icon: Clock, badge: "pending" },
  { href: "/tasks", label: "Restock", icon: ClipboardList, badge: "tasks" },
  { href: "/chat", label: "Quick log (chat)", icon: MessageCircle },
  { href: "/dashboard", label: "Dashboard", icon: BarChart3 },
  { href: "/planning", label: "Planning", icon: CalendarRange, roles: ["storekeeper", "buyer", "admin"] },
  { href: "/history", label: "History", icon: History },
  { href: "/procedures", label: "Procedures", icon: BookOpen },
  { href: "/count", label: "Stock count", icon: ClipboardCheck, roles: ["storekeeper", "admin"] },
  { href: "/admin/suppliers", label: "Suppliers", icon: Truck, roles: ["buyer", "admin"] },
  { href: "/admin/issues", label: "Data issues", icon: ShieldAlert, roles: ["admin"] },
  { href: "/admin/users", label: "Users", icon: Users, roles: ["admin"] },
  { href: "/admin/settings", label: "Settings", icon: Settings, roles: ["admin"] },
];
const MOBILE_TABS = ["/parts", "/pending", "/tasks", "/dashboard"];

export function Shell({ children }: { children: React.ReactNode }) {
  const { profile } = useApp();
  const pathname = usePathname();
  const router = useRouter();
  const [unread, setUnread] = useState(0);
  const [pending, setPending] = useState(0);
  const [openTasks, setOpenTasks] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [demo, setDemo] = useState<{ loaded_at: string | null; movements: number } | null>(null);

  const items = NAV.filter((n) => !n.roles || n.roles.includes(profile.role));

  useEffect(() => {
    const sb = supabaseBrowser();
    const load = async () => {
      const [n, p, t] = await Promise.all([
        sb.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null),
        sb
          .from("stock_movements")
          .select("id", { count: "exact", head: true })
          .eq("status", "pending")
          .eq("user_id", profile.id),
        sb
          .from("restock_tasks")
          .select("id", { count: "exact", head: true })
          .in("status", ["alerted", "registered_in_sap", "ordered"]),
      ]);
      setUnread(n.count ?? 0);
      setPending(p.count ?? 0);
      setOpenTasks(t.count ?? 0);
    };
    load();
    const ch = sb
      .channel("shell-counts")
      .on("postgres_changes", { event: "*", schema: "public", table: "notifications" }, load)
      .on("postgres_changes", { event: "*", schema: "public", table: "stock_movements" }, load)
      .on("postgres_changes", { event: "*", schema: "public", table: "restock_tasks" }, load)
      .subscribe();
    return () => {
      sb.removeChannel(ch);
    };
  }, [profile.id]);

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    supabaseBrowser()
      .rpc("demo_status")
      .then(({ data }) => setDemo(data));
  }, [pathname]);

  const badgeFor = (b?: NavItem["badge"]) => (b === "pending" ? pending : b === "tasks" ? openTasks : 0);

  async function signOut() {
    await supabaseBrowser().auth.signOut();
    router.replace("/login");
    router.refresh();
  }

  const isActive = (href: string) => pathname === href || pathname.startsWith(href + "/");

  return (
    <div className="min-h-dvh md:flex">
      {/* Desktop sidebar */}
      <aside className="no-print sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-border bg-[var(--slate-3)] md:flex">
        <div className="flex items-center gap-2 px-5 py-5">
          <div className="grid size-9 place-items-center rounded-lg bg-primary text-primary-foreground shadow-xs">
            <Boxes className="size-5" />
          </div>
          <div className="leading-tight">
            <div className="font-display font-semibold tracking-tight">DLMI Spare Parts</div>
            <div className="text-xs text-slate-500">Engineering store</div>
          </div>
        </div>
        <nav className="flex-1 space-y-0.5 overflow-y-auto px-3">
          {items.map((n) => (
            <NavLink key={n.href} item={n} active={isActive(n.href)} badge={badgeFor(n.badge)} />
          ))}
        </nav>
        <UserBox onSignOut={signOut} />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top bar */}
        <header className="no-print sticky top-0 z-30 flex items-center gap-2 border-b border-border bg-background/80 px-4 py-3 backdrop-blur">
          <button className="rounded-lg p-1.5 hover:bg-slate-100 md:hidden" onClick={() => setMenuOpen(true)} aria-label="Menu">
            <Menu className="size-5" />
          </button>
          <div className="font-semibold md:hidden">DLMI Spare Parts</div>
          <div className="flex-1" />
          <span className="hidden text-sm text-slate-500 sm:inline">
            {profile.full_name} · {ROLE_LABEL[profile.role]}
          </span>
          <Link href="/notifications" className="relative rounded-lg p-2 hover:bg-slate-100" aria-label="Notifications">
            <Bell className="size-5" />
            {unread > 0 && (
              <span className="absolute -top-0.5 -right-0.5 grid min-w-5 place-items-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">
                {unread > 99 ? "99+" : unread}
              </span>
            )}
          </Link>
        </header>

        {demo?.loaded_at && (
          <div className="no-print flex items-center gap-2 border-b border-amber-200 bg-amber-50 px-4 py-1.5 text-xs text-amber-900">
            <FlaskConical className="size-3.5 shrink-0" />
            <span>
              Demo mode: {demo.movements} simulated movements, placeholder suppliers and estimated prices are mixed in so the
              forecasts have history to work with.
            </span>
            {profile.role === "admin" && (
              <Link href="/admin/settings" className="ml-auto shrink-0 font-semibold underline">
                Manage
              </Link>
            )}
          </div>
        )}
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-4 pb-28 md:pb-10">{children}</main>
      </div>

      {/* Mobile bottom tabs */}
      <nav className="no-print fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] md:hidden">
        {MOBILE_TABS.map((href) => {
          const n = NAV.find((x) => x.href === href)!;
          const b = badgeFor(n.badge);
          return (
            <Link
              key={href}
              href={href}
              className={cn(
                "relative flex flex-col items-center gap-0.5 py-2 text-[11px]",
                isActive(href) ? "text-brand-600" : "text-slate-500",
              )}
            >
              <n.icon className="size-5" />
              {n.label}
              {b > 0 && (
                <span className="absolute top-1 right-[calc(50%-18px)] rounded-full bg-red-500 px-1.5 text-[10px] font-bold text-white">
                  {b}
                </span>
              )}
            </Link>
          );
        })}
        <button onClick={() => setMenuOpen(true)} className="flex flex-col items-center gap-0.5 py-2 text-[11px] text-slate-500">
          <Menu className="size-5" />
          More
        </button>
      </nav>

      {/* Mobile drawer */}
      {menuOpen && (
        <div className="fixed inset-0 z-40 md:hidden">
          <div className="absolute inset-0 bg-black/40" onClick={() => setMenuOpen(false)} />
          <div className="absolute inset-y-0 left-0 flex w-72 flex-col bg-white shadow-xl">
            <div className="flex items-center justify-between px-4 py-4">
              <span className="font-bold">Menu</span>
              <button onClick={() => setMenuOpen(false)} className="rounded-lg p-1.5 hover:bg-slate-100" aria-label="Close">
                <X className="size-5" />
              </button>
            </div>
            <nav className="flex-1 space-y-0.5 overflow-y-auto px-3">
              {items.map((n) => (
                <NavLink key={n.href} item={n} active={isActive(n.href)} badge={badgeFor(n.badge)} />
              ))}
            </nav>
            <UserBox onSignOut={signOut} />
          </div>
        </div>
      )}
    </div>
  );
}

function NavLink({ item, active, badge }: { item: NavItem; active: boolean; badge: number }) {
  return (
    <Link
      href={item.href}
      className={cn(
        "group relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
        active ? "font-medium text-foreground" : "text-muted-foreground hover:bg-[var(--slate-4)] hover:text-foreground",
      )}
    >
      {/* the active highlight slides between items, as in the library's Sidebar 2.0 */}
      {active && (
        <motion.span
          layoutId="nav-active"
          transition={SPRING.default}
          className="absolute inset-0 rounded-lg bg-card shadow-xs ring-1 ring-border"
        />
      )}
      <item.icon className={cn("relative size-4.5 transition-transform duration-200 group-hover:scale-110", active && "text-primary")} />
      <span className="relative flex-1">{item.label}</span>
      {badge > 0 && <span className="relative rounded-full bg-[var(--red-9)] px-1.5 text-[11px] font-semibold text-white tabular-nums">{badge}</span>}
    </Link>
  );
}

function UserBox({ onSignOut }: { onSignOut: () => void }) {
  const { profile } = useApp();
  return (
    <div className="border-t border-border p-3">
      <div className="mb-2 px-2 text-sm">
        <div className="font-semibold">{profile.full_name}</div>
        <div className="text-xs text-slate-500">
          @{profile.username} · {ROLE_LABEL[profile.role]}
        </div>
      </div>
      <button onClick={onSignOut} className="btn-secondary w-full">
        <LogOut className="size-4" /> Sign out
      </button>
    </div>
  );
}
