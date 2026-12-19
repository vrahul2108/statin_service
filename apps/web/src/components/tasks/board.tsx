"use client";

import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  pointerWithin,
  PointerSensor,
  rectIntersection,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import type { BoardStatus, TaskRecord, TeamMemberRecord } from "@statin/types";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useOptimistic, useRef, useState, useTransition, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { moveTask, toggleChecklistItem } from "@/app/tasks/actions";
import { Avatar } from "@/components/tasks/avatar";
import { DeadlineBadge, LocalTime } from "@/components/tasks/local-time";
import { TaskForm } from "@/components/tasks/task-form";
import { BOARD_COLUMNS, boardColumn } from "@/lib/tasks/status";

const REFRESH_MS = 5_000;
const CHECKLIST_PREVIEW = 5;

type Row = { member: TeamMemberRecord; droppable: boolean };

type Change =
  | { type: "move"; id: string; status: BoardStatus; assignee: TeamMemberRecord }
  | { type: "toggle"; id: string; itemId: string; done: boolean };

function applyChange(tasks: TaskRecord[], change: Change): TaskRecord[] {
  return tasks.map((task) => {
    if (task.id !== change.id) return task;
    if (change.type === "move") return { ...task, status: change.status, assignee: change.assignee };
    return {
      ...task,
      checklist: task.checklist.map((item) => (item.id === change.itemId ? { ...item, done: change.done } : item)),
    };
  });
}

/** Drop where the pointer is; fall back to overlap for keyboard dragging. */
const dropTarget: CollisionDetection = (args) => {
  const underPointer = pointerWithin(args);
  return underPointer.length > 0 ? underPointer : rectIntersection(args);
};

const cellId = (memberId: string, status: BoardStatus) => `${memberId}::${status}`;

const COLUMN_TONE: Record<BoardStatus, string> = {
  pending: "bg-slate-400",
  in_progress: "bg-cobalt",
  in_review: "bg-sky-500",
  completed: "bg-emerald-500",
};

/**
 * The team board: one row per member, one column per stage. Everyone signed
 * in sees the same board; it refreshes every few seconds so changes made by
 * others show up without reloading.
 */
