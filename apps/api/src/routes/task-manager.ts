import type {
  AdminAccountResponse,
  ChecklistItem,
  ListTaskActivityResponse,
  ListTasksResponse,
  ListTeamDetailsResponse,
  ListTeamMembersResponse,
  MemberRoleField,
  SaveMemberRoleResponse,
  SaveTaskResponse,
  SaveTeamMemberResponse,
  TaskActivityRecord,
  TaskBoardResponse,
  TaskField,
  TaskHistoryEntry,
  TaskRecord,
  TeamMemberDetails,
  TeamMemberField,
  TeamMemberRecord,
} from "@statin/types";
import { randomBytes } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { isValidObjectId, Types } from "mongoose";
import {
  CLOSED_STATUSES,
  Task,
  TASK_STATUSES,
  type IChecklistItem,
  type ITaskHistory,
  type TaskStatusValue,
} from "../db/models/task.model.js";
import { TeamMember } from "../db/models/team-member.model.js";

/*
 * Task Manager (/tasks). Every route here sits behind requireAdminKey: only
 * the web server calls it, after checking the admin session. The whole team
 * signs in with the admin credentials and acts as the built-in Admin account,
 * sent as `X-Task-Member: <id>` and re-checked here.
 */

type StoredMember = {
  _id: Types.ObjectId;
  name?: string;
  username?: string;
  title?: string;
  responsibilities?: string[];
  active?: boolean;
  role?: "member" | "admin";
};

type StoredTask = {
  _id: Types.ObjectId;
  title: string;
  details?: string;
  status: TaskStatusValue;
  assignee: StoredMember | Types.ObjectId | null;
  createdBy: StoredMember | Types.ObjectId | null;
  assignedAt: Date;
  deadline?: Date | null;
  completedAt?: Date | null;
  updatedAt?: Date;
  checklist?: IChecklistItem[];
  history?: ITaskHistory[];
};

type Actor = { id: string; name: string };

/** Username of the built-in admin account; "@" keeps it apart from generated usernames. */
const ADMIN_USERNAME = "@admin";
const MEMBERS_ONLY = { role: { $ne: "admin" as const } };
const MEMBER_FIELDS = "name username title role active";
const MEMBER_DETAIL_FIELDS = `${MEMBER_FIELDS} responsibilities`;
const MAX_RESPONSIBILITIES = 30;
const BOARD_STATUSES = ["pending", "in_progress", "on_hold", "in_review", "completed"] as const;

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_CLOSED = 300;
const MAX_ACTIVITY = 150;
const MAX_CHECKLIST = 30;
const POPULATE = [
  { path: "assignee", select: MEMBER_FIELDS },
  { path: "createdBy", select: MEMBER_FIELDS },
];

function toMember(doc: StoredMember | Types.ObjectId | null | undefined): TeamMemberRecord {
  if (!doc || doc instanceof Types.ObjectId || !("name" in doc)) {
    return { id: doc ? String(doc) : "", name: "Former member", username: "", title: "", role: "member", active: false };
  }
  return {
    id: doc._id.toString(),
    name: doc.name ?? "",
    username: doc.username ?? "",
    title: doc.title ?? "",
    role: doc.role ?? "member",
    active: doc.active ?? true,
  };
}

function toMemberDetails(doc: StoredMember): TeamMemberDetails {
  return { ...toMember(doc), responsibilities: doc.responsibilities ?? [] };
}

function toHistory(entry: ITaskHistory): TaskHistoryEntry {
  return {
    at: new Date(entry.at).toISOString(),
    action: entry.action,
    byId: String(entry.by),
    byName: entry.byName,
    ...(entry.from !== undefined ? { from: entry.from } : {}),
    ...(entry.to !== undefined ? { to: entry.to } : {}),
    ...(entry.note ? { note: entry.note } : {}),
  };
}

function toChecklist(items: IChecklistItem[] | undefined): ChecklistItem[] {
  return (items ?? []).map((item) => ({ id: String(item._id), text: item.text, done: Boolean(item.done) }));
}

function toRecord(doc: StoredTask): TaskRecord {
  return {
    id: doc._id.toString(),
    title: doc.title,
    details: doc.details ?? "",
    status: doc.status,
    assignee: toMember(doc.assignee),
    createdBy: toMember(doc.createdBy),
    assignedAt: new Date(doc.assignedAt).toISOString(),
    deadline: doc.deadline ? new Date(doc.deadline).toISOString() : null,
    completedAt: doc.completedAt ? new Date(doc.completedAt).toISOString() : null,
    updatedAt: doc.updatedAt ? new Date(doc.updatedAt).toISOString() : "",
    checklist: toChecklist(doc.checklist),
    // Newest first.
    history: (doc.history ?? []).map(toHistory).reverse(),
  };
}

