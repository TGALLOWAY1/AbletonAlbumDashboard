"use client";
import { type ButtonHTMLAttributes, type ReactNode, useEffect, useRef } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { type Rack } from "./model";
export function Action({ children, primary, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean }) {
  return <button type="button" {...props} className={`mm-action ${primary ? "mm-primary" : ""} ${props.className ?? ""}`}>{children}</button>;
}
export function Field({ label, children }: { label: string; children: ReactNode }) { return <label className="mm-field"><span>{label}</span>{children}</label>; }
export function Modal({ title, description, children, close }: { title: string; description?: string; children: ReactNode; close: () => void }) {
  const closeRef = useRef(close);
  useEffect(() => { closeRef.current = close; }, [close]);
  useEffect(() => {
    let pushed = false;
    const timer = setTimeout(() => { window.history.pushState({ ...window.history.state, macroMapEditor: true }, "", window.location.href); pushed = true; }, 0);
    const back = () => closeRef.current(); window.addEventListener("popstate", back);
    return () => { clearTimeout(timer); window.removeEventListener("popstate", back); if (pushed && window.history.state?.macroMapEditor) window.history.back(); };
  }, []);
  return <Dialog open onOpenChange={open => { if (!open) close(); }}><DialogContent className="mm mm-modal"><DialogTitle>{title}</DialogTitle><DialogDescription>{description ?? "Changes are saved in this browser."}</DialogDescription>{children}</DialogContent></Dialog>;
}
export function Knob({ value, large = false }: { value: number; large?: boolean }) {
  const a = (-135 + value * 270) * Math.PI / 180;
  return <svg viewBox="0 0 64 64" className={large ? "mm-knob mm-knob-large" : "mm-knob"} aria-hidden="true"><circle cx="32" cy="32" r="23" fill="none" stroke="var(--mm-border)" strokeWidth="4" strokeDasharray="108.4 144.6" transform="rotate(135 32 32)"/><circle cx="32" cy="32" r="23" fill="none" stroke="var(--mm-accent)" strokeWidth="4" strokeDasharray={`${108.4 * value} 144.6`} transform="rotate(135 32 32)"/><circle cx="32" cy="32" r="17" fill="var(--mm-muted)"/><line x1="32" y1="32" x2={32 + Math.sin(a) * 20} y2={32 - Math.cos(a) * 20} stroke="var(--mm-text)" strokeWidth="3" strokeLinecap="round"/></svg>;
}
export function MacroGrid({ rack, selected, select, arrange = false, move, compact = false }: { rack: Rack; selected: string | null; select: (slot: number) => void; arrange?: boolean; move?: (id: string, slot: number) => void; compact?: boolean }) {
  return <div className={`mm-grid ${compact ? "mm-grid-compact" : ""}`} aria-label="16 macro slots, eight columns and two rows" data-testid="macro-grid">{rack.slots.map((id, index) => {
    const m = rack.macros.find(m => m.id === id);
    return <button key={index} type="button" className={`mm-cell ${id && id === selected ? "mm-selected" : ""}`} aria-label={`Slot ${index + 1}: ${m?.name ?? "Empty"}`} aria-pressed={!!id && id === selected} onClick={() => select(index)} draggable={arrange && !!id} onDragStart={e => { if(id) e.dataTransfer.setData("text/macromap",id); }} onDragOver={e => { if(arrange) { e.preventDefault(); e.currentTarget.classList.add("mm-drop"); } }} onDragLeave={e => e.currentTarget.classList.remove("mm-drop")} onDrop={e => { e.preventDefault(); e.currentTarget.classList.remove("mm-drop"); const from = e.dataTransfer.getData("text/macromap"); if(arrange && rack.macros.some(m => m.id === from)) move?.(from,index); }}>
      <span className="mm-slot">{index + 1}</span><span className="mm-macro-name" title={m?.name}>{m ? m.shortLabel || m.name : "—"}</span><Knob value={m?.value ?? 0}/><span className="mm-value">{m ? `${Math.round(m.value * 100)}%` : "+"}</span>
    </button>;
  })}</div>;
}
