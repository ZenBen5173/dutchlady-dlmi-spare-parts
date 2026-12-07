import type { TaskStatus } from "./types";

export const TASK_LABEL: Record<TaskStatus, string> = {
  alerted: "Alerted",
  registered_in_sap: "Registered in SAP",
  ordered: "Ordered",
  received: "Received",
  cancelled: "Cancelled",
};

export const TASK_FLOW: TaskStatus[] = ["alerted", "registered_in_sap", "ordered", "received"];

export const TASK_STYLE: Record<TaskStatus, string> = {
  alerted: "bg-red-100 text-red-800 ring-red-200",
  registered_in_sap: "bg-amber-100 text-amber-800 ring-amber-200",
  ordered: "bg-sky-100 text-sky-800 ring-sky-200",
  received: "bg-emerald-100 text-emerald-800 ring-emerald-200",
  cancelled: "bg-slate-100 text-slate-600 ring-slate-200",
};
