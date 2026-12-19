import type { TaskRecord, TeamMemberRecord } from "@statin/types";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { deleteTask } from "@/app/tasks/actions";
import { Avatar } from "@/components/tasks/avatar";
import { ChecklistPanel } from "@/components/tasks/checklist-panel";
import { HistoryTimeline } from "@/components/tasks/history-timeline";
import { DeadlineBadge, LocalTime } from "@/components/tasks/local-time";
import { StatusBadge } from "@/components/tasks/status-badge";
import { StatusForm } from "@/components/tasks/status-form";
import { TaskForm } from "@/components/tasks/task-form";
import { TasksHeader, TasksSkeleton, TasksUnavailable } from "@/components/tasks/tasks-header";
import { getTask, listTeam, TaskManagerUnavailableError } from "@/lib/tasks/api";
import { requireTaskSession } from "@/lib/tasks/auth";
import { isClosedStatus } from "@/lib/tasks/status";

export const metadata: Metadata = { title: "Task" };

export default function TaskPage({ params }: PageProps<"/tasks/[id]">) {
  return (
    <Suspense fallback={<TasksSkeleton title="Task" active="board" />}>
      <TaskDetail params={params} />
    </Suspense>
  );
}

async function TaskDetail({ params }: { params: PageProps<"/tasks/[id]">["params"] }) {
  const session = await requireTaskSession();
  const { id } = await params;

  let task: TaskRecord | null;
  let team: TeamMemberRecord[];
  try {
    [task, team] = await Promise.all([getTask(session, id), listTeam(session)]);
  } catch (error) {
    if (!(error instanceof TaskManagerUnavailableError)) throw error;
    return (
      <>
        <TasksHeader title="Task" active="board" />
        <TasksUnavailable message={error.message} />
      </>
    );
  }
  if (!task) notFound();

  const closed = isClosedStatus(task.status);
  // Keep the current assignee selectable even if they were removed from the board since.
  const assignable = team.some((person) => person.id === task.assignee.id) ? team : [task.assignee, ...team];

  const facts = [
    { label: "Assigned to", value: <Person name={task.assignee.name} seed={task.assignee.username} /> },
    { label: "Assigned on", value: <LocalTime iso={task.assignedAt} /> },
    { label: "Deadline", value: task.deadline ? <DeadlineBadge iso={task.deadline} closed={closed} /> : <span className="text-mist">None</span> },
    ...(task.completedAt ? [{ label: "Done on", value: <LocalTime iso={task.completedAt} /> }] : []),
  ];

  return (
    <>
      <TasksHeader title="Task" active="board" />
      <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
        <Link href={closed ? "/tasks/history" : "/tasks"} className="text-sm text-mist hover:text-ink">
          ← {closed ? "Bin" : "Task dashboard"}
        </Link>

        <div className="mt-5 grid gap-6 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-8">
            <article className="rounded-3xl border border-line bg-white p-6 sm:p-8">
              <StatusBadge status={task.status} />
              <h2 className="mt-4 text-3xl font-medium tracking-tight text-balance">{task.title}</h2>
              {task.details ? <p className="mt-4 text-base leading-relaxed whitespace-pre-line text-ink-soft">{task.details}</p> : null}
              <dl className="mt-7 grid gap-5 border-t border-line pt-6 sm:grid-cols-2">
                {facts.map((fact) => (
                  <div key={fact.label}>
                    <dt className="text-xs text-mist">{fact.label}</dt>
                    <dd className="mt-1.5 text-sm">{fact.value}</dd>
                  </div>
                ))}
              </dl>
            </article>

            {task.checklist.length > 0 ? (
              <section aria-labelledby="checklist-title" className="rounded-3xl border border-line bg-white p-6 sm:p-8">
                <h3 id="checklist-title" className="mb-4 text-lg font-medium">
                  Checklist
                </h3>
                <ChecklistPanel taskId={task.id} items={task.checklist} />
              </section>
            ) : null}

            <section aria-labelledby="history-title" className="rounded-3xl border border-line bg-white p-6 sm:p-8">
              <h3 id="history-title" className="mb-6 text-lg font-medium">
                History
              </h3>
              <HistoryTimeline entries={task.history} />
            </section>
          </div>

          <div className="space-y-6 lg:col-span-4">
            <section aria-labelledby="status-title" className="rounded-3xl border border-line bg-white p-6 sm:p-7">
              <h3 id="status-title" className="text-lg font-medium">
                Status
              </h3>
              <div className="mt-4">
                <StatusForm taskId={task.id} status={task.status} />
              </div>
            </section>

            <details className="group rounded-3xl border border-line bg-white p-6 sm:p-7">
              <summary className="flex cursor-pointer list-none items-center justify-between text-lg font-medium">
                Edit task
                <span aria-hidden="true" className="text-mist transition-transform group-open:rotate-45">
                  +
                </span>
              </summary>
              <div className="mt-5">
                <TaskForm
                  members={assignable}
                  initial={{
                    id: task.id,
                    title: task.title,
                    details: task.details,
                    assigneeId: task.assignee.id,
                    deadline: task.deadline,
                    checklist: task.checklist.map((item) => item.text),
                  }}
                />
              </div>
            </details>

            <details className="rounded-3xl border border-line bg-white p-6 sm:p-7">
              <summary className="cursor-pointer list-none text-sm text-danger">Delete task</summary>
              <form action={deleteTask} className="mt-4">
                <input type="hidden" name="id" value={task.id} />
                <p className="text-sm text-ink-soft">This removes the task and its history for everyone. It can&apos;t be undone.</p>
                <button type="submit" className="mt-4 inline-flex h-10 items-center rounded-full bg-danger px-4 text-sm font-medium text-white hover:opacity-90">
                  Delete for good
                </button>
              </form>
            </details>
          </div>
        </div>
      </div>
    </>
  );
}

function Person({ name, seed }: { name: string; seed: string }) {
  return (
    <span className="inline-flex items-center gap-2">
      <Avatar name={name} seed={seed} size="sm" />
      <span className="font-medium">{name}</span>
    </span>
  );
}