function actorOf(res: Response): Actor {
  return res.locals.actor as Actor;
}

function isClosed(status: TaskStatusValue) {
  return (CLOSED_STATUSES as readonly string[]).includes(status);
}

function parseDate(value: unknown) {
  const date = new Date(String(value ?? ""));
  return Number.isNaN(date.getTime()) ? null : date;
}

async function loadRecord(id: Types.ObjectId | string) {
  const saved = await Task.findById(id).populate(POPULATE).lean<StoredTask>();
  return saved ? toRecord(saved) : null;
}

/** Applies a status change to a loaded task, with history and completion time. */
function applyStatus(task: InstanceType<typeof Task>, status: TaskStatusValue, actor: Actor, now: Date, note?: string) {
  if (task.status === status) return false;
  task.history.push({
    at: now,
    action: "status",
    by: new Types.ObjectId(actor.id),
    byName: actor.name,
    from: task.status,
    to: status,
    ...(note ? { note } : {}),
  });
  task.completedAt = status === "completed" ? now : isClosed(status) ? task.completedAt ?? now : null;
  task.status = status;
  return true;
}

// ── Access: the shared admin account ────────────────────────────────────────
export async function requireTaskAdmin(req: Request, res: Response, next: NextFunction) {
  const id = req.get("x-task-member") ?? "";
  if (!isValidObjectId(id)) return res.status(401).json({ error: "Sign in again." });
  try {
    const member = await TeamMember.findOne({ _id: id, role: "admin", active: true }).select("name").lean<StoredMember>();
    if (!member) return res.status(401).json({ error: "Sign in again." });
    res.locals.actor = { id: member._id.toString(), name: member.name ?? "Admin" } satisfies Actor;
    return next();
  } catch (err) {
    console.error("[tasks] Access check failed:", err);
    return res.status(500).json({ error: "Could not check your access." });
  }
}

/**
 * The web server checks the /admin credentials, then calls this to get
 * (creating on first use) the built-in Admin account that tasks and history
 * are recorded under.
 */
export async function taskManagerAdminAccount(_req: Request, res: Response<AdminAccountResponse>) {
  try {
    const member = await TeamMember.findOneAndUpdate(
      { username: ADMIN_USERNAME },
      {
        $setOnInsert: { username: ADMIN_USERNAME, name: "Admin", title: "Super admin", role: "admin" },
        $set: { active: true },
      },
      { upsert: true, returnDocument: "after" },
    )
      .select(MEMBER_FIELDS)
      .lean<StoredMember>();
    return res.json({ status: "success", member: toMember(member) });
  } catch (err) {
    console.error("[tasks] Admin account failed:", err);
    return res.status(500).json({ status: "error", message: "Could not sign in right now." });
  }
}

// ── Team members ─────────────────────────────────────────────────────────────
/** Active members (board rows and assignee lists). */
export async function listTeamMembers(_req: Request, res: Response<ListTeamMembersResponse | { error: string }>) {
  try {
    const docs = await TeamMember.find({ active: true, ...MEMBERS_ONLY }).select(MEMBER_FIELDS).sort({ createdAt: 1 }).lean<StoredMember[]>();
    return res.json({ members: docs.map(toMember) });
  } catch (err) {
    console.error("[tasks] Failed to list members:", err);
    return res.status(500).json({ error: "Could not load the team." });
  }
}

/** Every member with their responsibilities, including inactive ones (Team and Roles pages). */
export async function listAllTeamMembers(_req: Request, res: Response<ListTeamDetailsResponse | { error: string }>) {
  try {
    const docs = await TeamMember.find({ ...MEMBERS_ONLY }).select(MEMBER_DETAIL_FIELDS).sort({ active: -1, createdAt: 1 }).lean<StoredMember[]>();
    return res.json({ members: docs.map(toMemberDetails) });
  } catch (err) {
    console.error("[tasks] Failed to list members:", err);
    return res.status(500).json({ error: "Could not load the team." });
  }
}

