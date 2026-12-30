import { Router } from "express";
import { listInquiries, requireAdminKey } from "./admin.js";
import { listSentEmails } from "./emails.js";
import { submitInquiry } from "./inquiry.js";
import {
  createMailTemplate,
  deleteMailTemplate,
  listMailTemplates,
  updateMailTemplate,
} from "./mail-templates.js";
import { getOutreachSender, sendOutreach } from "./outreach.js";
import {
  createTask,
  createTeamMember,
  deleteTask,
  editTask,
  getBoard,
  getTask,
  listAllTeamMembers,
  listTaskActivity,
  listTasks,
  listTeamMembers,
  moveTask,
  requireTaskAdmin,
  taskManagerAdminAccount,
  toggleChecklistItem,
  updateTaskStatus,
  updateMemberRole,
  updateTeamMember,
} from "./task-manager.js";
import {
  createTestimonial,
  deleteTestimonial,
  listAllTestimonials,
  listPublishedTestimonials,
  updateTestimonial,
} from "./testimonials.js";

export const router = Router();

// Health check
router.get("/health", (_req, res) => {
  res.json({ status: "ok", ts: new Date().toISOString() });
});

// Inquiry submission (public, called by the web app's contact form)
router.post("/inquiry", submitInquiry);

// Stored inquiries (admin only, server-to-server with ADMIN_API_KEY)
router.get("/inquiries", requireAdminKey, listInquiries);

// Testimonials: published list is public (home page); management is admin only
router.get("/testimonials", listPublishedTestimonials);
router.get("/admin/testimonials", requireAdminKey, listAllTestimonials);
router.post("/admin/testimonials", requireAdminKey, createTestimonial);
router.put("/admin/testimonials/:id", requireAdminKey, updateTestimonial);
router.delete("/admin/testimonials/:id", requireAdminKey, deleteTestimonial);

// Outreach mail (admin only): one SMTP message per recipient
router.get("/admin/outreach/sender", requireAdminKey, getOutreachSender);
router.post("/admin/outreach", requireAdminKey, sendOutreach);

// Mail templates (admin only): saved subjects and messages for outreach
router.get("/admin/mail-templates", requireAdminKey, listMailTemplates);
router.post("/admin/mail-templates", requireAdminKey, createMailTemplate);
router.put("/admin/mail-templates/:id", requireAdminKey, updateMailTemplate);
router.delete("/admin/mail-templates/:id", requireAdminKey, deleteMailTemplate);

// Sent mail history (admin only): every stored email, newest first
router.get("/admin/emails", requireAdminKey, listSentEmails);

// Task Manager (/tasks). Server-to-server only; the team signs in with the admin
// credentials and acts as the built-in Admin account (X-Task-Member).
const tasks = requireTaskAdmin;
router.post("/task-manager/admin", requireAdminKey, taskManagerAdminAccount);
router.get("/task-manager/board", requireAdminKey, tasks, getBoard);
router.get("/task-manager/members", requireAdminKey, tasks, listTeamMembers);
router.get("/task-manager/members/all", requireAdminKey, tasks, listAllTeamMembers);
router.post("/task-manager/members", requireAdminKey, tasks, createTeamMember);
router.put("/task-manager/members/:id", requireAdminKey, tasks, updateTeamMember);
router.put("/task-manager/members/:id/role", requireAdminKey, tasks, updateMemberRole);
router.get("/task-manager/tasks", requireAdminKey, tasks, listTasks);
router.post("/task-manager/tasks", requireAdminKey, tasks, createTask);
router.get("/task-manager/tasks/:id", requireAdminKey, tasks, getTask);
router.put("/task-manager/tasks/:id", requireAdminKey, tasks, editTask);
router.delete("/task-manager/tasks/:id", requireAdminKey, tasks, deleteTask);
router.put("/task-manager/tasks/:id/status", requireAdminKey, tasks, updateTaskStatus);
router.put("/task-manager/tasks/:id/move", requireAdminKey, tasks, moveTask);
router.put("/task-manager/tasks/:id/checklist/:itemId", requireAdminKey, tasks, toggleChecklistItem);
router.get("/task-manager/activity", requireAdminKey, tasks, listTaskActivity);
