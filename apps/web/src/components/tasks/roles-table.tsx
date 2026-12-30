"use client";

import type { TeamMemberDetails } from "@statin/types";
import { useState, useTransition } from "react";
import { addResponsibility, editResponsibility, saveMemberTitle } from "@/app/tasks/actions";
import { Avatar } from "@/components/tasks/avatar";

type Save = () => Promise<{ error?: string }>;

const cell = "border-t border-line px-4 py-4 align-top sm:px-6";
const heading = "px-4 py-3 text-left text-xs font-medium tracking-wide text-mist uppercase sm:px-6";
const editable =
  "-mx-2 rounded-lg px-2 py-1 text-left break-words transition-colors hover:bg-paper hover:text-cobalt focus-visible:outline-2 focus-visible:outline-cobalt";

/** Name, role, and responsibilities. Roles and single responsibilities are edited in place. */
export function RolesTable({ members }: { members: TeamMemberDetails[] }) {
  return (
    <div className="mt-8 overflow-x-auto rounded-3xl border border-line bg-white">
      <table className="w-full min-w-[540px] table-fixed border-collapse text-sm">
        <thead className="bg-paper-deep">
          <tr>
            <th scope="col" className={`${heading} w-[26%]`}>
              Name
            </th>
            <th scope="col" className={`${heading} w-[24%]`}>
              Role
            </th>
            <th scope="col" className={heading}>
              Responsibilities
            </th>
          </tr>
        </thead>
        <tbody>
          {members.map((member) => (
            <tr key={member.id}>
              <th scope="row" className={`${cell} text-left font-normal`}>
                <div className={`flex items-center gap-3 ${member.active ? "" : "opacity-60"}`}>
                  <Avatar name={member.name} seed={member.username} />
                  <div className="min-w-0">
                    <p className="font-medium break-words text-ink">{member.name}</p>
                    {member.active ? null : <p className="text-xs text-mist">Not on board</p>}
                  </div>
                </div>
              </th>
              <td className={cell}>
                <RoleCell member={member} />
              </td>
              <td className={cell}>
                <Responsibilities member={member} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function RoleCell({ member }: { member: TeamMemberDetails }) {
  const [editing, setEditing] = useState(false);
  if (editing) {
    return (
      <LineEditor
        label={`Role for ${member.name}`}
        initial={member.title}
        placeholder="e.g. Frontend developer"
        maxLength={80}
        allowEmpty
        onSave={(text) => saveMemberTitle(member.id, text)}
        onDone={() => setEditing(false)}
      />
    );
  }
  return (
    <button
      type="button"
      onClick={() => setEditing(true)}
      aria-label={`Edit role for ${member.name}: ${member.title || "not set"}`}
      className={`${editable} ${member.title ? "text-ink-soft" : "text-mist"}`}
    >
      {member.title || "+ Set role"}
    </button>
  );
}

function Responsibilities({ member }: { member: TeamMemberDetails }) {
  /** Which line is open: its position, "new", or none. */
  const [open, setOpen] = useState<number | "new" | null>(null);
  const close = () => setOpen(null);

  return (
    <div>
      {member.responsibilities.length > 0 ? (
        <ul className="mb-2 space-y-1">
          {member.responsibilities.map((text, index) => (
            <li key={`${index}-${text}`}>
              {open === index ? (
                <LineEditor
                  label={`Responsibility for ${member.name}`}
                  initial={text}
                  onSave={(next) => editResponsibility(member.id, { index, text }, next)}
                  onDelete={() => editResponsibility(member.id, { index, text }, null)}
                  onDone={close}
                />
              ) : (
                <div className="flex gap-3">
                  <span aria-hidden="true" className="mt-3 h-1.5 w-1.5 shrink-0 rounded-full bg-cobalt" />
                  <button
                    type="button"
                    onClick={() => setOpen(index)}
                    aria-label={`Edit responsibility: ${text}`}
                    className={`${editable} min-w-0 text-ink-soft`}
                  >
                    {text}
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : null}
      {open === "new" ? (
        <LineEditor
          label={`New responsibility for ${member.name}`}
          initial=""
          placeholder="e.g. Review pull requests"
          saveLabel="Add"
          keepOpen
          onSave={(text) => addResponsibility(member.id, text)}
          onDone={close}
        />
      ) : (
        <button
          type="button"
          onClick={() => setOpen("new")}
          aria-label={`Add a responsibility for ${member.name}`}
          className={`${editable} text-mist`}
        >
          + Add responsibility
        </button>
      )}
    </div>
  );
}

/** Small in-place editor: Enter saves, Escape cancels. */
function LineEditor({
  label,
  initial,
  placeholder,
  saveLabel = "Save",
  maxLength = 2000,
  allowEmpty = false,
  keepOpen = false,
  onSave,
  onDelete,
  onDone,
}: {
  label: string;
  initial: string;
  placeholder?: string;
  saveLabel?: string;
  maxLength?: number;
  allowEmpty?: boolean;
  /** After saving, clear and stay open for the next one. */
  keepOpen?: boolean;
  onSave: (text: string) => Promise<{ error?: string }>;
  onDelete?: Save;
  onDone: () => void;
}) {
  const [text, setText] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const canSave = !pending && (allowEmpty || text.trim() !== "");

  function run(save: Save, after: () => void) {
    setError(null);
    startTransition(async () => {
      let result: { error?: string };
      try {
        result = await save();
      } catch {
        result = { error: "Couldn't save. Check your connection and try again." };
      }
      startTransition(() => {
        if (result.error) setError(result.error);
        else after();
      });
    });
  }

  function save() {
    if (!canSave) return;
    if (!keepOpen && text.trim() === initial) return onDone();
    run(() => onSave(text), keepOpen ? () => setText("") : onDone);
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
      className="rounded-xl border border-line bg-paper p-2"
    >
      <textarea
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault();
            save();
          } else if (event.key === "Escape" && !pending) {
            onDone();
          }
        }}
        aria-label={label}
        aria-invalid={error ? true : undefined}
        placeholder={placeholder}
        maxLength={maxLength}
        rows={1}
        autoFocus
        readOnly={pending}
        className="field-sizing-content max-h-48 w-full resize-none rounded-lg border border-line bg-white px-3 py-2 text-sm outline-none focus:border-cobalt focus:ring-1 focus:ring-cobalt aria-invalid:border-danger"
      />
      {error ? (
        <p role="alert" className="mt-1.5 px-1 text-xs text-danger">
          {error}
        </p>
      ) : null}
      <div className="mt-2 flex items-center gap-1.5">
        <button
          type="submit"
          disabled={!canSave}
          className="rounded-full bg-cobalt px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-cobalt-hover disabled:opacity-60"
        >
          {pending ? "Saving" : saveLabel}
        </button>
        <button type="button" onClick={onDone} disabled={pending} className="rounded-full px-3 py-1.5 text-xs text-ink-soft hover:text-ink">
          {keepOpen ? "Close" : "Cancel"}
        </button>
        {onDelete ? (
          <button
            type="button"
            onClick={() => run(onDelete, onDone)}
            disabled={pending}
            className="ml-auto rounded-full px-3 py-1.5 text-xs text-danger hover:underline"
          >
            Delete
          </button>
        ) : null}
      </div>
    </form>
  );
}
