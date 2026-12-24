"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Fingerprint,
  ImageUp,
  BarChart3,
  House,
  Boxes,
  ClipboardCheck,
  ClipboardList,
  Eye,
  History,
  LogOut,
  Menu,
  Truck,
  Users,
  X,
  CalendarRange,
  BookOpen,
  Settings,
  ShieldCheck,
  BrainCircuit,
  HandGrab,
  QrCode,
  Warehouse,
} from "lucide-react";
import { AnimatePresence, motion, MotionConfig } from "motion/react";
import { useApp } from "./AppProvider";
import { DemoToggle } from "./DemoToggle";
import { NotificationBell } from "./NotificationBell";
import { PasskeysModal } from "./PasskeysModal";
import { PhotoField } from "./PhotoField";
import { QuickLog } from "./QuickLog";
import { Modal } from "./ui";
import { PageSearch, SidebarPanel, SidebarToggle, type SidebarEntry } from "./ui/sidebar-3";
import { ThemeToggle } from "./ui/theme-toggle";
import { forgetDemo, isDemo, switchDemo } from "@/lib/demo/flag";
import { SPRING, tween } from "@/lib/motion";
import { SIDEBAR_COOKIE } from "@/lib/sidebar";
import { forgetLastSeen } from "@/lib/lastSeen";
import { supabaseBrowser } from "@/lib/supabase/client";
import { ROLE_LABEL, type Role } from "@/lib/types";
import { cn } from "@/lib/utils";

type Page = { label: string; icon: React.ElementType; roles?: Role[] };

/** Lucide's brain faces left; mirrored so it faces the same way as the rest of the menu. */
const ModelIcon = ({ className, ...rest }: React.ComponentProps<typeof BrainCircuit>) => (
  <BrainCircuit {...rest} className={cn(className, "-scale-x-100")} />
);

const PAGES: Record<string, Page> = {
  "/home": { label: "Home", icon: House },
  "/take": { label: "Take a part", icon: HandGrab },
  "/reports": { label: "Reports", icon: BarChart3 },
  "/parts": { label: "Parts", icon: Boxes },
  "/store": { label: "Store room", icon: Warehouse },
  "/count": { label: "Stock count", icon: ClipboardCheck, roles: ["storekeeper", "admin"] },
  "/history": { label: "History", icon: History },
  "/purchasing/orders": { label: "Restock", icon: ClipboardList },
  "/labels": { label: "QR labels", icon: QrCode, roles: ["storekeeper", "admin"] },
  "/planning": { label: "Planning", icon: CalendarRange, roles: ["storekeeper", "buyer", "admin"] },
  "/admin/suppliers": { label: "Suppliers", icon: Truck, roles: ["buyer", "admin"] },
  "/procedures": { label: "Procedures", icon: BookOpen },
  "/model": { label: "Prediction model", icon: ModelIcon },
  "/admin/users": { label: "Users", icon: Users, roles: ["admin"] },
  "/admin/settings": { label: "Settings", icon: Settings, roles: ["admin"] },
};
/** The menu, top to bottom. A group with one page left for the signed-in role shows as that page. */
const MENU: { label: string; icon: React.ElementType; hrefs: string[] }[] = [
  { label: "Home", icon: House, hrefs: ["/home"] },
  { label: "Take a part", icon: HandGrab, hrefs: ["/take"] },
  { label: "Reports", icon: BarChart3, hrefs: ["/reports"] },
  { label: "Stock", icon: Boxes, hrefs: ["/parts", "/store", "/count", "/purchasing/orders", "/history", "/labels"] },
  { label: "Purchasing", icon: CalendarRange, hrefs: ["/planning", "/admin/suppliers"] },
  { label: "Help", icon: BookOpen, hrefs: ["/procedures"] },
  { label: "Prediction model", icon: ModelIcon, hrefs: ["/model"] },
  { label: "Admin", icon: ShieldCheck, hrefs: ["/admin/users", "/admin/settings"] },
];
const MOBILE_TABS = ["/home", "/take", "/parts", "/history", "/purchasing/orders"];

const LOGO = (
  <span className="grid size-9 place-items-center rounded-lg bg-primary text-primary-foreground shadow-xs">
    <Boxes className="size-5" />
  </span>
);

