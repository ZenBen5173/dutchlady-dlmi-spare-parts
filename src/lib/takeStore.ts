import { isOnShelf, type Box, type TakePart, type TakeStore } from "./boxes";
import { identify } from "./snap";
import { supabaseBrowser } from "./supabase/client";

const PART = "id, code, description, qty_on_hand, qty_unknown, unit, bin, machine_id, station_id, image_path, is_critical";
const BOX = "id, part_id, received_on, qty_in, qty_left, source";

/** True when the database does not have the boxes yet (migration 0020 not run). */
const noBoxes = (e: { code?: string } | null) => !!e && ["PGRST202", "PGRST205", "42P01"].includes(e.code ?? "");

async function partsById(ids: number[]): Promise<TakePart[]> {
  if (!ids.length) return [];
  const { data, error } = await supabaseBrowser().from("parts").select(PART).in("id", ids);
  if (error) throw error;
  const byId = new Map((data as TakePart[]).map((p) => [p.id, p]));
  return ids.map((id) => byId.get(id)).filter((p): p is TakePart => !!p);
}

export const liveTakeStore: TakeStore = {
  async search(q) {
    const { data, error } = await supabaseBrowser().rpc("search_parts_fuzzy", { q, lim: 8 });
    if (error) throw error;
    return partsById(((data ?? []) as { id: number }[]).map((p) => p.id));
  },
  async identify(photo, onProgress) {
    return partsById((await identify(photo, onProgress)).map((p) => p.id));
  },
  part: async (id) => (await partsById([id]))[0] ?? null,
  async onShelf(bin) {
    const { data, error } = await supabaseBrowser().from("parts").select(PART).eq("active", true).ilike("bin", `%${bin}%`).order("description").limit(100);
    if (error) throw error;
    // "A1-1" also matches "A1-14"
    return (data as TakePart[]).filter((p) => isOnShelf(p.bin, bin));
  },
  async boxes(partId) {
    const { data, error } = await supabaseBrowser().from("part_boxes").select(BOX).eq("part_id", partId).gt("qty_left", 0);
    if (noBoxes(error)) return null;
    if (error) throw error;
    return data as Box[];
  },
  async box(id) {
    const { data, error } = await supabaseBrowser().from("part_boxes").select(BOX).eq("id", id).maybeSingle();
    if (noBoxes(error)) return null;
    if (error) throw error;
    return data as Box | null;
  },
  async lockedBy(partId) {
    const { data, error } = await supabaseBrowser().rpc("part_count_lock", { p_part_id: partId });
    if (error) throw error;
    return data as number | null;
  },
  async take({ part, boxId, qty, machineId, stationId, reason, note }) {
    const sb = supabaseBrowser();
    const what = { p_part_id: part.id, p_qty: qty, p_machine_id: machineId, p_station_id: stationId, p_reason: reason, p_note: note || null };
    const { error } =
      boxId === null ? await sb.rpc("record_movement", { ...what, p_type: "take" }) : await sb.rpc("take_from_box", { ...what, p_box_id: boxId });
    if (error) throw error;
  },
  // a return, so History keeps both lines
  async undo({ part, qty, machineId, stationId }) {
    const { error } = await supabaseBrowser().rpc("record_movement", {
      p_part_id: part.id, p_type: "return", p_qty: qty, p_machine_id: machineId, p_station_id: stationId, p_reason: null, p_note: "Undo: taken by mistake",
    });
    if (error) throw error;
  },
};