function parseMember(body: Record<string, unknown>) {
  const name = String(body.name ?? "").trim().replace(/\s+/g, " ");
  const title = String(body.title ?? "").trim();
  const active = body.active !== false;
  const errors: Partial<Record<TeamMemberField, string>> = {};
  if (name.length < 2 || name.length > 80) errors.name = "Enter a name between 2 and 80 characters.";
  if (title.length > 80) errors.title = "Keep the role under 80 characters.";
  return { name, title, active, errors };
}

/** A unique, readable username from the name, e.g. "rahul-v" or "rahul-v-2". */
async function uniqueUsername(name: string) {
  const base =
    name
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "member";
  for (let n = 1; n < 1000; n++) {
    const candidate = n === 1 ? base : `${base}-${n}`;
    if (!(await TeamMember.exists({ username: candidate }))) return candidate;
  }
  return `${base}-${randomBytes(3).toString("hex")}`;
}

export async function createTeamMember(req: Request, res: Response<SaveTeamMemberResponse>) {
  const { name, title, errors } = parseMember(req.body ?? {});
  if (Object.keys(errors).length > 0) {
    return res.status(422).json({ status: "error", message: "Check the highlighted fields.", errors });
  }
  try {
    const doc = await TeamMember.create({ name, title, username: await uniqueUsername(name), role: "member", active: true });
    return res.status(201).json({ status: "success", member: toMember(doc.toObject()) });
  } catch (err) {
    console.error("[tasks] Create member failed:", err);
    return res.status(500).json({ status: "error", message: "Could not add the team member." });
  }
}

export async function updateTeamMember(req: Request<{ id: string }>, res: Response<SaveTeamMemberResponse>) {
  if (!isValidObjectId(req.params.id)) return res.status(404).json({ status: "error", message: "Team member not found." });
  const { name, title, active, errors } = parseMember(req.body ?? {});
  if (Object.keys(errors).length > 0) {
    return res.status(422).json({ status: "error", message: "Check the highlighted fields.", errors });
  }
  try {
    const doc = await TeamMember.findOneAndUpdate(
      { _id: req.params.id, ...MEMBERS_ONLY },
      { name, title, active },
      { returnDocument: "after", runValidators: true },
    )
      .select(MEMBER_FIELDS)
      .lean<StoredMember>();
    if (!doc) return res.status(404).json({ status: "error", message: "Team member not found." });
    return res.json({ status: "success", member: toMember(doc) });
  } catch (err) {
    console.error("[tasks] Update member failed:", err);
    return res.status(500).json({ status: "error", message: "Could not save the team member." });
  }
}

/** Role and responsibilities (/tasks/roles). Leaves the name and board status alone. */
export async function updateMemberRole(req: Request<{ id: string }>, res: Response<SaveMemberRoleResponse>) {
  if (!isValidObjectId(req.params.id)) return res.status(404).json({ status: "error", message: "Team member not found." });

  const title = String(req.body?.title ?? "").trim();
  const raw: unknown = req.body?.responsibilities;
  const responsibilities = (Array.isArray(raw) ? raw : []).map((item) => String(item ?? "").trim()).filter(Boolean);
  const errors: Partial<Record<MemberRoleField, string>> = {};
  if (title.length > 80) errors.title = "Keep the role under 80 characters.";
  if (responsibilities.length > MAX_RESPONSIBILITIES) errors.responsibilities = `Keep it to ${MAX_RESPONSIBILITIES} responsibilities.`;
  else if (responsibilities.some((item) => item.length > 300)) errors.responsibilities = "Keep each responsibility under 300 characters.";
  if (Object.keys(errors).length > 0) {
    return res.status(422).json({ status: "error", message: "Check the highlighted fields.", errors });
  }

  try {
    const doc = await TeamMember.findOneAndUpdate(
      { _id: req.params.id, ...MEMBERS_ONLY },
      { title, responsibilities },
      { returnDocument: "after", runValidators: true },
    )
      .select(MEMBER_DETAIL_FIELDS)
      .lean<StoredMember>();
    if (!doc) return res.status(404).json({ status: "error", message: "Team member not found." });
    return res.json({ status: "success", member: toMemberDetails(doc) });
  } catch (err) {
    console.error("[tasks] Update role failed:", err);
    return res.status(500).json({ status: "error", message: "Could not save the role and responsibilities." });
  }
}

