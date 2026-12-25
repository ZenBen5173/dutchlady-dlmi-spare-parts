"use client";
import { useState, type ReactNode } from "react";
import { ArrowLeft, CalendarClock, Check, ChevronRight, ClipboardList, MapPin, PackageSearch, Truck } from "lucide-react";
import { motion } from "motion/react";
import { Device, pickClass, saveClass, Stepper } from "../Device";
import { ASSUMED } from "@/lib/downtime";
import { bearing } from "@/lib/training/pick";
import { grade } from "@/lib/scorecard";
import { bestPlan, BORROW, dayName, days, due, inSystem, MACHINE, OTHER, rm, spent, stopCost, SUPPLIERS, type Act, type Run, type Scenario } from "@/lib/training/late";
import type { Live } from "./stage";
import type { Step } from "@/lib/training/sim";
import { cn } from "@/lib/utils";

type Way = "wait" | "express" | "second" | "cheap" | "zz" | "borrow";
type Page = "home" | "part" | "cover" | "order" | Way;
/** Orders on time, of the last ones. Invented, like the scores. */
const ON_TIME = { late: "9 of 13", second: "15 of 16", cheap: "3 of 9", zz: "11 of 13" } as const;

/** The storekeeper's handheld: the part and its count, the ways to cover the gap, and the late order. */
export function Handheld({ s, run, step, here, live, onAct, className }: { s: Scenario; run: Run; /** the days are running */ live: Live | null; /** guided run: the next step */ step: Step | null; /** the step is done on this screen */ here: boolean; onAct: (a: Act) => void; className?: string }) {
  const [page, setPage] = useState<Page>("home");
  const [qty, setQty] = useState(1);
  const [count, setCount] = useState(0);
  const { plan } = run;
  const part = bearing(s.code);
  const go = (p: Page) => {
    setQty(1);
    setPage(p);
    if (p === "part") onAct({ do: "sawPart" });
  };
  const ways: { id: Way; name: string; sub: string; on: boolean }[] = [
    { id: "wait", name: "Wait", sub: `${s.order}, ${run.readMail ? dayName(s, s.arrives) : "new date in the email"}`, on: run.wait },
    { id: "express", name: "Pay for express", sub: `${dayName(s, s.expressDay)}, ${rm(ASSUMED.express_fee)}`, on: plan.express },
    { id: "second", name: SUPPLIERS.second.name, sub: `${dayName(s, s.second.day)}, ${rm(s.second.price)} each`, on: plan.second > 0 },
    { id: "cheap", name: SUPPLIERS.cheap.name, sub: `${dayName(s, s.cheap.day)}, ${rm(s.cheap.price)} each`, on: plan.cheap > 0 },
    { id: "zz", name: SUPPLIERS.zz.name, sub: `${dayName(s, s.zz.day)}, ${rm(s.zz.price)} each`, on: plan.zz > 0 },
    { id: "borrow", name: `Borrow from the ${OTHER}`, sub: "Today, free", on: plan.borrow },
  ];
  const way = ways.find((w) => w.id === page);

  const Back = ({ to, label }: { to: Page; label: string }) => (
    <button type="button" onClick={() => go(to)} className="-ml-1 flex min-h-8 items-center gap-1 rounded-md px-1 text-[#60646c] hover:text-[#1c2024]">
      <ArrowLeft className="size-4" /> {label}
    </button>
  );
  const Order = ({ id, price, fee = 0 }: { id: "second" | "cheap" | "zz"; price: number; fee?: number }) =>
    plan[id] ? (
      <Placed text={`${plan[id]} pcs ordered`} onCancel={() => onAct({ do: "plan", change: { [id]: 0 } })} />
    ) : (
      <>
        <div className="mt-3 flex items-center justify-between gap-2">
          <span className="font-medium">How many</span>
          <Stepper value={qty} min={1} max={10} onChange={setQty} />
        </div>
        <button type="button" className={saveClass} onClick={() => onAct({ do: "plan", change: { [id]: qty } })}>
          Order for {rm(qty * price + fee)}
        </button>
      </>
    );

  if (live) return <Device screen="live" className={className}><Running s={s} run={run} live={live} /></Device>;
  return (
    <Device screen={page} className={className}>
      {step && (
        <div className={cn("mb-3 rounded-lg px-3 py-2.5", here ? "bg-[#edf2fe] text-[#1c2024]" : "bg-[#123a6b] text-white")}>
          {!here && <p className="text-xs text-white/85">Do this first</p>}
          <p className="font-semibold">{step.title}</p>
          <p className={here ? "text-[#3b4148]" : "text-white/90"}>{step.hint}</p>
        </div>
      )}

      {page === "home" && (
        <>
          <p className="px-1 text-xs text-[#60646c]">{dayName(s, 0)}, 8 am</p>
          <ul className="mt-2 grid gap-2">
            <Item icon={PackageSearch} name="The part" sub={`Bearing ${s.code}`} done={run.counted !== null} onClick={() => go("part")} />
            <Item icon={Truck} name="Cover the gap" sub={plan.express || plan.second || plan.cheap || plan.zz || plan.borrow ? `Spent ${rm(spent(s, plan))}` : run.wait ? "You chose to wait" : "Ways to get bearings"} done={ways.some((w) => w.on)} onClick={() => go("cover")} />
            <Item icon={ClipboardList} name={`Order ${s.order}`} sub={`${SUPPLIERS.late.name}, ${s.ordered} pcs`} done={!!run.record && run.followUp !== null} onClick={() => go("order")} />
          </ul>
        </>
      )}

      {page === "part" && (
        <>
          <Back to="home" label="Home" />
          <p className="mt-1 text-lg font-semibold">{s.code}</p>
          <p className="text-[#60646c]">
            {part.bore} x {part.outer} x {part.width} mm, rubber seals
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2 text-center">
            <Tile label="Shelf" icon={<MapPin className="size-3.5" />}>{part.bin}</Tile>
            <Tile label="In the system">{inSystem(s)}</Tile>
          </div>
          <p className="mt-3 font-medium">
            The {MACHINE} uses 1 every {days(s.every)}
          </p>
          <ul className="mt-1 text-[#60646c]">
            {[0, 1, 2].map((n) => (
              <li key={n} className="flex justify-between border-b border-[#ececf0] py-1.5">
                <span>{n ? dayName(s, -n * s.every) : "Next one"}</span>
                <span className="tabular-nums">{n ? "1 taken" : "Today"}</span>
              </li>
            ))}
          </ul>
          <div className="mt-3 rounded-xl border border-[#d9d9e0] p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium">Good ones you counted</span>
              <Stepper value={count} max={20} onChange={setCount} />
            </div>
            <button type="button" className={saveClass} disabled={run.counted === count} onClick={() => onAct({ do: "count", pcs: count })}>
              {run.counted === count ? "Saved" : "Save count"}
            </button>
          </div>
        </>
      )}

      {page === "cover" && (
        <>
          <Back to="home" label="Home" />
          <p className="mt-1 text-lg font-semibold">Cover the gap</p>
          <ul className="mt-2 grid gap-1.5">
            {ways.map((w) => (
              <li key={w.id}>
                <button type="button" onClick={() => go(w.id)} className={cn("flex min-h-12 w-full items-center gap-2 rounded-lg border px-3 py-1.5 text-left transition-colors hover:border-[#3e63dd]", w.on ? "border-[#2a7e3b] bg-[#e9f6e9]" : "border-[#d9d9e0]")}>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{w.name}</span>
                    <span className="block text-xs text-[#60646c] tabular-nums">{w.sub}</span>
                  </span>
                  {w.on ? <Check className="size-4 text-[#2a7e3b]" /> : <ChevronRight className="size-4 text-[#80838d]" />}
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-3 flex justify-between border-t border-[#ececf0] pt-2 font-medium">
            <span>Spent</span>
            <span className="tabular-nums">{rm(spent(s, plan))}</span>
          </p>
        </>
      )}

      {way && (
        <>
          <Back to="cover" label="Cover the gap" />
          <p className="mt-1 text-lg font-semibold">{way.name}</p>
          {way.id === "wait" && (
            <>
              <Facts rows={[["Part", s.code], ["Arrives", run.readMail ? dayName(s, s.arrives) : "Read the email"], ["Cost", rm(0)]]} />
              <p className="mt-3 text-[#60646c]">Right when the stock lasts until the delivery.</p>
              {run.wait ? <Placed text="You wait for the delivery" /> : (
                <button type="button" className={saveClass} onClick={() => onAct({ do: "wait" })}>Wait, order nothing</button>
              )}
            </>
          )}
          {way.id === "express" && (
            <>
              <Facts rows={[["Part", s.code], ["Supplier", SUPPLIERS.late.name], ["Arrives", dayName(s, s.expressDay)], ["Cost", rm(ASSUMED.express_fee)]]} />
              <p className="mt-3 text-[#60646c]">The whole late order, {s.ordered} pcs, by courier.</p>
              {plan.express ? <Placed text="Express is ordered" onCancel={() => onAct({ do: "plan", change: { express: false } })} /> : (
                <button type="button" className={saveClass} onClick={() => onAct({ do: "plan", change: { express: true } })}>Pay {rm(ASSUMED.express_fee)}</button>
              )}
            </>
          )}
          {way.id === "second" && (
            <>
              <Facts score="second" rows={[["Part", s.code], ["Arrives", dayName(s, s.second.day)], ["Price", `${rm(s.second.price)} each + ${rm(s.second.fee)}`]]} />
              <Order id="second" price={s.second.price} fee={s.second.fee} />
            </>
          )}
          {way.id === "cheap" && (
            <>
              <Facts score="cheap" rows={[["Part", s.code], ["Promised", dayName(s, s.cheap.day)], ["Price", `${rm(s.cheap.price)} each`]]} />
              <Order id="cheap" price={s.cheap.price} />
            </>
          )}
          {way.id === "zz" && (
            <>
              <Facts score="zz" rows={[["Part", s.twin], ["Arrives", dayName(s, s.zz.day)], ["Price", `${rm(s.zz.price)} each`]]} />
              <p className="mt-3 rounded-lg bg-[#f0f0f3] px-3 py-2">&ldquo;Same size as {s.code}. Looks the same and fits.&rdquo;</p>
              <Order id="zz" price={s.zz.price} />
            </>
          )}
          {way.id === "borrow" && (
            <>
              <Facts rows={[["Part", s.code], ["Pieces", `${BORROW}, kept for that machine`], ["It needs them", dayName(s, s.otherDay)], ["Cost", rm(0)]]} />
              {plan.borrow ? <Placed text={`${BORROW} pcs borrowed`} onCancel={() => onAct({ do: "plan", change: { borrow: false } })} /> : (
                <button type="button" className={saveClass} onClick={() => onAct({ do: "plan", change: { borrow: true } })}>Take the {BORROW} pcs</button>
              )}
            </>
          )}
        </>
      )}

      {page === "order" && <LateOrder s={s} run={run} onAct={onAct} back={<Back to="home" label="Home" />} />}
    </Device>
  );
}

/** While the days run: what is left, and the money spent next to the money lost, drawn to the same scale. */
function Running({ s, run, live }: { s: Scenario; run: Run; live: Live }) {
  const paid = spent(s, run.plan);
  const { stop } = live;
  const max = stop ? stop.cost : stopCost(s);
  const bars: { name: string; value: number; color: string }[] = stop
    ? [{ name: live.over ? "This stop cost" : "Lost so far", value: live.lost, color: "bg-[#ce2c31]" }, { name: "Would have been enough", value: spent(s, bestPlan(s)), color: "bg-[#2a7e3b]" }]
    : live.over
      ? [{ name: "You spent", value: paid, color: "bg-[#2a7e3b]" }, { name: "A stop would have cost", value: max, color: "bg-[#ce2c31]" }]
      : [];
  return (
    <div role="status">
      <p className="text-xs text-[#60646c]">{stop ? stop.machine : MACHINE}</p>
      <p className={cn("text-lg font-semibold", stop && !live.over ? "text-[#ce2c31]" : "text-[#2a7e3b]")}>{stop && !live.over ? "Stopped" : "Running"}</p>
      <div className="mt-3 grid grid-cols-2 gap-2 text-center">
        <Tile label="Date">{dayName(s, live.day).slice(4)}</Tile>
        <Tile label={stop ? "Hours stopped" : "Bearings left"}>{stop ? live.hours : live.left}</Tile>
      </div>
      {bars.length > 0 && (
        <ul className="mt-5 grid gap-4">
          {bars.map((b) => (
            <li key={b.name}>
              <p className="text-[#60646c]">{b.name}</p>
              <p className="text-2xl font-semibold tabular-nums">{rm(b.value)}</p>
              <span className="mt-1.5 block h-4 overflow-hidden rounded bg-[#f0f0f3]">
                <span className={cn("block h-full rounded transition-[width] duration-300", b.color)} style={{ width: `${Math.max(b.value ? 0.6 : 0, (b.value / max) * 100)}%` }} />
              </span>
            </li>
          ))}
        </ul>
      )}
      {!bars.length && paid > 0 && (
        <p className="mt-4 flex justify-between border-t border-[#ececf0] pt-2 font-medium">
          <span>Spent</span>
          <span className="tabular-nums">{rm(paid)}</span>
        </p>
      )}
    </div>
  );
}

function Item({ icon: Icon, name, sub, done, onClick }: { icon: React.ElementType; name: string; sub: string; done: boolean; onClick: () => void }) {
  return (
    <li>
      <button type="button" onClick={onClick} className="group flex min-h-14 w-full items-center gap-3 rounded-xl border border-[#d9d9e0] px-3 py-2 text-left transition-colors hover:border-[#3e63dd] active:bg-[#edf2fe]">
        <span className={cn("grid size-9 shrink-0 place-items-center rounded-lg text-white transition-transform group-hover:scale-105", done ? "bg-[#2a7e3b]" : "bg-[#123a6b]")}>{done ? <Check className="size-5" /> : <Icon className="size-5" />}</span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">{name}</span>
          <span className="block truncate text-xs text-[#60646c]">{sub}</span>
        </span>
        <ChevronRight className="size-4 text-[#80838d] transition-transform group-hover:translate-x-0.5" />
      </button>
    </li>
  );
}
function Tile({ label, icon, children }: { label: string; icon?: ReactNode; children: ReactNode }) {
  return (
    <div className="rounded-xl bg-[#123a6b] p-2 text-white">
      <p className="flex items-center justify-center gap-1 text-xs text-white/85">
        {icon} {label}
      </p>
      <p className="text-2xl font-semibold tabular-nums">{children}</p>
    </div>
  );
}
function Facts({ rows, score }: { rows: [string, string][]; score?: "second" | "cheap" | "zz" }) {
  const g = score && grade(SUPPLIERS[score].score);
  return (
    <dl className="mt-2">
      {rows.map(([a, b]) => (
        <div key={a} className="flex justify-between gap-3 border-b border-[#ececf0] py-2">
          <dt className="text-[#60646c]">{a}</dt>
          <dd className="text-right font-semibold tabular-nums">{b}</dd>
        </div>
      ))}
      {score && g && (
        <>
          <div className="flex items-center justify-between gap-3 border-b border-[#ececf0] py-2">
            <dt className="text-[#60646c]">Supplier score</dt>
            <dd className={cn("rounded-md px-2 py-0.5 font-semibold tabular-nums", g.tone === "green" ? "bg-[#daf1db] text-[#203c25]" : g.tone === "amber" ? "bg-[#ffee9c] text-[#4f3422]" : "bg-[#ffdbdc] text-[#641723]")}>
              {SUPPLIERS[score].score} {g.label}
            </dd>
          </div>
          <div className="flex justify-between gap-3 border-b border-[#ececf0] py-2">
            <dt className="text-[#60646c]">Orders on time</dt>
            <dd className="font-semibold tabular-nums">{ON_TIME[score]}</dd>
          </div>
        </>
      )}
    </dl>
  );
}
function Placed({ text, onCancel, cancel = "Cancel" }: { text: string; onCancel?: () => void; cancel?: string }) {
  return (
    <div className="mt-3 flex items-center gap-2 rounded-lg bg-[#e9f6e9] px-3 py-1.5 text-[#203c25]" role="status">
      <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 320, damping: 18 }} className="grid size-6 shrink-0 place-items-center rounded-full bg-[#2a7e3b] text-white">
        <Check className="size-4" />
      </motion.span>
      <span className="flex min-h-9 flex-1 items-center font-medium">{text}</span>
      {onCancel && (
        <button type="button" onClick={onCancel} className="min-h-9 rounded-md px-2 font-medium underline underline-offset-2 hover:text-[#641723]">
          {cancel}
        </button>
      )}
    </div>
  );
}

/** The late order: write the delay down, and choose when to call again. */
function LateOrder({ s, run, onAct, back }: { s: Scenario; run: Run; onAct: (a: Act) => void; back: ReactNode }) {
  const [how, setHow] = useState<"kept" | "changed" | null>(run.record);
  const [again, setAgain] = useState(false);
  const by = due(s, run.plan);
  const picks = [...new Set([Math.max(1, by - 2), by, s.arrives, s.arrives + 2])].sort((a, b) => a - b);
  return (
    <>
      {back}
      <p className="mt-1 text-lg font-semibold">{s.order}</p>
      <dl>
        {[["Supplier", SUPPLIERS.late.name], ["Items", `${s.ordered} x ${s.code}`], ["Promised", dayName(s, run.record === "changed" ? s.arrives : s.promised)], ...(run.record === "kept" ? [["New date", dayName(s, s.arrives)], ["Late", days(s.arrives - s.promised)]] : [])].map(([a, b]) => (
          <div key={a} className="flex justify-between gap-3 border-b border-[#ececf0] py-1.5">
            <dt className="text-[#60646c]">{a}</dt>
            <dd className={cn("text-right font-semibold tabular-nums", a === "Late" && "text-[#ce2c31]")}>{b}</dd>
          </div>
        ))}
      </dl>
      {!run.readMail ? (
        <p className="mt-3 rounded-lg bg-[#f0f0f3] px-3 py-2.5">The new date is in the supplier&apos;s email, on the computer.</p>
      ) : run.record && !again ? (
        <Placed text="Delay recorded" cancel="Change" onCancel={() => setAgain(true)} />
      ) : (
        <fieldset className="mt-3">
          <legend className="mb-1.5 font-medium">Record the delay</legend>
          <div className="grid gap-1.5">
            <button type="button" aria-pressed={how === "changed"} className={cn(pickClass(how === "changed"), "py-2")} onClick={() => setHow("changed")}>
              Change the promised date to {dayName(s, s.arrives)}
            </button>
            <button type="button" aria-pressed={how === "kept"} className={cn(pickClass(how === "kept"), "py-2")} onClick={() => setHow("kept")}>
              Keep {dayName(s, s.promised)} and add {dayName(s, s.arrives)} as the new date
            </button>
          </div>
          <button type="button" className={saveClass} disabled={!how} onClick={() => {
            if (how) onAct({ do: "record", how });
            setAgain(false);
          }}>
            Save
          </button>
        </fieldset>
      )}
      <fieldset className="mt-4">
        <legend className="mb-1.5 flex items-center gap-1.5 font-medium">
          <CalendarClock className="size-4 text-[#60646c]" /> Call the supplier again on
        </legend>
        <div className="grid grid-cols-2 gap-1.5">
          {picks.map((d) => (
            <button key={d} type="button" aria-pressed={run.followUp === d} className={cn(pickClass(run.followUp === d), "min-h-11 tabular-nums")} onClick={() => onAct({ do: "followUp", day: d })}>
              {dayName(s, d)}
            </button>
          ))}
        </div>
      </fieldset>
    </>
  );
}
