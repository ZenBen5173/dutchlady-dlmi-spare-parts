"use client";
import { useMemo, useState } from "react";
import { Box } from "lucide-react";
import type { Looks } from "./scene";
import { StoreView } from "./StoreView";
import { Modal } from "@/components/ui";
import { buildRoom, spotsOf } from "@/lib/storeRoom";

/** "Show in 3D": the room with this part's bin in front. Nothing when its bin is not a place on a rack. */
export function ShelfMap({ bin }: { bin: string | null }) {
  const [open, setOpen] = useState(false);
  const spots = useMemo(() => spotsOf(bin), [bin]);
  const room = useMemo(() => buildRoom(spots), [spots]);
  const looks = useMemo<Looks>(() => new Map(room.spots.map((s) => [s.code, { status: "ok", share: 0 }])), [room]);
  if (!spots.length) return null;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="btn-secondary mt-3 h-11">
        <Box className="size-4" /> Show in 3D
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={`Shelf ${spots.join(" or ")}`} wide>
        <StoreView room={room} looks={looks} chosen={spots} className="h-[56svh] rounded-xl" />
      </Modal>
    </>
  );
}
