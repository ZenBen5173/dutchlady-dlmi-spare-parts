"use client";
/**
 * Sidebar 3.0 from the component library (github.com/ZenBen5173/component-library, as of 23 December 2026), adapted to this app:
 * rows are real links, phones keep the app's bottom tabs, the light / dark switch is in the top bar, the account panel has "View as", and the page search
 * works from the keyboard. The shell owns the rail and the phone drawer; both show the same SidebarPanel.
 */
import Link from "next/link";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from "motion/react";
import { Check, ChevronRight, CornerDownLeft, PanelLeft, Search } from "lucide-react";
import { SPRING, tween } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { UserAvatar } from "@/components/ui/user-avatar";

export type SidebarPage = { href: string; label: string; icon: React.ElementType; count?: number };
export type SidebarSection = { id: string; label: string; icon: React.ElementType; pages: SidebarPage[] };
/** A page on its own, or a group that opens to a list of pages. */
export type SidebarEntry = SidebarPage | SidebarSection;
const isSection = (e: SidebarEntry): e is SidebarSection => "pages" in e;

/** "Ctrl" or "⌘", decided after mount so the server's HTML matches. */
function useModKey() {
  const [mod, setMod] = useState("Ctrl");
  useEffect(() => {
    if (/Mac|iPhone|iPad/.test(navigator.platform)) setMod("⌘");
  }, []);
  return mod;
}

/** Shows or hides the menu. */
export function SidebarToggle({ shown, onToggle }: { shown: boolean; onToggle: () => void }) {
  const mod = useModKey();
  return (
    <motion.button
      type="button"
      aria-label={shown ? "Hide menu" : "Show menu"}
      aria-expanded={shown}
      title={`${shown ? "Hide" : "Show"} menu (${mod} B)`}
      onClick={onToggle}
      whileTap={{ scale: 0.9 }}
      className="group/tog grid size-8 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors outline-none hover:bg-[var(--slate-5)] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
    >
      <PanelLeft className="size-[18px] transition-transform duration-200 group-hover/tog:scale-110" />
    </motion.button>
  );
}

