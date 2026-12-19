import { redirect } from "next/navigation";

// /tasks no longer needs a sign-in; old links to the login page open the dashboard.
export default function TaskManagerLoginPage() {
  redirect("/tasks");
}
