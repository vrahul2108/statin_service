import type { TeamMemberDetails } from "@statin/types";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { RoleCard } from "@/components/tasks/role-card";
import { TasksHeader, TasksSkeleton, TasksUnavailable } from "@/components/tasks/tasks-header";
import { listAllTeam, TaskManagerUnavailableError } from "@/lib/tasks/api";
import { requireTaskSession } from "@/lib/tasks/auth";

const TITLE = "Roles & responsibilities";

export const metadata: Metadata = { title: TITLE };

export default function RolesPage() {
  return (
    <Suspense fallback={<TasksSkeleton title={TITLE} active="roles" />}>
      <Roles />
    </Suspense>
  );
}

async function Roles() {
  const session = await requireTaskSession();

  let members: TeamMemberDetails[];
  try {
    members = await listAllTeam(session);
  } catch (error) {
    if (!(error instanceof TaskManagerUnavailableError)) throw error;
    return (
      <>
        <TasksHeader title={TITLE} active="roles" />
        <TasksUnavailable message={error.message} />
      </>
    );
  }

  return (
    <>
      <TasksHeader title={TITLE} active="roles" />
      <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 md:py-12">
        <h2 className="text-3xl font-medium tracking-tight">{TITLE}</h2>
        <p className="mt-2 text-sm text-mist">Who does what on the team. Use Edit to set a member&apos;s role and responsibilities.</p>

        {members.length === 0 ? (
          <div className="mt-8 rounded-3xl border border-dashed border-line bg-white px-6 py-14 text-center">
            <p className="text-lg font-medium">No team members yet</p>
            <p className="mt-2 text-sm text-mist">
              <Link href="/tasks/team" className="text-cobalt hover:underline">
                Add your team
              </Link>{" "}
              first, then set their roles here.
            </p>
          </div>
        ) : (
          <ul className="mt-8 grid items-start gap-4 md:grid-cols-2">
            {members.map((member) => (
              <li key={member.id} className="min-w-0">
                <RoleCard member={member} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