// ── Board ────────────────────────────────────────────────────────────────────
/** Open tasks and the team. */
export async function getBoard(_req: Request, res: Response<TaskBoardResponse | { error: string }>) {
  const now = Date.now();
  try {
    const [docs, members, completedThisWeek] = await Promise.all([
      // Done tasks go to the Bin (the closed list) as soon as they are finished.
      Task.find({ status: { $nin: CLOSED_STATUSES } })
        .sort({ createdAt: 1 })
        .populate(POPULATE)
        .lean<StoredTask[]>(),
      TeamMember.find({ active: true, ...MEMBERS_ONLY }).select(MEMBER_FIELDS).sort({ createdAt: 1 }).lean<StoredMember[]>(),
      Task.countDocuments({ status: "completed", completedAt: { $gte: new Date(now - 7 * DAY_MS) } }),
    ]);
    res.set("Cache-Control", "no-store");
    return res.json({ tasks: docs.map(toRecord), members: members.map(toMember), completedThisWeek });
  } catch (err) {
    console.error("[tasks] Failed to load board:", err);
    return res.status(500).json({ error: "Could not load the board." });
  }
}

// ── Tasks ────────────────────────────────────────────────────────────────────
/** "closed": finished tasks, newest first (the Completed archive). */
export async function listTasks(req: Request, res: Response<ListTasksResponse | { error: string }>) {
  const scope = req.query.scope === "closed" ? "closed" : "open";
  try {
    const query =
      scope === "open"
        ? Task.find({ status: { $nin: CLOSED_STATUSES } }).sort({ createdAt: 1 })
        : Task.find({ status: { $in: CLOSED_STATUSES } }).sort({ completedAt: -1, updatedAt: -1 }).limit(MAX_CLOSED);
    const docs = await query.populate(POPULATE).lean<StoredTask[]>();
    res.set("Cache-Control", "no-store");
    return res.json({ tasks: docs.map(toRecord) });
  } catch (err) {
    console.error("[tasks] Failed to list tasks:", err);
    return res.status(500).json({ error: "Could not load tasks." });
  }
}

export async function getTask(req: Request<{ id: string }>, res: Response<{ task: TaskRecord } | { error: string }>) {
  if (!isValidObjectId(req.params.id)) return res.status(404).json({ error: "Task not found." });
  try {
    const task = await loadRecord(req.params.id);
    if (!task) return res.status(404).json({ error: "Task not found." });
    res.set("Cache-Control", "no-store");
    return res.json({ task });
  } catch (err) {
    console.error("[tasks] Failed to load task:", err);
    return res.status(500).json({ error: "Could not load the task." });
  }
}

type Errors = Partial<Record<TaskField, string>>;

function parseChecklist(value: unknown, errors: Errors) {
  const items = (Array.isArray(value) ? value : [])
    .map((item) => String(item ?? "").trim())
    .filter(Boolean);
  if (items.length > MAX_CHECKLIST) errors.checklist = `Keep the checklist to ${MAX_CHECKLIST} items.`;
  else if (items.some((item) => item.length > 200)) errors.checklist = "Keep each checklist item under 200 characters.";
  return items.slice(0, MAX_CHECKLIST);
}

async function validateTaskBody(body: Record<string, unknown>) {
  const title = String(body.title ?? "").trim();
  const details = String(body.details ?? "").trim();
  const assigneeId = String(body.assigneeId ?? "");
  const rawDeadline = String(body.deadline ?? "").trim();
  const deadline = rawDeadline ? parseDate(rawDeadline) : null;
  const errors: Errors = {};

  if (title.length < 2 || title.length > 140) errors.title = "Enter a title between 2 and 140 characters.";
  if (details.length > 4000) errors.details = "Keep the details under 4,000 characters.";
  if (rawDeadline && !deadline) errors.deadline = "Pick a valid date and time.";
  const checklist = parseChecklist(body.checklist, errors);

  let assignee: StoredMember | null = null;
  if (!isValidObjectId(assigneeId)) errors.assigneeId = "Choose who the task is for.";
  else {
    assignee = await TeamMember.findOne({ _id: assigneeId, active: true, ...MEMBERS_ONLY }).select("name").lean<StoredMember>();
    if (!assignee) errors.assigneeId = "Choose an active team member.";
  }

  return { title, details, deadline, assignee, checklist, errors };
}

