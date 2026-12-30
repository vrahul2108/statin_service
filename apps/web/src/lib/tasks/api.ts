import "server-only";
import type {
  ListTaskActivityResponse,
  ListTasksResponse,
  ListTeamDetailsResponse,
  ListTeamMembersResponse,
  TaskActivityRecord,
  TaskBoardResponse,
  TaskRecord,
  TeamMemberDetails,
  TeamMemberRecord,
} from "@statin/types";
import { adminApiHeaders, apiUrl } from "@/lib/api";
import { resetTaskSession, type TaskManagerSession } from "@/lib/tasks/auth";

export class TaskManagerUnavailableError extends Error {}

/** Headers for Task Manager API calls: the server key and the shared Admin account. */
export function taskManagerHeaders(session: TaskManagerSession, json = false): HeadersInit {
  return {
    ...adminApiHeaders(),
    "X-Task-Member": session.id,
    ...(json ? { "Content-Type": "application/json" } : {}),
  };
}

async function get<T>(session: TaskManagerSession, path: string): Promise<T | null> {
  let response: Response;
  try {
    response = await fetch(apiUrl(path), {
      headers: taskManagerHeaders(session),
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
  } catch (error) {
    console.error(`[tasks] Could not reach the API (${path}):`, error);
    throw new TaskManagerUnavailableError("The API is not reachable. Check that it is running and API_BASE_URL is set.");
  }

  if (response.status === 401) {
    // The Admin account was removed; it is recreated on the next request.
    resetTaskSession();
    throw new TaskManagerUnavailableError("Please reload the page.");
  }
  if (response.status === 404) return null;
  if (!response.ok) {
    console.error(`[tasks] API responded ${response.status} for ${path}`);
    throw new TaskManagerUnavailableError(
      response.status === 503 ? "The API rejected the server key. Check ADMIN_API_KEY in both apps." : "The API could not load tasks.",
    );
  }
  return (await response.json()) as T;
}

export async function getBoard(session: TaskManagerSession): Promise<TaskBoardResponse> {
  return (await get<TaskBoardResponse>(session, "/task-manager/board")) ?? { tasks: [], members: [], completedThisWeek: 0 };
}

export async function listTeam(session: TaskManagerSession): Promise<TeamMemberRecord[]> {
  return (await get<ListTeamMembersResponse>(session, "/task-manager/members"))?.members ?? [];
}

/** Every member with their responsibilities, including inactive ones (Team and Roles pages). */
export async function listAllTeam(session: TaskManagerSession): Promise<TeamMemberDetails[]> {
  return (await get<ListTeamDetailsResponse>(session, "/task-manager/members/all"))?.members ?? [];
}

export async function listTasks(session: TaskManagerSession, scope: "open" | "closed"): Promise<TaskRecord[]> {
  return (await get<ListTasksResponse>(session, `/task-manager/tasks?scope=${scope}`))?.tasks ?? [];
}

export async function getTask(session: TaskManagerSession, id: string): Promise<TaskRecord | null> {
  if (!/^[a-f0-9]{24}$/i.test(id)) return null;
  return (await get<{ task: TaskRecord }>(session, `/task-manager/tasks/${id}`))?.task ?? null;
}

export async function listActivity(session: TaskManagerSession): Promise<TaskActivityRecord[]> {
  return (await get<ListTaskActivityResponse>(session, "/task-manager/activity"))?.activity ?? [];
}
