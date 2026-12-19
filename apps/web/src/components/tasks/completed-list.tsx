"use client";

import type { TaskRecord, TeamMemberRecord } from "@statin/types";
import Link from "next/link";
import { useState } from "react";
import { Avatar } from "@/components/tasks/avatar";
import { LocalTime } from "@/components/tasks/local-time";
import { StatusBadge } from "@/components/tasks/status-badge";

/** Finished tasks, newest first, with a filter by team member. */
export function CompletedList({ tasks, members }: { tasks: TaskRecord[]; members: TeamMemberRecord[] }) {
  const [memberId, setMemberId] = useState("");
  const visible = memberId ? tasks.filter((task) => task.assignee.id === memberId) : tasks;

  return (
    <div>
      <label className="flex items-center gap-2 text-sm text-mist">
        Team member
        <select
          value={memberId}
          onChange={(event) => setMemberId(event.target.value)}
          className="rounded-full border border-line bg-white px-3 py-1.5 text-sm text-ink outline-none focus:border-cobalt"
        >
          <option value="">Everyone</option>
          {members.map((member) => (
            <option key={member.id} value={member.id}>
              {member.name}
            </option>
          ))}
        </select>
      </label>

      {visible.length === 0 ? (
        <div className="mt-5 rounded-3xl border border-dashed border-line bg-white px-6 py-14 text-center">
          <p className="text-lg font-medium">{tasks.length === 0 ? "The Bin is empty" : "Nothing for this member yet"}</p>
          <p className="mx-auto mt-2 max-w-sm text-sm text-mist">Tasks land here once they are moved to Done.</p>
        </div>
      ) : (
        <ul className="mt-5 divide-y divide-line overflow-hidden rounded-3xl border border-line bg-white">
          {visible.map((task) => (
            <li key={task.id}>
              <Link href={`/tasks/${task.id}`} className="flex flex-wrap items-center gap-x-5 gap-y-2 px-5 py-4 transition-colors hover:bg-paper sm:px-6">
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={task.status} />
                    <span className="font-medium text-ink">{task.title}</span>
                  </span>
                  {task.checklist.length > 0 ? (
                    <span className="mt-1 block text-xs text-mist">
                      Checklist {task.checklist.filter((item) => item.done).length}/{task.checklist.length}
                    </span>
                  ) : null}
                </span>
                <span className="flex items-center gap-2 text-sm">
                  <Avatar name={task.assignee.name} seed={task.assignee.username || task.assignee.id} size="sm" />
                  {task.assignee.name}
                </span>
                <span className="w-40 text-right text-xs text-mist">
                  {task.completedAt ? <LocalTime iso={task.completedAt} /> : null}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
