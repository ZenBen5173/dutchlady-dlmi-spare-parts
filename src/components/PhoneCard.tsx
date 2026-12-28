import { cn } from "@/lib/utils";

export type Fact = [label: string, value: React.ReactNode];

/** One table row as a card, for a phone: what matters most is drawn large by the page, the rest goes in the facts. */
export function PhoneCard({ best, facts, more, children }: { best?: boolean; facts?: Fact[]; more?: Fact[]; children: React.ReactNode }) {
  return (
    <article className={cn("card min-w-0 p-4", best && "ring-2 ring-emerald-600")}>
      {children}
      {!!facts?.length && <Facts facts={facts} className="mt-3 border-t border-border pt-3" />}
      {!!more?.length && (
        <details className="group mt-1">
          <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center text-sm font-medium text-brand-600 [&::-webkit-details-marker]:hidden">
            <span className="group-open:hidden">More</span>
            <span className="hidden group-open:inline">Less</span>
          </summary>
          <Facts facts={more} />
        </details>
      )}
    </article>
  );
}

function Facts({ facts, className }: { facts: Fact[]; className?: string }) {
  return (
    <dl className={cn("grid grid-cols-2 gap-x-4 gap-y-3 text-sm", className)}>
      {facts.map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="[overflow-wrap:anywhere]">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