export function TaskBoard({
  tasks,
  members,
  completedThisWeek,
}: {
  tasks: TaskRecord[];
  members: TeamMemberRecord[];
  completedThisWeek: number;
}) {
  const router = useRouter();
  const [optimistic, applyOptimistic] = useOptimistic(tasks, applyChange);
  const [, startTransition] = useTransition();
  const [activeId, setActiveId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<{ key: number; assigneeId?: string } | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  // Pause live refresh while dragging or adding a task.
  const paused = activeId !== null || dialog !== null;

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 6 } }),
    useSensor(KeyboardSensor),
  );

  // Live board: pick up changes made by others.
  useEffect(() => {
    if (paused) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [router, paused]);

  useEffect(() => {
    if (!dialog) return;
    const element = dialogRef.current;
    if (element && !element.open) element.showModal();
  }, [dialog]);

  useEffect(() => {
    if (!error) return;
    const timer = setTimeout(() => setError(null), 5000);
    return () => clearTimeout(timer);
  }, [error]);

  // Rows: active members, then anyone inactive who still has tasks on the board.
  const rows: Row[] = members.map((member) => ({ member, droppable: true }));
  for (const task of optimistic) {
    if (!rows.some((row) => row.member.id === task.assignee.id)) rows.push({ member: task.assignee, droppable: false });
  }

  const inCell = (memberId: string, status: BoardStatus) =>
    optimistic.filter((task) => task.assignee.id === memberId && boardColumn(task.status) === status);
  const columnCount = (status: BoardStatus) => optimistic.filter((task) => boardColumn(task.status) === status).length;
  const activeTask = optimistic.find((task) => task.id === activeId) ?? null;

  function onDragStart(event: DragStartEvent) {
    setActiveId(String(event.active.id));
  }

  function onDragEnd(event: DragEndEvent) {
    setActiveId(null);
    const task = optimistic.find((item) => item.id === event.active.id);
    const target = event.over?.data.current as { memberId: string; status: BoardStatus } | undefined;
    if (!task || !target) return;
    if (task.assignee.id === target.memberId && boardColumn(task.status) === target.status) return;
    const assignee = members.find((member) => member.id === target.memberId);
    if (!assignee) return;
    move(task, target.status, assignee);
  }

  function move(task: TaskRecord, status: BoardStatus, assignee: TeamMemberRecord) {
    startTransition(async () => {
      applyOptimistic({ type: "move", id: task.id, status, assignee });
      const result = await moveTask(task.id, status, assignee.id);
      if (result.error) setError(result.error);
    });
  }

  function toggle(task: TaskRecord, itemId: string, done: boolean) {
    startTransition(async () => {
      applyOptimistic({ type: "toggle", id: task.id, itemId, done });
      const result = await toggleChecklistItem(task.id, itemId, done);
      if (result.error) setError(result.error);
    });
  }

  function openDialog(assigneeId?: string) {
    setDialog({ key: Date.now(), assigneeId });
  }

  function closeDialog() {
    dialogRef.current?.close();
    setDialog(null);
  }

  const stats = [
    ...BOARD_COLUMNS.map((column) => ({
      label: column.status === "completed" ? "Done today" : column.label,
      value: columnCount(column.status),
      tone: COLUMN_TONE[column.status],
    })),
    { label: "Done this week", value: completedThisWeek, tone: "bg-emerald-700" },
  ];

  return (
    <div className="flex flex-1 flex-col">
      {/* Summary and actions */}
      <div className="flex flex-wrap items-center gap-3 px-4 pt-5 pb-4 sm:px-6">
        <dl className="flex flex-wrap gap-2">
          {stats.map((stat) => (
            <div key={stat.label} className="flex items-center gap-2 rounded-full border border-line bg-white py-1.5 pr-3.5 pl-3 text-sm">
              <span aria-hidden="true" className={`h-2 w-2 rounded-full ${stat.tone}`} />
              <dt className="text-mist">{stat.label}</dt>
              <dd className="font-semibold text-ink tabular-nums">{stat.value}</dd>
            </div>
          ))}
        </dl>
        <div className="ml-auto flex items-center gap-3">
          <span className="hidden items-center gap-1.5 text-xs text-mist sm:flex" title="The board refreshes every few seconds">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
            </span>
            Live
          </span>
          <Link href="/tasks/history" className="text-sm text-ink-soft hover:text-ink">
            Completed tasks
          </Link>
          <button
            type="button"
            onClick={() => openDialog()}
            disabled={members.length === 0}
            className="inline-flex h-10 items-center gap-1.5 rounded-full bg-cobalt px-4 text-sm font-medium text-white transition-colors hover:bg-cobalt-hover disabled:opacity-50"
          >
            <span aria-hidden="true" className="text-base leading-none">
              +
            </span>
            New task
          </button>
        </div>
      </div>

      {members.length === 0 ? (
        <div className="mx-4 rounded-3xl border border-dashed border-line bg-white px-6 py-16 text-center sm:mx-6">
          <p className="text-lg font-medium">Add your team first</p>
          <p className="mx-auto mt-2 max-w-sm text-sm text-mist">Each team member gets a row on this board.</p>
          <Link
            href="/tasks/team"
            className="mt-6 inline-flex h-10 items-center rounded-full bg-cobalt px-5 text-sm font-medium text-white hover:bg-cobalt-hover"
          >
            Add team members
          </Link>
        </div>
      ) : (
        <DndContext sensors={sensors} collisionDetection={dropTarget} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setActiveId(null)}>
          <div className="flex-1 overflow-x-auto px-4 pb-8 sm:px-6">
            <div
              role="table"
              aria-label="Task board"
              className="grid min-w-[1060px] gap-px overflow-hidden rounded-2xl border border-line bg-line"
              style={{ gridTemplateColumns: "200px repeat(4, minmax(0, 1fr))" } as CSSProperties}
            >
              {/* Column headers */}
              <div role="row" className="contents">
                <div role="columnheader" className="bg-paper-deep px-4 py-3 text-xs font-medium tracking-wide text-mist uppercase">
                  Team member
                </div>
                {BOARD_COLUMNS.map((column) => (
                  <div key={column.status} role="columnheader" className="flex items-center gap-2 bg-paper-deep px-4 py-3">
                    <span aria-hidden="true" className={`h-2 w-2 rounded-full ${COLUMN_TONE[column.status]}`} />
                    <span className="text-xs font-medium tracking-wide text-ink uppercase">{column.label}</span>
                    <span className="text-xs text-mist tabular-nums">{columnCount(column.status)}</span>
                    {column.status === "completed" ? <span className="ml-auto text-[11px] text-mist">last 24 h</span> : null}
                  </div>
                ))}
              </div>

              {rows.map(({ member, droppable }) => (
                <div key={member.id} role="row" className="contents">
                  <div role="rowheader" className="flex flex-col gap-3 bg-white px-4 py-4">
                    <div className="flex items-center gap-3">
                      <Avatar name={member.name} seed={member.username || member.id} />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-ink">{member.name}</p>
                        <p className="truncate text-xs text-mist">{droppable ? member.title || "Team member" : "Inactive"}</p>
                      </div>
                    </div>
                    <p className="text-xs text-mist tabular-nums">
                      {BOARD_COLUMNS.slice(0, 3)
                        .map((column) => `${inCell(member.id, column.status).length} ${column.label.toLowerCase()}`)
                        .join(" · ")}
                    </p>
                  </div>
                  {BOARD_COLUMNS.map((column) => (
                    <Cell
                      key={column.status}
                      memberId={member.id}
                      memberName={member.name}
                      status={column.status}
                      droppable={droppable}
                      onAdd={column.status === "pending" && droppable ? () => openDialog(member.id) : undefined}
                    >
                      {inCell(member.id, column.status).map((task) => (
                        <Card
                          key={task.id}
                          task={task}
                          dragging={task.id === activeId}
                          onToggle={(itemId, done) => toggle(task, itemId, done)}
                          onMove={(status) => {
                            const assignee = members.find((item) => item.id === task.assignee.id);
                            if (assignee) move(task, status, assignee);
                            else setError("Drag this task to an active team member first.");
                          }}
                        />
                      ))}
                    </Cell>
                  ))}
                </div>
              ))}
            </div>
          </div>

          <DragOverlay dropAnimation={null}>
            {activeTask ? <CardBody task={activeTask} overlay /> : null}
          </DragOverlay>
        </DndContext>
      )}

      {error ? (
        <div role="alert" className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-full bg-ink px-5 py-2.5 text-sm text-white shadow-lg">
          {error}
        </div>
      ) : null}

      {dialog ? (
        <dialog
          ref={dialogRef}
          onClose={() => setDialog(null)}
          onClick={(event) => {
            if (event.target === dialogRef.current) closeDialog();
          }}
          className="m-auto max-h-[calc(100dvh-2rem)] w-[min(32rem,calc(100vw-2rem))] overflow-y-auto rounded-3xl border border-line bg-white p-0 shadow-2xl [scrollbar-width:none] backdrop:bg-ink/40 backdrop:backdrop-blur-sm [&::-webkit-scrollbar]:hidden"
        >
          <div className="p-5 sm:p-6">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-medium">New task</h2>
              <button type="button" onClick={closeDialog} aria-label="Close" className="rounded-full p-1.5 text-mist hover:bg-paper hover:text-ink">
                <svg aria-hidden="true" viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
                  <path d="m4 4 8 8M12 4l-8 8" />
                </svg>
              </button>
            </div>
            <TaskForm key={dialog.key} members={members} defaultAssigneeId={dialog.assigneeId} onSaved={closeDialog} />
          </div>
        </dialog>
      ) : null}
    </div>
  );
}

