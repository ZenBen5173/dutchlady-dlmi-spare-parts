"use client";
import { useState } from "react";
import { motion } from "motion/react";
import { SopShelf } from "./SopShelf";
import { StoreModel } from "./StoreModel";
import { TOPICS } from "@/lib/training/course";
import { stepsOf, useProgress } from "@/lib/training/progress";
import { sopsOf, type Procedure } from "@/lib/training/sop";
import { tween } from "@/lib/motion";

const READY = TOPICS.filter((t) => !t.soon);

/** Training in one place: the store with its topics, and under it the written procedures that go with them. */
export function Course({ base, who, sops }: { base: string; who: string; sops: Procedure[] | null }) {
  const { of } = useProgress(who);
  const [picked, setPicked] = useState<number>();
  // the topic to do now, until someone picks another one
  const at = picked ?? Math.max(0, READY.findIndex((t) => stepsOf(t, of(t.id)).next));
  const passed = READY.filter((t) => !stepsOf(t, of(t.id)).next).length;
  return (
    <div>
      <div className="mb-4 flex items-baseline gap-3">
        <h1 className="page-title">Training</h1>
        <span className="text-muted-foreground tabular-nums">
          {passed} of {READY.length} passed
        </span>
      </div>
      <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={tween("slow")}>
        <StoreModel topics={READY} at={at} onPick={setPicked} of={of} base={base} />
      </motion.div>
      <SopShelf rows={sops} base={base} lit={sopsOf(READY[at].id)} />
    </div>
  );
}
