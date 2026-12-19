import type { TaskActivityRecord, TaskRecord, TeamMemberRecord } from "@statin/types";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CompletedList } from "@/components/tasks/completed-list";
import { HistoryTimeline } from "@/components/tasks/history-timeline";
import { TasksHeader, TasksSkeleton, TasksUnavailable } from "@/components/tasks/tasks-header";
import { listActivity, listAllTeam, listTasks, TaskManagerUnavailableError } from "@/lib/tasks/api";
import { requireTaskSession } from "@/lib/tasks/auth";

export const metadata: Metadata = { title: "Bin" };

export default function CompletedTasksPage() {
  return (
    <Suspense fallback={<TasksSkeleton title="Bin" active="board" />}>
      <Completed />
    </Suspense>
  );
}

async function Completed() {
  const session = await requireTaskSession();

  let closed: TaskRecord[];
  let team: TeamMemberRecord[];
  let activity: TaskActivityRecord[];
  try {
    [closed, team, activity] = await Promise.all([listTasks(session, "closed"), listAllTeam(session), listActivity(session)]);
  } catch (error) {
    if (!(error instanceof TaskManagerUnavailableError)) throw error;
    return (
      <>
        <TasksHeader title="Bin" active="board" />
        <TasksUnavailable message={error.message} />
      </>
    );
  }

  return (
    <>
      <TasksHeader title="Bin" active="board" />
      <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
        <Link href="/tasks" className="text-sm text-mist hover:text-ink">
          ← Task dashboard
        </Link>
        <h2 className="mt-4 text-3xl font-medium tracking-tight">Bin</h2>
        <p className="mt-2 text-sm text-mist">Tasks moved to Done land here. Open one to move it back to the board.</p>

        <div className="mt-8 grid gap-8 lg:grid-cols-12">
          <section aria-label="Done tasks" className="lg:col-span-7">
            <CompletedList tasks={closed} members={team} />
          </section>
          <section aria-labelledby="activity-title" className="lg:col-span-5">
            <h3 id="activity-title" className="mb-4 text-base font-medium">
              Recent activity
            </h3>
            <div className="rounded-3xl border border-line bg-white p-6 sm:p-7">
              <HistoryTimeline entries={activity} task="link" />
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
