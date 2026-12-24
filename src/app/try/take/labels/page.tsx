"use client";
import { useEffect, useState } from "react";
import { Labels, type Label } from "@/components/take/Labels";
import { boxRef, boxUrl } from "@/lib/boxes";
import { createSampleTakeStore } from "@/lib/takeStore.sample";
import { fmtDate } from "@/lib/utils";

/** What the box labels look like on paper, with the practice's sample parts. */
export default function PracticeLabelsPage() {
  const [labels, setLabels] = useState<Label[]>([]);
  useEffect(() => {
    const store = createSampleTakeStore();
    Promise.all(
      store.allBoxes().map(async (b) => {
        const p = (await store.part(b.part_id))!;
        return { key: String(b.id), url: boxUrl(`${window.location.origin}/try`, b.id), code: boxRef(b.id), lines: [p.description!, `Shelf ${p.bin}`, b.received_on ? `Arrived ${fmtDate(b.received_on)}` : "Opening stock"] };
      }),
    ).then(setLabels);
  }, []);
  return (
    <main className="mx-auto max-w-4xl px-4 py-6">
      <Labels title="Practice box labels" labels={labels} />
    </main>
  );
}
