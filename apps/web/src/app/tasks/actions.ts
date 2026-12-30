"use server";

import type { BoardStatus, MemberRoleField, MemberRoleInput, TaskBoardResponse, TaskField, TeamMemberField } from "@statin/types";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { apiUrl } from "@/lib/api";
import { getBoard, listAllTeam, taskManagerHeaders } from "@/lib/tasks/api";
import { requireTaskSession, resetTaskSession } from "@/lib/tasks/auth";

const ID = /^[a-f0-9]{24}$/i;

// ── Saving through the API ───────────────────────────────────────────────────
type SaveResult<E extends string> = { ok: true } | { ok: false; message: string; errors?: Partial<Record<E, string>> };

async function send<E extends string>(path: string, method: "POST" | "PUT" | "DELETE", body?: unknown): Promise<SaveResult<E>> {
  const session = await requireTaskSession();
  let response: Response;
  try {
    response = await fetch(apiUrl(path), {
      method,
      headers: taskManagerHeaders(session, body !== undefined),
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
  } catch (error) {
    console.error("[tasks] Save could not reach the API:", error);
    return { ok: false, message: "The server is not reachable. Try again in a moment." };
  }

  if (response.status === 401) {
    // The Admin account was removed; it is recreated on the next request.
    resetTaskSession();
    return { ok: false, message: "Please try that again." };
  }

  if (!response.ok) {
    const data = (await response.json().catch(() => null)) as { message?: string; error?: string; errors?: Partial<Record<E, string>> } | null;
    return { ok: false, message: data?.message ?? data?.error ?? "Could not save.", errors: data?.errors };
  }

  revalidatePath("/tasks", "layout");
  return { ok: true };
}

// ── Tasks ────────────────────────────────────────────────────────────────────
export type TaskFormState = {
  ok?: boolean;
  message?: string;
  errors?: Partial<Record<TaskField, string>>;
};

function taskInput(formData: FormData) {
  return {
    title: String(formData.get("title") ?? ""),
    details: String(formData.get("details") ?? ""),
    assigneeId: String(formData.get("assigneeId") ?? ""),
    // ISO string converted from local time in the browser, or "" for none.
    deadline: String(formData.get("deadline") ?? ""),
    // One checklist item per line.
    checklist: String(formData.get("checklist") ?? "")
      .split(/\r?\n/)
      .map((line) => line.replace(/^\s*(?:[-*•]|\[\s?[xX]?\s?\])\s*/, "").trim())
      .filter(Boolean),
  };
}

export async function createTask(_previous: TaskFormState, formData: FormData): Promise<TaskFormState> {
  const result = await send<TaskField>("/task-manager/tasks", "POST", taskInput(formData));
  return result.ok ? { ok: true, message: "Task added to To do." } : { message: result.message, errors: result.errors };
}

export async function editTask(_previous: TaskFormState, formData: FormData): Promise<TaskFormState> {
  const id = String(formData.get("id") ?? "");
  if (!ID.test(id)) return { message: "Task not found." };
  const result = await send<TaskField>(`/task-manager/tasks/${id}`, "PUT", taskInput(formData));
  return result.ok ? { ok: true, message: "Changes saved." } : { message: result.message, errors: result.errors };
}

export async function updateTaskStatus(_previous: TaskFormState, formData: FormData): Promise<TaskFormState> {
  const id = String(formData.get("id") ?? "");
  if (!ID.test(id)) return { message: "Task not found." };
  const result = await send<TaskField>(`/task-manager/tasks/${id}/status`, "PUT", {
    status: String(formData.get("status") ?? ""),
    note: String(formData.get("note") ?? ""),
  });
  return result.ok ? { ok: true, message: "Status updated." } : { message: result.message, errors: result.errors };
}

/** Board drag and drop: a column and/or another member's row. */
export async function moveTask(id: string, status: BoardStatus, assigneeId: string): Promise<{ error?: string }> {
  if (!ID.test(id) || !ID.test(assigneeId)) return { error: "Task not found." };
  const result = await send(`/task-manager/tasks/${id}/move`, "PUT", { status, assigneeId });
  return result.ok ? {} : { error: result.message };
}

export async function toggleChecklistItem(id: string, itemId: string, done: boolean): Promise<{ error?: string }> {
  if (!ID.test(id) || !ID.test(itemId)) return { error: "Checklist item not found." };
  const result = await send(`/task-manager/tasks/${id}/checklist/${itemId}`, "PUT", { done });
  return result.ok ? {} : { error: result.message };
}

export async function deleteTask(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  if (!ID.test(id)) return;
  const result = await send(`/task-manager/tasks/${id}`, "DELETE");
  if (result.ok) redirect("/tasks");
}

// ── Team ─────────────────────────────────────────────────────────────────────
export type MemberFormState = {
  ok?: boolean;
  message?: string;
  errors?: Partial<Record<TeamMemberField, string>>;
};

export async function saveTeamMember(_previous: MemberFormState, formData: FormData): Promise<MemberFormState> {
  const id = String(formData.get("id") ?? "");
  if (id && !ID.test(id)) return { message: "Team member not found." };

  const body = {
    name: String(formData.get("name") ?? ""),
    title: String(formData.get("title") ?? ""),
    active: id ? formData.get("active") === "on" : true,
  };
  const result = await send<TeamMemberField>(id ? `/task-manager/members/${id}` : "/task-manager/members", id ? "PUT" : "POST", body);
  if (!result.ok) return { message: result.message, errors: result.errors };
  return { ok: true, message: id ? "Saved." : `${body.name.trim()} added to the team.` };
}

/** One-click remove / restore from the team list. */
export async function setMemberActive(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  if (!ID.test(id)) return;
  await send(`/task-manager/members/${id}`, "PUT", {
    name: String(formData.get("name") ?? ""),
    title: String(formData.get("title") ?? ""),
    active: formData.get("active") === "true",
  });
}

const lines = (text: string) =>
  text
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*[-*•]\s+/, "").trim())
    .filter(Boolean);

