"use client";
import { useImageUrl } from "@/lib/images";
import { cn } from "@/lib/utils";

/** A supplier's logo on a white plate (logos are drawn for white paper), or their first letter when there is none. */
export function SupplierLogo({ name, path, className }: { name: string; path?: string | null; className?: string }) {
  const url = useImageUrl(path ?? null);
  return (
    <span
      className={cn(
        "grid shrink-0 place-items-center overflow-hidden p-1 ring-1 ring-slate-200",
        path ? "bg-white" : "bg-[var(--indigo-3)] font-display font-semibold text-[var(--indigo-11)]",
        className,
      )}
    >
      {path ? (
        // eslint-disable-next-line @next/next/no-img-element
        url && <img src={url} alt={`${name} logo`} className="size-full min-h-0 object-contain" loading="lazy" />
      ) : (
        <span aria-hidden>{name.charAt(0).toUpperCase()}</span>
      )}
    </span>
  );
}