export async function createTask(req: Request, res: Response<SaveTaskResponse>) {
  const actor = actorOf(res);
  try {
    const { title, details, deadline, assignee, checklist, errors } = await validateTaskBody(req.body ?? {});
    if (Object.keys(errors).length > 0 || !assignee) {
      return res.status(422).json({ status: "error", message: "Check the highlighted fields.", errors });
    }

    const now = new Date();
    const doc = await Task.create({
      title,
      details,
      status: "pending",
      assignee: assignee._id,
      createdBy: actor.id,
      assignedAt: now,
      deadline,
      checklist: checklist.map((text) => ({ text, done: false })),
      history: [{ at: now, action: "created", by: actor.id, byName: actor.name, to: assignee.name }],
    });
    return res.status(201).json({ status: "success", task: (await loadRecord(doc._id))! });
  } catch (err) {
    console.error("[tasks] Create failed:", err);
    return res.status(500).json({ status: "error", message: "Could not create the task." });
  }
}

/** Title, details, assignee, deadline, checklist. */
export async function editTask(req: Request<{ id: string }>, res: Response<SaveTaskResponse>) {
  const actor = actorOf(res);
  if (!isValidObjectId(req.params.id)) return res.status(404).json({ status: "error", message: "Task not found." });

  try {
    const task = await Task.findById(req.params.id);
    if (!task) return res.status(404).json({ status: "error", message: "Task not found." });

    const { title, details, deadline, assignee, checklist, errors } = await validateTaskBody(req.body ?? {});
    if (Object.keys(errors).length > 0 || !assignee) {
      return res.status(422).json({ status: "error", message: "Check the highlighted fields.", errors });
    }

    const now = new Date();
    const by = new Types.ObjectId(actor.id);
    const changes: ITaskHistory[] = [];

    if (String(task.assignee) !== assignee._id.toString()) {
      const previous = await TeamMember.findById(task.assignee).select("name").lean<StoredMember>();
      changes.push({ at: now, action: "reassigned", by, byName: actor.name, from: previous?.name ?? "Former member", to: assignee.name ?? "" });
      task.assignee = assignee._id;
      task.assignedAt = now;
    }
    const previousDeadline = task.deadline ?? null;
    if ((previousDeadline?.getTime() ?? null) !== (deadline?.getTime() ?? null)) {
      changes.push({
        at: now,
        action: "deadline",
        by,
        byName: actor.name,
        from: previousDeadline?.toISOString() ?? "",
        to: deadline?.toISOString() ?? "",
      });
      task.deadline = deadline;
    }

    // Keep ticks on items whose text did not change.
    const previousItems = task.checklist.map((item) => ({ text: item.text, done: item.done }));
    const sameChecklist =
      previousItems.length === checklist.length && previousItems.every((item, index) => item.text === checklist[index]);
    if (task.title !== title || (task.details ?? "") !== details || !sameChecklist) {
      changes.push({ at: now, action: "edited", by, byName: actor.name });
      task.title = title;
      task.details = details;
      if (!sameChecklist) {
        const done = new Set(previousItems.filter((item) => item.done).map((item) => item.text));
        task.set("checklist", checklist.map((text) => ({ text, done: done.has(text) })));
      }
    }

    if (changes.length === 0) return res.status(422).json({ status: "error", message: "Nothing changed." });
    task.history.push(...changes);
    await task.save();
    return res.json({ status: "success", task: (await loadRecord(task._id))! });
  } catch (err) {
    console.error("[tasks] Edit failed:", err);
    return res.status(500).json({ status: "error", message: "Could not save the task." });
  }
}

/** Status change and/or a note (task page). */
export async function updateTaskStatus(req: Request<{ id: string }>, res: Response<SaveTaskResponse>) {
  const actor = actorOf(res);
  if (!isValidObjectId(req.params.id)) return res.status(404).json({ status: "error", message: "Task not found." });

  const status = String(req.body?.status ?? "") as TaskStatusValue;
  const note = String(req.body?.note ?? "").trim();
  if (!TASK_STATUSES.includes(status)) {
    return res.status(422).json({ status: "error", message: "Choose a status.", errors: { status: "Choose a status." } });
  }
  if (note.length > 1000) {
    return res.status(422).json({
      status: "error",
      message: "Keep the note under 1,000 characters.",
      errors: { note: "Keep the note under 1,000 characters." },
    });
  }

  try {
    const task = await Task.findById(req.params.id);
    if (!task) return res.status(404).json({ status: "error", message: "Task not found." });
    if (task.status === status && !note) {
      return res.status(422).json({
        status: "error",
        message: "Pick a new status or add a note.",
        errors: { status: "Pick a new status or add a note." },
      });
    }

    const now = new Date();
    if (!applyStatus(task, status, actor, now, note || undefined)) {
      task.history.push({ at: now, action: "note", by: new Types.ObjectId(actor.id), byName: actor.name, note });
    }
    await task.save();
    return res.json({ status: "success", task: (await loadRecord(task._id))! });
  } catch (err) {
    console.error("[tasks] Status update failed:", err);
    return res.status(500).json({ status: "error", message: "Could not update the task." });
  }
}

