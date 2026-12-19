import type { TaskStatus } from "./types";

export const TASK_LABEL: Record<TaskStatus, string> = {
  alerted: "Alerted",
  // kept only for old rows created before SAP was dropped — shown as "Alerted"
  registered_in_sap: "Alerted",
  ordered: "Ordered",
  received: "Received",
  cancelled: "Cancelled",
};

// The live restock flow (no SAP step): raise an alert → order it → receive it.
export const TASK_FLOW: TaskStatus[] = ["alerted", "ordered", "received"];

export const TASK_STYLE: Record<TaskStatus, string> = {
  alerted: "bg-red-100 text-red-800 ring-red-200",
  // old rows: show with the same style as "Alerted"
  registered_in_sap: "bg-red-100 text-red-800 ring-red-200",
  ordered: "bg-sky-100 text-sky-800 ring-sky-200",
  received: "bg-emerald-100 text-emerald-800 ring-emerald-200",
  cancelled: "bg-slate-100 text-slate-600 ring-slate-200",
};