function Cell({
  memberId,
  memberName,
  status,
  droppable,
  onAdd,
  children,
}: {
  memberId: string;
  memberName: string;
  status: BoardStatus;
  droppable: boolean;
  onAdd?: () => void;
  children: React.ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: cellId(memberId, status),
    data: { memberId, status },
    disabled: !droppable,
  });
  const label = BOARD_COLUMNS.find((column) => column.status === status)?.label ?? status;

  return (
    <div
      ref={setNodeRef}
      role="cell"
      aria-label={`${memberName}, ${label}`}
      className={`group/cell flex min-h-28 flex-col gap-2 p-2.5 transition-colors ${
        isOver ? "bg-cobalt/[0.07] ring-2 ring-cobalt/40 ring-inset" : status === "completed" ? "bg-paper/70" : "bg-white"
      }`}
    >
      {children}
      {onAdd ? (
        <button
          type="button"
          onClick={onAdd}
          className="mt-auto rounded-xl border border-dashed border-transparent px-2 py-1.5 text-left text-xs text-mist transition-colors group-hover/cell:border-line hover:!border-cobalt/40 hover:text-cobalt [@media(hover:none)]:border-line"
        >
          + Add task
        </button>
      ) : null}
    </div>
  );
}

function Card({
  task,
  dragging,
  onToggle,
  onMove,
}: {
  task: TaskRecord;
  dragging: boolean;
  onToggle: (itemId: string, done: boolean) => void;
  onMove: (status: BoardStatus) => void;
}) {
  const { attributes, listeners, setNodeRef } = useDraggable({ id: task.id, data: { task } });
  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      aria-roledescription="Draggable task"
      className={`touch-manipulation rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-cobalt ${dragging ? "opacity-40" : ""}`}
    >
      <CardBody task={task} onToggle={onToggle} onMove={onMove} />
    </div>
  );
}

