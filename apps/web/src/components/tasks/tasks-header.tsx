import type { ReactNode } from "react";
import { SideDrawer, type DrawerLink } from "@/components/tasks/side-drawer";
import { Logo } from "@/components/ui/logo";

const links: DrawerLink[] = [
  {
    id: "board",
    label: "Task dashboard",
    href: "/tasks",
    icon: <path d="M2.5 3h3.5v10H2.5zM7 3h3v6.5H7zM11 3h2.5v4H11z" />,
  },
  {
    id: "team",
    label: "Team",
    href: "/tasks/team",
    icon: <path d="M1.5 13c0-2 2-3.2 4.5-3.2S10.5 11 10.5 13M6 7.5a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4ZM10.5 3.3a2.2 2.2 0 0 1 0 4.2M12 9.9c1.5.4 2.5 1.4 2.5 3.1" />,
  },
  {
    id: "roles",
    label: "Roles & responsibilities",
    href: "/tasks/roles",
    icon: <path d="M3.5 2.5h9v11h-9zM5.75 5.5h.01M7.75 5.5h2.75M5.75 8h.01M7.75 8h2.75M5.75 10.5h.01M7.75 10.5h2.75" />,
  },
];

export type TasksSection = "board" | "team" | "roles";

/** Slim top bar for every /tasks page; navigation lives in the right-hand drawer. */
export function TasksHeader({
  title,
  active,
  actions,
  signedIn = true,
}: {
  title: string;
  active?: TasksSection;
  actions?: ReactNode;
  signedIn?: boolean;
}) {
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-white/85 backdrop-blur">
      <div className="flex h-14 items-center gap-4 px-4 sm:px-6">
        <span className="shrink-0">
          <Logo tone="light" />
        </span>
        <span aria-hidden="true" className="h-5 w-px bg-line" />
        <h1 className="min-w-0 truncate text-sm font-medium text-ink">{title}</h1>
        <div className="ml-auto flex items-center gap-2">
          {actions}
          {signedIn ? (
            <SideDrawer
              links={links}
              active={active}
            />
          ) : null}
        </div>
      </div>
    </header>
  );
}

export function TasksUnavailable({ message }: { message: string }) {
  return (
    <div className="px-4 py-10 sm:px-6">
      <div role="alert" className="mx-auto max-w-3xl rounded-3xl border border-danger/30 bg-white p-8">
        <p className="t-eyebrow text-danger">Tasks unavailable</p>
        <p className="mt-3 text-lg font-medium">{message}</p>
        <p className="mt-2 text-sm text-mist">
          Tasks are stored in MongoDB through the Statin API. Start it with <code className="font-mono">npm run dev:api</code> and
          reload this page.
        </p>
      </div>
    </div>
  );
}

export function TasksSkeleton({ title, active }: { title: string; active?: TasksSection }) {
  return (
    <>
      <TasksHeader title={title} active={active} signedIn={false} />
      <div aria-busy="true" aria-label={`Loading ${title.toLowerCase()}`} className="space-y-3 px-4 py-6 sm:px-6">
        <div className="h-16 animate-pulse rounded-2xl bg-line/70" />
        {[0, 1, 2, 3].map((row) => (
          <div key={row} className="h-32 animate-pulse rounded-2xl bg-line/50" />
        ))}
      </div>
    </>
  );
}