export function Shell({ children, initialCollapsed = false, demo: startsInDemo = false }: { children: React.ReactNode; initialCollapsed?: boolean; demo?: boolean }) {
  const { profile, ownRole, viewAs } = useApp();
  // the cookie draws the first frame; after that only what this tab really uses counts, whatever other tabs switch to
  const [demo, setDemo] = useState(startsInDemo);
  useEffect(() => setDemo(isDemo()), []);
  const pathname = usePathname();
  const router = useRouter();
  const [unread, setUnread] = useState(0);
  const [pending, setPending] = useState(0);
  const [openTasks, setOpenTasks] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [bioOpen, setBioOpen] = useState(false);
  const [photoOpen, setPhotoOpen] = useState(false);
  // remembered in a cookie, so the server already draws the menu hidden or shown and it doesn't jump on load
  const [hidden, setHidden] = useState(initialCollapsed);
  const toggleSidebar = useCallback(() => {
    document.cookie = `${SIDEBAR_COOKIE}=${hidden ? 0 : 1}; path=/; max-age=31536000; samesite=lax`;
    setHidden(!hidden);
  }, [hidden]);

  // Ctrl/Cmd + B shows or hides the menu, Ctrl/Cmd + K searches the pages
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.metaKey && !e.ctrlKey) return;
      const key = e.key.toLowerCase();
      if (key !== "b" && key !== "k") return;
      e.preventDefault();
      if (key === "b") toggleSidebar();
      else setSearchOpen((o) => !o);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggleSidebar]);

  const counts: Record<string, number> = useMemo(() => ({ "/history": pending, "/purchasing/orders": openTasks }), [pending, openTasks]);
  const entries = useMemo<SidebarEntry[]>(
    () =>
      MENU.flatMap((g): SidebarEntry[] => {
        const pages = g.hrefs
          .filter((h) => !PAGES[h].roles || PAGES[h].roles.includes(profile.role))
          .map((h) => ({ href: h, label: PAGES[h].label, icon: PAGES[h].icon, count: counts[h] }));
        return pages.length > 1 ? [{ id: g.label, label: g.label, icon: g.icon, pages }] : pages;
      }),
    [profile.role, counts],
  );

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
          .in("status", ["alerted", "registered_in_sap"])
          .is("order_id", null),
      ]);
      setUnread(n.count ?? 0);
      setPending(p.count ?? 0);
      setOpenTasks(t.count ?? 0);
    };
    load();
    // one stock movement can touch all three tables at once: refresh the counts once per burst, not per change
    let t: ReturnType<typeof setTimeout> | undefined;
    const soon = () => {
      clearTimeout(t);
      t = setTimeout(load, 400);
    };
    const ch = sb
      .channel("shell-counts")
      .on("postgres_changes", { event: "*", schema: "public", table: "notifications" }, soon)
      .on("postgres_changes", { event: "*", schema: "public", table: "stock_movements" }, soon)
      .on("postgres_changes", { event: "*", schema: "public", table: "restock_tasks" }, soon)
      .subscribe();
    return () => {
      clearTimeout(t);
      sb.removeChannel(ch);
    };
  }, [profile.id]);

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenuOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  async function signOut() {
    await supabaseBrowser().auth.signOut();
    forgetLastSeen();
    if (demo) {
      // a full page load, so the next person on this device starts with real data
      forgetDemo();
      window.location.assign("/login");
      return;
    }
    router.replace("/login");
    router.refresh();
  }

  // only admins have the switch, so nobody else can be left in demo mode without a way out
  useEffect(() => {
    if (demo && ownRole !== "admin") switchDemo(false);
  }, [demo, ownRole]);

  const isActive = (href: string) => pathname === href || pathname.startsWith(href + "/");

  const panel = (headerButton: React.ReactNode) => (
    <SidebarPanel
      name="DLMI Spare Parts"
      logo={LOGO}
      headerButton={headerButton}
      entries={entries}
      isActive={isActive}
      onNavigate={() => setMenuOpen(false)}
      onSearch={() => {
        setMenuOpen(false);
        setSearchOpen(true);
      }}
      account={{
        name: profile.full_name,
        username: profile.username,
        viewAs:
          ownRole === "admin"
            ? {
                value: profile.role,
                options: (Object.keys(ROLE_LABEL) as Role[]).map((r) => ({ value: r, label: ROLE_LABEL[r] })),
                onPick: (r) => {
                  viewAs(r as Role);
                  setMenuOpen(false);
                  // a page this role cannot open would only say so
                  const page = Object.keys(PAGES).find((h) => isActive(h));
                  if (page && PAGES[page].roles && !PAGES[page].roles.includes(r as Role)) router.push("/home");
                },
              }
            : undefined,
        detail: `@${profile.username} · ${ROLE_LABEL[profile.role]}`,
        actions: [
          // the photo bucket only lets admins write; they set everyone else's photo on the Users page
          ...(ownRole === "admin" ? [{ label: "Profile photo", icon: ImageUp, onClick: () => { setMenuOpen(false); setPhotoOpen(true); } }] : []),
          { label: "Biometric sign-in", icon: Fingerprint, onClick: () => { setMenuOpen(false); setBioOpen(true); } },
          { label: "Sign out", icon: LogOut, onClick: signOut },
        ],
      }}
    />
  );

  return (
    <MotionConfig reducedMotion="user">
    <div className="min-h-dvh md:flex">
      {/* Desktop menu: the rail closes to nothing while its inner column keeps its width, so it slides out of view */}
      <aside
        inert={hidden}
        className={cn(
          "no-print sticky top-0 hidden h-dvh shrink-0 overflow-hidden border-border bg-[var(--slate-3)] md:block dark:bg-[var(--slate-2)]",
          "transition-[width] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]",
          hidden ? "w-0" : "w-64 border-r",
        )}
      >
        <div className="flex h-full w-64 flex-col">{panel(<SidebarToggle shown onToggle={toggleSidebar} />)}</div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top bar */}
        <header
          className={cn(
            "no-print sticky top-0 z-30 flex h-15 items-center gap-2 border-b bg-background/80 px-4 backdrop-blur",
            demo ? "border-[var(--amber-9)] shadow-[0_1px_0_var(--amber-9)]" : "border-border",
          )}
        >
          <button className="rounded-lg p-1.5 hover:bg-slate-100 md:hidden" onClick={() => setMenuOpen(true)} aria-label="Menu">
            <Menu className="size-5" />
          </button>
          {hidden && (
            <motion.div initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={tween("base")} className="hidden items-center gap-2 md:flex">
              <SidebarToggle shown={false} onToggle={toggleSidebar} />
              <span className="font-display font-semibold tracking-tight">DLMI Spare Parts</span>
            </motion.div>
          )}
          {/* the short name leaves room for the switch on a phone */}
          <div className="font-semibold whitespace-nowrap md:hidden">
            DLMI<span className="max-sm:hidden"> Spare Parts</span>
          </div>
          <div className="flex-1" />
          {profile.role !== ownRole && (
            <button
              type="button"
              onClick={() => viewAs(ownRole)}
              title="Back to my own view"
              className="flex h-9 items-center gap-1.5 rounded-lg bg-primary/10 px-3 text-sm font-medium text-[var(--indigo-11)] transition-colors hover:bg-primary/20"
            >
              <Eye className="size-4" />
              <span className="max-sm:sr-only">Viewing as</span> {ROLE_LABEL[profile.role]}
              <X className="size-4" />
            </button>
          )}
          {ownRole === "admin" && <DemoToggle key={String(demo)} on={demo} />}
          {/* the audit report is always light */}
          {pathname !== "/history/print" && <ThemeToggle />}
          <NotificationBell count={unread} />
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-4 pb-28 md:pb-10">{children}</main>
      </div>

      {/* Mobile bottom tabs */}
      <nav className="no-print fixed inset-x-0 bottom-0 z-30 grid grid-cols-6 border-t border-slate-200 bg-card pb-[env(safe-area-inset-bottom)] md:hidden">
        {MOBILE_TABS.map((href) => {
          const n = PAGES[href];
          const b = counts[href] ?? 0;
          return (
            <Link
              key={href}
              // unfinished logs open first: that is what the red number on this tab counts
              href={href === "/history" && b > 0 ? "/history?tab=mine" : href}
              className={cn(
                "relative flex flex-col items-center gap-0.5 py-2 text-xs",
                isActive(href) ? "text-brand-600" : "text-slate-500",
              )}
            >
              <n.icon className="size-5" />
              {href === "/take" ? "Take" : n.label}
              {b > 0 && (
                <span className="absolute top-1 right-[calc(50%-18px)] rounded-full bg-red-500 px-1.5 text-xs font-bold text-white">
                  {b}
                </span>
              )}
            </Link>
          );
        })}
        <button onClick={() => setMenuOpen(true)} className="flex flex-col items-center gap-0.5 py-2 text-xs text-slate-500">
          <Menu className="size-5" />
          More
        </button>
      </nav>

      {/* Phone menu: slides over a dimmed page */}
      <AnimatePresence>
        {menuOpen && (
          <div key="drawer" className="fixed inset-0 z-40 md:hidden">
            <motion.div
              className="absolute inset-0 bg-black/45 backdrop-blur-[2px]"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={tween("fast")}
              onClick={() => setMenuOpen(false)}
            />
            <motion.div
              role="dialog"
              aria-modal
              aria-label="Menu"
              className="absolute inset-y-0 left-0 flex w-[min(18rem,86vw)] flex-col bg-[var(--slate-3)] shadow-xl dark:bg-[var(--slate-2)]"
              initial={{ x: "-105%" }}
              animate={{ x: 0 }}
              exit={{ x: "-105%", transition: tween("fast") }}
              transition={SPRING.soft}
            >
              {panel(
                <button onClick={() => setMenuOpen(false)} className="grid size-8 place-items-center rounded-md hover:bg-[var(--slate-5)]" aria-label="Close">
                  <X className="size-5" />
                </button>,
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <PageSearch
        open={searchOpen}
        entries={entries}
        onClose={() => setSearchOpen(false)}
        onGo={(href) => {
          setSearchOpen(false);
          router.push(href);
        }}
      />
      <PasskeysModal open={bioOpen} onClose={() => setBioOpen(false)} />
      <Modal open={photoOpen} onClose={() => setPhotoOpen(false)} title="Profile photo">
        <PhotoField username={profile.username} name={profile.full_name} />
      </Modal>
      <QuickLog />
    </div>
    </MotionConfig>
  );
}