/** A red count that pops when it changes. */
function Count({ n }: { n?: number }) {
  if (!n) return null;
  return (
    <motion.span
      key={n}
      initial={{ scale: 0.6, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={SPRING.bouncy}
      className="relative ml-auto grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-[var(--red-10)] px-1.5 text-xs font-semibold text-white tabular-nums"
    >
      {n > 99 ? "99+" : n}
    </motion.span>
  );
}

type Box = { top: number; left: number; width: number; height: number };
const ROW =
  "group/row relative flex w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring";

function Menu({ entries, isActive, onNavigate }: { entries: SidebarEntry[]; isActive: (href: string) => boolean; onNavigate?: () => void }) {
  const reduce = useReducedMotion();
  const group = useId();
  const host = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<Box | null>(null);
  const [closed, setClosed] = useState<Record<string, boolean>>({});

  // one handler for the whole menu: it finds the row under the pointer
  const track = (e: React.PointerEvent) => {
    if (e.pointerType === "touch") return;
    const row = (e.target as HTMLElement).closest("[data-row]");
    if (!row || !host.current) return;
    const r = row.getBoundingClientRect();
    const h = host.current.getBoundingClientRect();
    setHover({ top: r.top - h.top, left: r.left - h.left, width: r.width, height: r.height });
  };

  const pageRow = (p: SidebarPage, sub: boolean) => {
    const on = isActive(p.href);
    return (
      <Link
        href={p.href}
        prefetch
        data-row
        onClick={onNavigate}
        aria-current={on ? "page" : undefined}
        className={cn(ROW, sub ? "h-8 gap-2 px-2" : "h-9", on ? "font-medium text-foreground" : "text-muted-foreground hover:text-foreground")}
      >
        {on && (
          <motion.span
            layoutId="active"
            transition={SPRING.default}
            className="absolute inset-0 rounded-lg bg-card shadow-xs ring-1 ring-border"
          />
        )}
        {/* every page has its own icon, also inside a group: quiet until it is open, and it grows on hover */}
        <p.icon
          aria-hidden
          className={cn(
            "relative shrink-0 transition-[transform,color] duration-200 ease-out group-hover/row:scale-110 motion-reduce:transition-none motion-reduce:group-hover/row:scale-100",
            sub ? "size-4" : "size-4.5",
            on && "text-primary",
          )}
        />
        <span className="relative min-w-0 truncate">{p.label}</span>
        <Count n={p.count} />
      </Link>
    );
  };

  return (
    <LayoutGroup id={group}>
      <div ref={host} className="relative" onPointerOver={track} onPointerLeave={() => setHover(null)}>
        {/* glides from row to row; appears in place when the pointer comes in from outside */}
        <AnimatePresence>
          {hover && (
            <motion.div
              aria-hidden
              className="pointer-events-none absolute rounded-lg bg-[var(--slate-5)]"
              initial={{ opacity: 0, ...hover }}
              animate={{ opacity: 1, ...hover }}
              exit={{ opacity: 0 }}
              transition={reduce ? { duration: 0 } : SPRING.default}
            />
          )}
        </AnimatePresence>
        <ul className="space-y-0.5">
          {entries.map((e, i) => {
            const enter = { initial: { opacity: 0, x: -6 }, animate: { opacity: 1, x: 0 }, transition: { ...tween("slow"), delay: 0.03 * i } };
            if (!isSection(e))
              return (
                <motion.li key={e.href} {...enter}>
                  {pageRow(e, false)}
                </motion.li>
              );
            // the group holding the open page stays open
            const open = !closed[e.id] || e.pages.some((p) => isActive(p.href));
            const total = e.pages.reduce((n, p) => n + (p.count ?? 0), 0);
            return (
              <motion.li key={e.id} {...enter}>
                <button
                  type="button"
                  data-row
                  aria-expanded={open}
                  onClick={() => setClosed((c) => ({ ...c, [e.id]: open }))}
                  className={cn(ROW, "h-9 text-muted-foreground hover:text-foreground")}
                >
                  <e.icon className="relative size-4.5 shrink-0 transition-transform duration-200 group-hover/row:scale-110" />
                  <span className="relative min-w-0 truncate">{e.label}</span>
                  {!open && <Count n={total} />}
                  <ChevronRight
                    className={cn("relative size-4 shrink-0 transition-transform duration-200", (open || !total) && "ml-auto", open && "rotate-90")}
                  />
                </button>
                <AnimatePresence initial={false}>
                  {open && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={reduce ? { duration: 0 } : tween("base")}
                      className="overflow-hidden pb-2"
                    >
                      <ul className="mt-0.5 ml-[18px] space-y-0.5 border-l border-border py-0.5 pr-px pl-2.5">
                        {e.pages.map((p) => (
                          <li key={p.href}>{pageRow(p, true)}</li>
                        ))}
                      </ul>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.li>
            );
          })}
        </ul>
      </div>
    </LayoutGroup>
  );
}

export type AccountAction = { label: string; icon: React.ElementType; onClick: () => void };
type AccountInfo = {
  name: string;
  username?: string | null;
  detail: string;
  actions: AccountAction[];
  /** Look at the app as another role. */
  viewAs?: { value: string; options: { value: string; label: string }[]; onPick: (value: string) => void };
};

/** The account row; its panel opens above it. */
function Account({ name, username, detail, actions, viewAs }: AccountInfo) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  return (
    <div ref={box} className="relative">
      <motion.div
        inert={!open}
        initial={false}
        animate={open ? { opacity: 1, y: 0, scale: 1 } : { opacity: 0, y: 6, scale: 0.98 }}
        transition={open ? SPRING.snappy : tween("fast")}
        style={{ transformOrigin: "bottom left", pointerEvents: open ? "auto" : "none" }}
        className="absolute inset-x-0 bottom-full z-10 mb-1.5 rounded-xl border border-border bg-card p-1.5 shadow-[0_12px_32px_-8px_rgba(0,0,0,0.22)]"
      >
        {viewAs && (
          <div role="radiogroup" aria-label="View as" className="mb-1 border-b border-border pb-1">
            <p className="px-2.5 pt-1 pb-1 text-xs text-muted-foreground">View as</p>
            {viewAs.options.map((o) => (
              <button
                key={o.value}
                type="button"
                role="radio"
                aria-checked={o.value === viewAs.value}
                onClick={() => {
                  setOpen(false);
                  viewAs.onPick(o.value);
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-sm transition-colors outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Check className={cn("size-4 text-primary", o.value !== viewAs.value && "opacity-0")} /> {o.label}
              </button>
            ))}
          </div>
        )}
        {actions.map((a) => (
          <button
            key={a.label}
            type="button"
            onClick={() => {
              setOpen(false);
              a.onClick();
            }}
            className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
          >
            <a.icon className="size-4 text-muted-foreground" /> {a.label}
          </button>
        ))}
      </motion.div>
      <button
        ref={trigger}
        type="button"
        aria-expanded={open}
        aria-label={`Account: ${name}`}
        onClick={() => setOpen((o) => !o)}
        className={cn(
          "group/profile flex w-full items-center gap-2.5 rounded-lg p-2 text-left transition-colors outline-none hover:bg-[var(--slate-5)] focus-visible:ring-2 focus-visible:ring-ring",
          open && "bg-[var(--slate-5)]",
        )}
      >
        <UserAvatar username={username} name={name} size={32} className="transition-transform duration-300 group-hover/profile:scale-105" />
        <span className="grid min-w-0 flex-1 leading-tight">
          <span className="truncate text-sm font-medium">{name}</span>
          <span className="truncate text-xs text-muted-foreground">{detail}</span>
        </span>
        <ChevronRight className={cn("size-4 shrink-0 text-muted-foreground transition-transform duration-200", open ? "rotate-90" : "-rotate-90")} />
      </button>
    </div>
  );
}

/** Everything inside the menu: name, page search, pages and account. Fills its parent. */
export function SidebarPanel({
  name,
  logo,
  headerButton,
  entries,
  isActive,
  onNavigate,
  onSearch,
  account,
}: {
  name: string;
  logo: React.ReactNode;
  headerButton: React.ReactNode;
  entries: SidebarEntry[];
  isActive: (href: string) => boolean;
  onNavigate?: () => void;
  onSearch: () => void;
  account: AccountInfo;
}) {
  const mod = useModKey();
  return (
    <>
      <div className="space-y-3 p-3">
        <div className="flex h-10 items-center gap-2.5 pl-1">
          <motion.span aria-hidden className="shrink-0" whileHover={{ rotate: 12, scale: 1.06 }} transition={SPRING.bouncy}>
            {logo}
          </motion.span>
          <span className="min-w-0 flex-1 truncate font-display font-semibold tracking-tight">{name}</span>
          {headerButton}
        </div>
        <button
          type="button"
          onClick={onSearch}
          className="group flex w-full items-center gap-2 rounded-lg border border-border bg-card px-2.5 py-2 text-xs text-muted-foreground shadow-xs transition-[border-color,box-shadow] outline-none hover:border-input hover:shadow-sm focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Search className="size-3.5 transition-transform duration-200 group-hover:scale-110" />
          <span className="flex-1 text-left">Go to a page…</span>
          <kbd className="font-sans rounded border border-border px-1.5 py-px text-xs max-md:hidden">{mod} K</kbd>
        </button>
      </div>
      <nav aria-label="Pages" className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-3 pb-3 [scrollbar-color:var(--slate-6)_transparent] [scrollbar-width:thin]">
        <Menu entries={entries} isActive={isActive} onNavigate={onNavigate} />
      </nav>
      <div className="border-t border-border p-2">
        <Account {...account} />
      </div>
    </>
  );
}

/** Jump to a page by typing part of its name. Follows the library's Search Modal. Mounted only while open. */
function PageSearchBox({ entries, onClose, onGo }: { entries: SidebarEntry[]; onClose: () => void; onGo: (href: string) => void }) {
  const [q, setQ] = useState("");
  const [at, setAt] = useState(0);
  const list = useRef<HTMLUListElement>(null);
  const id = useId();
  const pages = useMemo(() => entries.flatMap((e) => (isSection(e) ? e.pages.map((p) => ({ ...p, group: e.label })) : [{ ...e, group: "" }])), [entries]);
  // pages whose own name matches come first, then pages whose group matches
  const term = q.trim().toLowerCase();
  const hit = (text: string) => text.toLowerCase().includes(term);
  const found = [...pages.filter((p) => hit(p.label)), ...pages.filter((p) => !hit(p.label) && hit(p.group))];

  // give focus back to whatever opened the search
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    return () => before?.focus?.();
  }, []);
  useEffect(() => {
    list.current?.children[at]?.scrollIntoView({ block: "nearest" });
  }, [at]);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") onClose();
    else if (e.key === "Tab") e.preventDefault();
    else if (e.key === "Enter" && found[at]) onGo(found[at].href);
    else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && found.length) {
      e.preventDefault();
      setAt((at + (e.key === "ArrowDown" ? 1 : found.length - 1)) % found.length);
    }
  };

  return (
    <motion.div className="fixed inset-0 z-[60] flex items-start justify-center p-4 pt-[12vh]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={tween("fast")}>
      <div className="absolute inset-0 bg-black/40 backdrop-blur-[2px]" onClick={onClose} />
      <motion.div
        role="dialog"
        aria-modal
        aria-label="Go to a page"
        initial={{ y: -8, scale: 0.98 }}
        animate={{ y: 0, scale: 1 }}
        exit={{ y: -8, scale: 0.98 }}
        transition={SPRING.snappy}
        onKeyDown={onKey}
        className="relative w-full max-w-lg overflow-hidden rounded-2xl border border-border bg-card shadow-card-lg"
      >
        <div className="flex items-center gap-3 border-b border-border px-4">
          <Search className="size-4.5 shrink-0 text-muted-foreground" />
          <input
            autoFocus
            role="combobox"
            aria-expanded
            aria-controls={id}
            aria-activedescendant={found[at] ? `${id}-${at}` : undefined}
            aria-label="Go to a page"
            placeholder="Go to a page…"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setAt(0);
            }}
            className="h-13 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
          />
          <kbd className="font-sans rounded border border-border px-1.5 py-px text-xs text-muted-foreground max-md:hidden">Esc</kbd>
        </div>
        <ul ref={list} id={id} role="listbox" aria-label="Pages" className="max-h-[50vh] overflow-y-auto p-1.5">
          {found.map((p, i) => (
            <li
              key={p.href}
              id={`${id}-${i}`}
              role="option"
              aria-selected={i === at}
              onPointerMove={() => i !== at && setAt(i)}
              onClick={() => onGo(p.href)}
              className="relative flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-sm"
            >
              {i === at && <motion.span layoutId={`${id}-hl`} transition={SPRING.snappy} className="absolute inset-0 rounded-lg bg-muted" />}
              <p.icon className={cn("relative size-4.5 shrink-0", i === at ? "text-primary" : "text-muted-foreground")} />
              <span className="relative font-medium">{p.label}</span>
              <span className="relative text-xs text-muted-foreground">{p.group}</span>
              {i === at && <CornerDownLeft className="relative ml-auto size-3.5 text-muted-foreground" />}
            </li>
          ))}
        </ul>
        {!found.length && <p className="px-4 pt-2 pb-6 text-center text-sm text-muted-foreground">No page called “{q.trim()}”</p>}
      </motion.div>
    </motion.div>
  );
}

export function PageSearch({ open, ...props }: { open: boolean; entries: SidebarEntry[]; onClose: () => void; onGo: (href: string) => void }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return null;
  return createPortal(<AnimatePresence>{open && <PageSearchBox {...props} />}</AnimatePresence>, document.body);
}
