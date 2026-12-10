"use client";
import { useEffect } from "react";
import { createPortal } from "react-dom";
import { Package, X } from "lucide-react";
import type { StockStatus } from "@/lib/types";
import { STATUS_STYLE, cn } from "@/lib/utils";
import { useImageUrl } from "@/lib/images";

export function PageHeader({ title, actions }: { title: string; actions?: React.ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <h1 className="page-title">{title}</h1>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function StatusChip({ status, qty }: { status: StockStatus; qty?: number }) {
  const s = STATUS_STYLE[status];
  return (
    <span className={cn("chip", s.chip)}>
      <span className={cn("size-1.5 rounded-full", s.dot)} />
      {s.label}
      {qty !== undefined && status !== "unknown" && ` · ${qty}`}
    </span>
  );
}

export function PartImage({ path, className }: { path: string | null; className?: string }) {
  const url = useImageUrl(path);
  return (
    <div className={cn("grid shrink-0 place-items-center overflow-hidden rounded-xl bg-card text-slate-400 ring-1 ring-slate-200", className)}>
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" className="size-full object-cover" loading="lazy" />
      ) : (
        <Package className={cn("size-1/2", path && "animate-pulse")} />
      )}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  children,
  wide,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open || typeof document === "undefined") return null;
  // rendered on <body> so a modal opened from inside the sidebar (its own stacking layer) still sits above the page
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div
        className={cn(
          "relative max-h-[92dvh] w-full overflow-y-auto rounded-t-2xl bg-card p-5 shadow-xl sm:rounded-2xl",
          wide ? "sm:max-w-2xl" : "sm:max-w-md",
        )}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="section-title">{title}</h2>
          <button onClick={onClose} className="rounded-lg p-1.5 hover:bg-slate-100" aria-label="Close">
            <X className="size-5" />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

export function Empty({ icon: Icon = Package, title, text }: { icon?: React.ElementType; title: string; text?: string }) {
  return (
    <div className="card flex flex-col items-center px-6 py-12 text-center">
      <Icon className="mb-3 size-10 text-slate-300" />
      <p className="font-semibold">{title}</p>
      {text && <p className="mt-1 max-w-sm text-sm text-slate-500">{text}</p>}
    </div>
  );
}

export function Toast({ msg, kind = "ok", onDone }: { msg: string | null; kind?: "ok" | "err"; onDone: () => void }) {
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(onDone, 3500);
    return () => clearTimeout(t);
  }, [msg, onDone]);
  if (!msg) return null;
  return (
    <div className="fixed inset-x-0 bottom-20 z-[60] flex justify-center px-4 md:bottom-6">
      <div
        className={cn(
          "rounded-xl px-4 py-3 text-sm font-medium shadow-lg",
          kind === "ok" ? "bg-foreground text-background" : "bg-destructive text-white",
        )}
      >
        {msg}
      </div>
    </div>
  );
}