function CardBody({
  task,
  overlay = false,
  onToggle,
  onMove,
}: {
  task: TaskRecord;
  overlay?: boolean;
  onToggle?: (itemId: string, done: boolean) => void;
  onMove?: (status: BoardStatus) => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const done = task.checklist.filter((item) => item.done).length;
  const total = task.checklist.length;
  const finished = boardColumn(task.status) === "completed";
  const items = showAll ? task.checklist : task.checklist.slice(0, CHECKLIST_PREVIEW);
  const ready = total > 0 && done === total && !finished && task.status !== "in_review";

  return (
    <article
      className={`cursor-grab rounded-xl border bg-white p-3 text-left active:cursor-grabbing ${
        overlay ? "rotate-1 border-cobalt/40 shadow-xl" : "border-line shadow-[0_1px_2px_rgb(15_23_42/0.04)] hover:border-ink/20"
      } ${finished ? "opacity-75" : ""}`}
    >
      <div className="flex items-start gap-2">
        <Link
          href={`/tasks/${task.id}`}
          className={`min-w-0 flex-1 text-sm leading-snug font-medium text-ink hover:text-cobalt ${finished ? "line-through decoration-ink/30" : ""}`}
        >
          {task.title}
        </Link>
        {onMove ? <MoveMenu task={task} onMove={onMove} /> : null}
      </div>

      {total > 0 ? (
        <div className="mt-2.5">
          <div className="flex items-center gap-2">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-paper-deep">
              <div className="h-full rounded-full bg-emerald-500 transition-[width]" style={{ width: `${(done / total) * 100}%` }} />
            </div>
            <span className="text-[11px] text-mist tabular-nums">
              {done}/{total}
            </span>
          </div>
          <ul className="mt-2 space-y-1">
            {items.map((item) => (
              <li key={item.id}>
                <label className="flex cursor-pointer items-start gap-2 text-xs text-ink-soft" onPointerDown={(event) => event.stopPropagation()}>
                  <input
                    type="checkbox"
                    checked={item.done}
                    disabled={!onToggle}
                    onChange={(event) => onToggle?.(item.id, event.target.checked)}
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-emerald-600"
                  />
                  <span className={item.done ? "text-mist line-through" : ""}>{item.text}</span>
                </label>
              </li>
            ))}
          </ul>
          {total > CHECKLIST_PREVIEW ? (
            <button
              type="button"
              onPointerDown={(event) => event.stopPropagation()}
              onClick={() => setShowAll((value) => !value)}
              className="mt-1 text-[11px] text-cobalt hover:underline"
            >
              {showAll ? "Show less" : `+${total - CHECKLIST_PREVIEW} more`}
            </button>
          ) : null}
        </div>
      ) : null}

      {task.deadline || finished || ready ? (
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          {ready ? <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">All done · ready to move</span> : null}
          {finished && task.completedAt ? (
            <span className="text-[11px] text-mist">
              Done <LocalTime iso={task.completedAt} />
            </span>
          ) : task.deadline ? (
            <DeadlineBadge iso={task.deadline} closed={finished} />
          ) : null}
        </div>
      ) : null}
    </article>
  );
}

const MENU_WIDTH = 176;
const MENU_HEIGHT = 230;

/**
 * Touch-friendly alternative to dragging. The menu is rendered into <body> so
 * the board's scroll area can't clip it, and opens upward near the bottom.
 */
function MoveMenu({ task, onMove }: { task: TaskRecord; onMove: (status: BoardStatus) => void }) {
  const current = boardColumn(task.status);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<CSSProperties | null>(null);
  const open = position !== null;

  function toggle() {
    if (open) {
      setPosition(null);
      return;
    }
    const rect = button.current?.getBoundingClientRect();
    if (!rect) return;
    const left = Math.max(8, Math.min(rect.right - MENU_WIDTH, window.innerWidth - MENU_WIDTH - 8));
    const below = window.innerHeight - rect.bottom;
    setPosition(
      below >= MENU_HEIGHT || below >= rect.top
        ? { top: rect.bottom + 4, left, width: MENU_WIDTH }
        : { bottom: window.innerHeight - rect.top + 4, left, width: MENU_WIDTH },
    );
  }

  useEffect(() => {
    if (!open) return;
    const close = () => setPosition(null);
    function onPointerDown(event: PointerEvent) {
      const target = event.target as Node;
      if (!menu.current?.contains(target) && !button.current?.contains(target)) close();
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        close();
        button.current?.focus();
      }
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    // The menu is placed once; close it if the page moves underneath.
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  // Events from the portal still bubble through React to the draggable card; stop them here.
  const stop = (event: { stopPropagation: () => void }) => event.stopPropagation();

  return (
    <>
      <button
        ref={button}
        type="button"
        onClick={toggle}
        onPointerDown={stop}
        onKeyDown={stop}
        aria-label={`Move ${task.title}`}
        aria-haspopup="menu"
        aria-expanded={open}
        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-mist hover:bg-paper hover:text-ink aria-expanded:bg-paper aria-expanded:text-ink"
      >
        <svg aria-hidden="true" viewBox="0 0 16 16" className="h-4 w-4" fill="currentColor">
          <circle cx="3.5" cy="8" r="1.3" />
          <circle cx="8" cy="8" r="1.3" />
          <circle cx="12.5" cy="8" r="1.3" />
        </svg>
      </button>
      {open
        ? createPortal(
            <div
              ref={menu}
              role="menu"
              aria-label={`Move ${task.title}`}
              onPointerDown={stop}
              onKeyDown={stop}
              style={position}
              className="fixed z-[60] rounded-xl border border-line bg-white p-1 shadow-xl"
            >
              <p className="px-2.5 pt-1.5 pb-1 text-[11px] text-mist">Move to</p>
              {BOARD_COLUMNS.map((column) => (
                <button
                  key={column.status}
                  type="button"
                  role="menuitem"
                  disabled={column.status === current}
                  onClick={() => {
                    setPosition(null);
                    onMove(column.status);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm text-ink hover:bg-paper disabled:text-mist disabled:hover:bg-transparent"
                >
                  <span aria-hidden="true" className={`h-2 w-2 rounded-full ${COLUMN_TONE[column.status]}`} />
                  {column.label}
                  {column.status === current ? <span className="ml-auto text-[11px]">current</span> : null}
                </button>
              ))}
              <Link
                href={`/tasks/${task.id}`}
                role="menuitem"
                onClick={() => setPosition(null)}
                className="mt-1 block rounded-lg border-t border-line px-2.5 py-1.5 text-sm text-cobalt hover:bg-paper"
              >
                Open task
              </Link>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
