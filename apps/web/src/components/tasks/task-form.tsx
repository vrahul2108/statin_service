"use client";

import type { TeamMemberRecord } from "@statin/types";
import { useActionState, useState } from "react";
import { createTask, editTask, type TaskFormState } from "@/app/tasks/actions";
import { useMounted } from "@/components/tasks/use-mounted";

const initialState: TaskFormState = {};

export const fieldClass =
  "mt-1.5 w-full rounded-xl border border-line bg-white px-3.5 py-2.5 text-sm outline-none transition-colors placeholder:text-mist/70 focus:border-cobalt focus:ring-1 focus:ring-cobalt aria-invalid:border-danger";

const pad = (value: number) => String(value).padStart(2, "0");

/** Date → value for <input type="datetime-local"> in the browser's time zone. */
function toLocalInput(date: Date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function at(daysFromToday: number, hour: number) {
  const date = new Date();
  date.setDate(date.getDate() + daysFromToday);
  date.setHours(hour, 0, 0, 0);
  return date;
}

function quickPicks() {
  const todayEvening = at(0, 18);
  return [
    ...(todayEvening.getTime() - Date.now() > 30 * 60_000 ? [{ label: "Today", date: todayEvening }] : []),
    { label: "Tomorrow", date: at(1, 18) },
    { label: "In 3 days", date: at(3, 18) },
    { label: "In a week", date: at(7, 18) },
  ];
}

function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? (
    <p id={id} className="mt-1.5 text-sm text-danger">
      {message}
    </p>
  ) : null;
}

type Initial = {
  id: string;
  title: string;
  details: string;
  assigneeId: string;
  deadline: string | null;
  checklist: string[];
};

/**
 * Create a task (no `initial`) or edit one. The deadline is optional, picked in
 * local time and sent as ISO. The checklist is one item per line.
 */
export function TaskForm({
  members,
  initial,
  defaultAssigneeId,
  onSaved,
}: {
  members: TeamMemberRecord[];
  initial?: Initial;
  defaultAssigneeId?: string;
  onSaved?: () => void;
}) {
  const editing = Boolean(initial);
  const mounted = useMounted();
  const [deadline, setDeadline] = useState<string | null>(null);
  const [formKey, setFormKey] = useState(0);

  const [state, action, pending] = useActionState(async (previous: TaskFormState, formData: FormData) => {
    const result = await (editing ? editTask : createTask)(previous, formData);
    if (result.ok) {
      if (!editing) {
        setDeadline("");
        setFormKey((key) => key + 1);
      }
      onSaved?.();
    }
    return result;
  }, initialState);

  // The initial edit value depends on the browser's time zone, so it is only known after mount.
  const deadlineValue = deadline ?? (mounted && initial?.deadline ? toLocalInput(new Date(initial.deadline)) : "");
  const deadlineIso = deadlineValue ? new Date(deadlineValue).toISOString() : "";
  const errors = state.errors ?? {};
  const picks = mounted ? quickPicks() : [];

  return (
    <form key={formKey} action={action} className="space-y-3.5" noValidate>
      {initial ? <input type="hidden" name="id" value={initial.id} /> : null}
      <input type="hidden" name="deadline" value={deadlineIso} />

      <label className="block">
        <span className="text-sm font-medium">Task</span>
        <input
          name="title"
          required
          maxLength={140}
          defaultValue={initial?.title}
          placeholder="e.g. Design the pricing page"
          autoFocus={!editing}
          aria-invalid={errors.title ? true : undefined}
          aria-describedby={errors.title ? "task-title-error" : undefined}
          className={fieldClass}
        />
        <FieldError id="task-title-error" message={errors.title} />
      </label>

      <label className="block">
        <span className="text-sm font-medium">Assign to</span>
        <select
          name="assigneeId"
          required
          defaultValue={initial?.assigneeId ?? defaultAssigneeId ?? ""}
          aria-invalid={errors.assigneeId ? true : undefined}
          aria-describedby={errors.assigneeId ? "task-assignee-error" : undefined}
          className={fieldClass}
        >
          <option value="" disabled>
            Choose a team member
          </option>
          {members.map((member) => (
            <option key={member.id} value={member.id}>
              {member.name}
              {member.title ? ` · ${member.title}` : ""}
            </option>
          ))}
        </select>
        <FieldError id="task-assignee-error" message={errors.assigneeId} />
      </label>

      <label className="block">
        <span className="text-sm font-medium">
          Checklist <span className="font-normal text-mist">(optional, one item per line)</span>
        </span>
        <textarea
          name="checklist"
          rows={3}
          defaultValue={initial?.checklist.join("\n")}
          placeholder={"Wireframe\nDesign\nBuild\nTest on mobile"}
          aria-invalid={errors.checklist ? true : undefined}
          className={`${fieldClass} resize-y font-[inherit]`}
        />
        <FieldError id="task-checklist-error" message={errors.checklist} />
      </label>

      <fieldset>
        <legend className="text-sm font-medium">
          Deadline <span className="font-normal text-mist">(optional)</span>
        </legend>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setDeadline("")}
            aria-pressed={!deadlineValue}
            className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
              !deadlineValue ? "border-ink bg-ink text-white" : "border-line bg-white text-ink-soft hover:border-ink/40"
            }`}
          >
            No deadline
          </button>
          {picks.map((pick) => {
            const value = toLocalInput(pick.date);
            const selected = value === deadlineValue;
            return (
              <button
                key={pick.label}
                type="button"
                onClick={() => setDeadline(value)}
                aria-pressed={selected}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                  selected ? "border-cobalt bg-cobalt text-white" : "border-line bg-white text-ink-soft hover:border-cobalt hover:text-cobalt"
                }`}
              >
                {pick.label}
              </button>
            );
          })}
        </div>
        <label className="mt-1 block">
          <span className="sr-only">Deadline date and time</span>
          <input
            type="datetime-local"
            value={deadlineValue}
            onChange={(event) => setDeadline(event.target.value)}
            aria-invalid={errors.deadline ? true : undefined}
            className={fieldClass}
          />
        </label>
        <FieldError id="task-deadline-error" message={errors.deadline} />
      </fieldset>

      <details className="group" open={Boolean(initial?.details)}>
        <summary className="cursor-pointer list-none text-sm text-cobalt hover:underline">
          {initial?.details ? "Details" : "+ Add details"}
        </summary>
        <textarea
          name="details"
          rows={3}
          maxLength={4000}
          defaultValue={initial?.details}
          placeholder="Links, notes, acceptance criteria…"
          aria-label="Details"
          className={`${fieldClass} resize-y`}
        />
      </details>

      {state.message ? (
        <p role={state.ok ? "status" : "alert"} className={`text-sm ${state.ok ? "text-emerald-700" : "text-danger"}`}>
          {state.message}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={pending}
        className="inline-flex h-11 w-full items-center justify-center rounded-full bg-cobalt px-5 text-sm font-medium text-white transition-colors hover:bg-cobalt-hover disabled:cursor-wait disabled:opacity-70"
      >
        {pending ? "Saving" : editing ? "Save changes" : "Add task"}
      </button>
    </form>
  );
}
