export type Role = "technician" | "storekeeper" | "buyer" | "admin";
export type StockStatus = "out" | "risk" | "ok" | "unknown";
export type TaskStatus = "alerted" | "registered_in_sap" | "ordered" | "received" | "cancelled";
export type MovementType = "take" | "return" | "receive" | "count_adjust" | "import";

export interface Profile {
  id: string;
  username: string;
  full_name: string;
  role: Role;
  active: boolean;
  /** Contact email for password resets and notices (not the sign-in name). Added in migration 0013. */
  email: string | null;
  /** What the home page calls them. Added in migration 0016, so it can be missing. */
  nickname?: string | null;
  created_at: string;
}

export interface Machine {
  id: number;
  name: string;
  in_use: boolean;
}

export interface Station {
  id: number;
  machine_id: number | null;
  name: string;
}

export interface Supplier {
  id: number;
  name: string;
  contact_name: string | null;
  phone: string | null;
  email: string | null;
  lead_time_days: number;
  /** Shipping of one delivery in RM. 0 means nobody has filled it in. */
  shipping_cost?: number;
  notes: string | null;
  /** Missing until migration 0019 has been run. */
  logo_path?: string | null;
}

export interface Part {
  id: number;
  code: string;
  alt_codes: string;
  description: string | null;
  category: string | null;
  brand: string | null;
  standard: string | null;
  size: string | null;
  qty_on_hand: number;
  qty_unknown: boolean;
  unit: string;
  bin: string | null;
  machine_id: number | null;
  station_id: number | null;
  image_path: string | null;
  /** The photo shows the same type and size of part, not this exact part number. Missing until migration 0019 has been run. */
  image_is_typical?: boolean;
  supplier_id: number | null;
  is_critical: boolean;
  is_food_contact: boolean;
  sourcing: "oem_only" | "equivalent_ok" | "generic_ok";
  threshold: number;
  restock_qty: number;
  reorder_point: number | null;
  lead_time_days: number | null;
  unit_price: number | null;
  /** True when `unit_price` is a guess rather than a price from a seller. */
  price_estimated?: boolean;
  warranty_months: number | null;
  shelf_life_months: number | null;
  stock_status: StockStatus;
  updated_at: string;
}

export interface Movement {
  id: number;
  part_id: number;
  user_id: string | null;
  actor_name: string | null;
  type: MovementType;
  qty: number;
  balance_after: number;
  machine_id: number | null;
  station_id: number | null;
  reason: string | null;
  note: string | null;
  status: "pending" | "complete";
  source: string;
  created_at: string;
}

export interface RestockTask {
  id: number;
  part_id: number;
  status: TaskStatus;
  trigger_qty: number;
  po_number: string | null;
  notes: string | null;
  created_at: string;
  registered_at: string | null;
  ordered_at: string | null;
  received_at: string | null;
  received_qty: number | null;
}

export interface Notification {
  id: number;
  kind: string;
  title: string;
  body: string | null;
  link: string | null;
  read_at: string | null;
  created_at: string;
}

export interface PartRisk {
  part_id: number;
  code: string;
  description: string | null;
  qty_on_hand: number;
  stock_status: StockStatus;
  is_critical: boolean;
  machine_id: number | null;
  bin: string | null;
  lead_time_days: number;
  events: number;
  total_out: number;
  out_90d: number;
  first_out: string | null;
  last_out: string | null;
  daily_rate: number;
  days_of_cover: number | null;
  runout_date: string | null;
  suggested_reorder_point: number;
  risk_level: "out" | "high" | "medium" | "low" | "unknown";
}

export const ROLE_LABEL: Record<Role, string> = {
  technician: "Technician",
  storekeeper: "Storekeeper",
  buyer: "Buyer",
  admin: "Admin",
};
