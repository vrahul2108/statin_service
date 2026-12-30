import { Schema, model, Document } from "mongoose";

// ── Team members in the Task Manager (/tasks) ────────────────────────────────
// Added on /tasks/team. Each active member gets a row on the board. The team
// signs in with the admin credentials, recorded as the built-in Admin account.
export interface ITeamMember extends Document {
  name: string;
  /** Generated from the name (unique); a stable seed for avatars. */
  username: string;
  /** Job title shown next to the name. */
  title: string;
  /** What this person is responsible for, one entry per line on /tasks/roles. */
  responsibilities: string[];
  /** Inactive members are hidden from the board and cannot be assigned new tasks. */
  active: boolean;
  /** "admin" is the built-in account everyone signs in as; it is never an assignee. */
  role: "member" | "admin";
  createdAt: Date;
  updatedAt: Date;
}

const TeamMemberSchema = new Schema<ITeamMember>(
  {
    name:         { type: String, required: true, trim: true, maxlength: 80 },
    username:     { type: String, required: true, trim: true, lowercase: true, maxlength: 64, unique: true },
    title:        { type: String, default: "", trim: true, maxlength: 80 },
    responsibilities: { type: [String], default: [] },
    active:       { type: Boolean, default: true },
    role:         { type: String, enum: ["member", "admin"], default: "member" },
  },
  { timestamps: true, collection: "team_members" },
);

export const TeamMember = model<ITeamMember>("TeamMember", TeamMemberSchema);
