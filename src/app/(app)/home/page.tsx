"use client";
import { AttentionList } from "@/components/home/AttentionList";
import { CommandBar } from "@/components/home/CommandBar";
import { Greeting } from "@/components/home/Greeting";
import { NumberCards } from "@/components/home/NumberCards";
import { useHomeWork } from "@/components/home/useHomeWork";
import { useStockKpis } from "@/components/stock/StockDonuts";
import { useMachineRisk } from "@/lib/useMachineRisk";

/** What needs action today. The full view is in Reports. */
export default function HomePage() {
  const stock = useStockKpis();
  const work = useHomeWork();
  const { risk } = useMachineRisk();
  return (
    <div className="mx-auto max-w-4xl pt-8 md:pt-[8vh]">
      <Greeting />
      <div className="mt-8 space-y-6 md:mt-10">
        <CommandBar />
        <AttentionList stock={stock} work={work} risk={risk} />
        <NumberCards stock={stock} work={work} />
      </div>
    </div>
  );
}
