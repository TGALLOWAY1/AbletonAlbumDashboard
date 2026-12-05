"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { useToast } from "@/components/toast";
import {
  type AudioPreview,
  type TemplateItem,
} from "@/lib/data/templates";
import { useTemplateValues } from "@/lib/template-value";
import { TemplateDetailPanel } from "./template-detail-panel";
import type { TemplateAction } from "./types";

const DESKTOP_TOAST = "Desktop integration required to open local files.";

function TemplatePageInner({ initial }: { initial: TemplateItem }) {
  const router = useRouter();
  const { toast } = useToast();
  const [item, setItem] = React.useState(initial);
  const { values, setValue } = useTemplateValues();
  const notesRef = React.useRef<HTMLTextAreaElement | null>(null);

  const updateNotes = (_id: string, notes: string) =>
    setItem((prev) => ({
      ...prev,
      notes,
      updatedAt: new Date().toISOString(),
    }));

  const handleAction = (action: TemplateAction) => {
    switch (action) {
      case "open-template":
      case "open-in-finder":
      case "reveal-template":
        toast(DESKTOP_TOAST);
        return;
      case "duplicate":
        toast(`Duplicated "${item.name}"`);
        return;
      case "edit-notes":
        notesRef.current?.focus();
        return;
      case "archive":
        toast(`Archived "${item.name}"`);
        return;
      case "delete":
        toast(`Delete from the templates list, not the detail page.`);
        return;
      default:
        return;
    }
  };

  const handlePreviewPlay = (_t: TemplateItem, preview: AudioPreview) => {
    toast(`Playing preview: ${preview.name}`);
  };

  return (
    <div className="@container">
      <div className="mx-auto flex max-w-3xl flex-col gap-4 @4xl:max-w-6xl">
        <div className="flex items-center justify-between">
          <BackLink fallback="/templates" label="All templates" />
        </div>

        <TemplateDetailPanel
          ref={notesRef}
          item={item}
          value={values[item.id] ?? null}
          onBack={() => router.push("/templates")}
          onAction={handleAction}
          onNotesChange={updateNotes}
          onValueChange={setValue}
          onPreviewPlay={handlePreviewPlay}
        />
      </div>
    </div>
  );
}

export function TemplatePageView({ template }: { template: TemplateItem }) {
  return <TemplatePageInner initial={template} />;
}
