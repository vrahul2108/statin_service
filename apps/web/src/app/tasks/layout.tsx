import type { Metadata } from "next";

export const metadata: Metadata = {
  title: { default: "Tasks", template: "%s · Statin tasks" },
  robots: { index: false, follow: false },
};

export default function TaskManagerLayout({ children }: LayoutProps<"/tasks">) {
  return (
    <>
      {/* The site's page background is dark (marketing pages); keep it light behind the board. */}
      <style>{"html{background:var(--color-paper)}"}</style>
      <main id="main" className="flex min-h-svh flex-1 flex-col bg-paper">
        {children}
      </main>
    </>
  );
}
