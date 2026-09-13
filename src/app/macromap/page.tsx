import type { Metadata } from "next";
import MacroMapWorkspace from "@/features/macromap/workspace";
export const metadata: Metadata = {
  title: "MacroMap · Finish Five",
  description:
    "Design sixteen Ableton macros, effect chains and parameter mappings locally.",
};
export default function MacroMapPage() {
  return <MacroMapWorkspace />;
}
