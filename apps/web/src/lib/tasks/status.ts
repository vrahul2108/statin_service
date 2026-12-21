import type { BoardStatus, TaskStatus } from "@statin/types";

/** The board columns, in order. */
export const BOARD_COLUMNS: { status: BoardStatus; label: string }[] = [
  { status: "pending", label: "To do" },
  { status: "in_progress", label: "In progress" },
  { status: "on_hold", label: "On hold" },
  { status: "in_review", label: "Review" },
  { status: "completed", label: "Done" },
];

export const STATUS_LABEL: Record<TaskStatus, string> = {
  pending: "To do",
  in_progress: "In progress",
  on_hold: "On hold",
  in_review: "Review",
  completed: "Done",
  cancelled: "Cancelled",
};

/** Badge colours per status. */
export const STATUS_STYLE: Record<TaskStatus, string> = {
  pending: "bg-slate-100 text-slate-700 ring-slate-200",
  in_progress: "bg-indigo-50 text-cobalt ring-indigo-200",
  on_hold: "bg-amber-50 text-amber-700 ring-amber-200",
  in_review: "bg-sky-50 text-sky-700 ring-sky-200",
  completed: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  cancelled: "bg-rose-50 text-rose-700 ring-rose-200",
};

/** Which board column a task sits in (cancelled tasks are not on the board). */
export function boardColumn(status: TaskStatus): BoardStatus | null {
  if (status === "cancelled") return null;
  return status;
}

export function isClosedStatus(status: TaskStatus) {
  return status === "completed" || status === "cancelled";
}

export function statusLabel(value: string | undefined) {
  return value && value in STATUS_LABEL ? STATUS_LABEL[value as TaskStatus] : value ?? "";
}
