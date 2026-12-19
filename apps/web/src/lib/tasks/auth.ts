import "server-only";
import type { AdminAccountResponse } from "@statin/types";
import { connection } from "next/server";
import { adminApiHeaders, apiUrl } from "@/lib/api";

/**
 * /tasks has no sign-in (by the owner's choice): every change is recorded under
 * the built-in Admin account, which the API creates on first use. /tasks is
 * kept out of search engines (robots.txt and noindex), but anyone with the
 * link can see and change tasks.
 */
export type TaskManagerSession = { id: string; name: string };

let account: TaskManagerSession | null = null;

/** The shared Admin account (looked up once per server process). */
export async function requireTaskSession(): Promise<TaskManagerSession> {
  // Request-time only: never baked into a prerendered page.
  await connection();
  if (account) return account;

  let data: AdminAccountResponse | null = null;
  try {
    const response = await fetch(apiUrl("/task-manager/admin"), {
      method: "POST",
      headers: { ...adminApiHeaders(), "Content-Type": "application/json" },
      body: "{}",
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    data = (await response.json().catch(() => null)) as AdminAccountResponse | null;
  } catch (error) {
    console.error("[tasks] Could not reach the API:", error);
  }
  if (!data || data.status !== "success") {
    throw new Error("The Task Manager API is not reachable. Check that it is running and API_BASE_URL and ADMIN_API_KEY are set.");
  }
  account = { id: data.member.id, name: data.member.name };
  return account;
}

/** Forget the cached account (the API said it no longer exists). */
export function resetTaskSession() {
  account = null;
}
