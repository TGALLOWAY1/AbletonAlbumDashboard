import { FeatureLink as Link } from "@/components/feature-link";
import { headers } from "next/headers";
import { AudioLines } from "lucide-react";
import { SidebarNav } from "@/components/sidebar-nav";
import { SidebarFocusPanel } from "@/components/sidebar-focus-panel";
import { SidebarStats } from "@/components/sidebar-stats";
import { SidebarChrome } from "@/components/sidebar-chrome";

export async function Sidebar() {
  const localFeature =
    (await headers()).get("x-finish-five-local-feature") === "macromap";
  return (
    <aside className="hidden h-screen w-64 shrink-0 flex-col gap-5 border-r border-border bg-surface-2/60 px-4 py-5 sticky top-0 overflow-y-auto md:flex">
      <Link href="/" className="flex items-center gap-2.5">
        <span className="flex h-9 w-9 items-center justify-center rounded-md bg-primary/15 text-primary">
          <AudioLines className="h-4.5 w-4.5" />
        </span>
        <span className="flex flex-col leading-tight">
          <span className="text-sm font-semibold tracking-wide">
            FINISH FIVE
          </span>
          <span className="text-[11px] text-muted-foreground">
            Finish more music.
          </span>
        </span>
      </Link>

      <SidebarNav />

      {localFeature ? (
        <section className="rounded-lg border border-border p-4 text-xs text-muted-foreground">
          <p className="font-semibold text-foreground">MacroMap workspace</p>
          <p className="mt-2">
            Racks and screenshots stay in this browser. Export a full backup to
            keep a portable copy.
          </p>
        </section>
      ) : (
        <>
          <SidebarChrome focusPanel={<SidebarFocusPanel />} />
          <SidebarStats />
        </>
      )}
    </aside>
  );
}