/**
 * Loads the member as saved right now, applies one change, and saves. Working
 * from the latest list (not what the page shows) keeps edits other people made
 * to the other lines in the meantime.
 */
async function changeMemberRole(
  id: string,
  change: (current: MemberRoleInput) => MemberRoleInput | { error: string },
): Promise<{ error?: string }> {
  if (!ID.test(id)) return { error: "Team member not found." };
  let current: MemberRoleInput | undefined;
  try {
    current = (await listAllTeam(await requireTaskSession())).find((member) => member.id === id);
  } catch (error) {
    console.error("[tasks] Could not load the member:", error instanceof Error ? error.message : error);
    return { error: "The server is not reachable. Try again in a moment." };
  }
  if (!current) return { error: "Team member not found." };

  const next = change({ title: current.title, responsibilities: [...current.responsibilities] });
  if ("error" in next) return next;
  const result = await send<MemberRoleField>(`/task-manager/members/${id}/role`, "PUT", next);
  return result.ok ? {} : { error: result.errors?.responsibilities ?? result.errors?.title ?? result.message };
}

export async function saveMemberTitle(id: string, title: string): Promise<{ error?: string }> {
  return changeMemberRole(id, (current) => ({ ...current, title: String(title).replace(/\s+/g, " ").trim() }));
}

/** Adds one responsibility (or several, when several lines are pasted). */
export async function addResponsibility(id: string, text: string): Promise<{ error?: string }> {
  const added = lines(String(text));
  if (added.length === 0) return { error: "Type a responsibility first." };
  return changeMemberRole(id, (current) => ({ ...current, responsibilities: [...current.responsibilities, ...added] }));
}

/** Rewrites one responsibility; `text: null` deletes it. */
export async function editResponsibility(
  id: string,
  target: { index: number; text: string },
  text: string | null,
): Promise<{ error?: string }> {
  const replacement = text === null ? [] : lines(String(text));
  if (text !== null && replacement.length === 0) return { error: "Type a responsibility, or delete it." };
  return changeMemberRole(id, (current) => {
    const list = current.responsibilities;
    // Someone may have added or removed lines above it since the page loaded.
    const index = list[target.index] === target.text ? target.index : list.indexOf(target.text);
    if (index === -1) return { error: "Someone else just changed this one. Reload the page to see the latest." };
    list.splice(index, 1, ...replacement);
    return current;
  });
}

// ── Live board refresh ───────────────────────────────────────────────────────
/**
 * Fresh board data for the live refresh. Never throws: on failure the board
 * keeps what it shows and tries again later.
 */
export async function loadBoard(): Promise<{ board: TaskBoardResponse } | { error: string }> {
  try {
    return { board: await getBoard(await requireTaskSession()) };
  } catch (error) {
    console.error("[tasks] Live refresh failed:", error instanceof Error ? error.message : error);
    return { error: "Couldn't reach the server." };
  }
}