/** Drag and drop on the board: a new column, and/or a new member's row. */
export async function moveTask(req: Request<{ id: string }>, res: Response<SaveTaskResponse>) {
  const actor = actorOf(res);
  if (!isValidObjectId(req.params.id)) return res.status(404).json({ status: "error", message: "Task not found." });

  const status = String(req.body?.status ?? "") as TaskStatusValue;
  const assigneeId = String(req.body?.assigneeId ?? "");
  if (!(BOARD_STATUSES as readonly string[]).includes(status) || !isValidObjectId(assigneeId)) {
    return res.status(422).json({ status: "error", message: "Drop the task on a board column." });
  }

  try {
    const [task, assignee] = await Promise.all([
      Task.findById(req.params.id),
      TeamMember.findOne({ _id: assigneeId, active: true, ...MEMBERS_ONLY }).select("name").lean<StoredMember>(),
    ]);
    if (!task) return res.status(404).json({ status: "error", message: "Task not found." });
    if (!assignee) return res.status(422).json({ status: "error", message: "That team member is no longer active." });

    const now = new Date();
    let changed = false;
    if (String(task.assignee) !== assigneeId) {
      const previous = await TeamMember.findById(task.assignee).select("name").lean<StoredMember>();
      task.history.push({
        at: now,
        action: "reassigned",
        by: new Types.ObjectId(actor.id),
        byName: actor.name,
        from: previous?.name ?? "Former member",
        to: assignee.name ?? "",
      });
      task.assignee = assignee._id;
      task.assignedAt = now;
      changed = true;
    }
    changed = applyStatus(task, status, actor, now) || changed;

    if (changed) await task.save();
    return res.json({ status: "success", task: (await loadRecord(task._id))! });
  } catch (err) {
    console.error("[tasks] Move failed:", err);
    return res.status(500).json({ status: "error", message: "Could not move the task." });
  }
}

/** Tick or untick one checklist item. */
export async function toggleChecklistItem(req: Request<{ id: string; itemId: string }>, res: Response<SaveTaskResponse>) {
  if (!isValidObjectId(req.params.id) || !isValidObjectId(req.params.itemId)) {
    return res.status(404).json({ status: "error", message: "Checklist item not found." });
  }
  try {
    const task = await Task.findOneAndUpdate(
      { _id: req.params.id, "checklist._id": req.params.itemId },
      { $set: { "checklist.$.done": req.body?.done === true } },
      { returnDocument: "after" },
    ).select("_id");
    if (!task) return res.status(404).json({ status: "error", message: "Checklist item not found." });
    return res.json({ status: "success", task: (await loadRecord(task._id))! });
  } catch (err) {
    console.error("[tasks] Checklist update failed:", err);
    return res.status(500).json({ status: "error", message: "Could not update the checklist." });
  }
}

export async function deleteTask(req: Request<{ id: string }>, res: Response) {
  if (!isValidObjectId(req.params.id)) return res.status(404).json({ error: "Task not found." });
  try {
    const doc = await Task.findByIdAndDelete(req.params.id);
    if (!doc) return res.status(404).json({ error: "Task not found." });
    return res.status(204).end();
  } catch (err) {
    console.error("[tasks] Delete failed:", err);
    return res.status(500).json({ error: "Could not delete the task." });
  }
}

// ── Activity: every history entry across tasks, newest first ─────────────────
export async function listTaskActivity(_req: Request, res: Response<ListTaskActivityResponse | { error: string }>) {
  try {
    const rows = await Task.aggregate<{ _id: Types.ObjectId; title: string; history: ITaskHistory }>([
      { $project: { title: 1, history: 1 } },
      { $unwind: "$history" },
      { $sort: { "history.at": -1 } },
      { $limit: MAX_ACTIVITY },
    ]);
    const activity: TaskActivityRecord[] = rows.map((row) => ({
      ...toHistory(row.history),
      taskId: row._id.toString(),
      taskTitle: row.title,
    }));
    res.set("Cache-Control", "no-store");
    return res.json({ activity });
  } catch (err) {
    console.error("[tasks] Failed to list activity:", err);
    return res.status(500).json({ error: "Could not load activity." });
  }
}
