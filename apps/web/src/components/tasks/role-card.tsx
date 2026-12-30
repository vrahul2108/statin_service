"use client";

import type { TeamMemberDetails } from "@statin/types";
import { useActionState, useState } from "react";
import { saveMemberRole, type MemberRoleFormState } from "@/app/tasks/actions";
import { Avatar } from "@/components/tasks/avatar";
import { fieldClass } from "@/components/tasks/task-form";

/** One team member's role and responsibilities, editable in place. */
export function RoleCard({ member }: { member: TeamMemberDetails }) {
  const [editing, setEditing] = useState(false);

  return (
    <article className={`rounded-3xl border border-line bg-white p-6 sm:p-7 ${member.active ? "" : "opacity-60"}`}>
      <div className="flex items-start gap-4">
        <Avatar name={member.name} seed={member.username} />
        <div className="min-w-0 flex-1">
          <h3 className="font-medium break-words text-ink">
            {member.name}
            {member.active ? null : (
              <span className="ml-2 rounded-full bg-paper-deep px-2 py-0.5 text-xs font-normal text-mist">Not on board</span>
            )}
          </h3>
          {editing ? null : <p className="text-sm break-words text-mist">{member.title || "No role set"}</p>}
        </div>
        {editing ? null : (
          <button
            type="button"
            onClick={() => setEditing(true)}
            aria-label={`Edit role and responsibilities for ${member.name}`}
            className="rounded-full border border-line px-3 py-1.5 text-sm text-ink-soft transition-colors hover:border-cobalt hover:text-cobalt"
          >
            Edit
          </button>
        )}
      </div>

      {editing ? (
        <RoleForm member={member} onDone={() => setEditing(false)} />
      ) : member.responsibilities.length > 0 ? (
        <ul className="mt-5 space-y-2.5 border-t border-line pt-5 text-sm text-ink-soft">
          {member.responsibilities.map((item, index) => (
            <li key={`${index}-${item}`} className="flex gap-3">
              <span aria-hidden="true" className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-cobalt" />
              <span className="min-w-0 break-words">{item}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-5 border-t border-line pt-5 text-sm text-mist">No responsibilities added yet.</p>
      )}
    </article>
  );
}

/** Mounted only while editing, so it always starts from the saved values. */
function RoleForm({ member, onDone }: { member: TeamMemberDetails; onDone: () => void }) {
  // Controlled, so a failed save keeps what was typed.
  const [title, setTitle] = useState(member.title);
  const [responsibilities, setResponsibilities] = useState(member.responsibilities.join("\n"));
  const [state, action, pending] = useActionState(async (previous: MemberRoleFormState, formData: FormData) => {
    let result: MemberRoleFormState;
    try {
      result = await saveMemberRole(previous, formData);
    } catch {
      result = { message: "Couldn't save. Check your connection and try again." };
    }
    if (result.ok) onDone();
    return result;
  }, {});
  const errors = state.errors ?? {};

  return (
    <form action={action} className="mt-5 space-y-4 border-t border-line pt-5" noValidate>
      <input type="hidden" name="id" value={member.id} />
      <label className="block">
        <span className="text-sm font-medium">Role</span>
        <input
          name="title"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          maxLength={80}
          placeholder="e.g. Frontend developer"
          aria-invalid={errors.title ? true : undefined}
          className={fieldClass}
        />
        {errors.title ? <span className="mt-1.5 block text-sm text-danger">{errors.title}</span> : null}
      </label>
      <label className="block">
        <span className="text-sm font-medium">
          Responsibilities <span className="font-normal text-mist">(one per line)</span>
        </span>
        <textarea
          name="responsibilities"
          value={responsibilities}
          onChange={(event) => setResponsibilities(event.target.value)}
          rows={6}
          placeholder={"Build and maintain the website\nReview pull requests\nFix client-reported bugs"}
          aria-invalid={errors.responsibilities ? true : undefined}
          className={`${fieldClass} resize-y`}
        />
        {errors.responsibilities ? <span className="mt-1.5 block text-sm text-danger">{errors.responsibilities}</span> : null}
      </label>
      {state.message && !state.ok ? (
        <p role="alert" className="text-sm text-danger">
          {state.message}
        </p>
      ) : null}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={pending}
          className="inline-flex h-10 items-center justify-center rounded-full bg-cobalt px-5 text-sm font-medium text-white transition-colors hover:bg-cobalt-hover disabled:cursor-wait disabled:opacity-70"
        >
          {pending ? "Saving" : "Save"}
        </button>
        <button
          type="button"
          onClick={onDone}
          disabled={pending}
          className="inline-flex h-10 items-center rounded-full border border-line px-4 text-sm text-ink-soft hover:border-ink/40"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
