"use client";
import { useState } from "react";
import { Grid2X2, Undo2, Redo2, ChevronLeft, SlidersHorizontal } from "lucide-react";
import { useWorkspace } from "./use-workspace";
import { createMacro, createRack, duplicateRack, moveMacro } from "./commands";
import { type Rack } from "./model";
import { Action, Field, MacroGrid, Modal } from "./ui";
import { MacroEditor } from "./macros";
import "./workspace.css";
export default function MacroMapWorkspace() {
  const store = useWorkspace();
  const [rackId,setRackId] = useState<string | null>(null);
  const [selected,setSelected] = useState<string | null>(null);
  const [mode,setMode] = useState<"Edit" | "Preview">("Edit");
  const [arrange,setArrange] = useState(false);
  const [dialog,setDialog] = useState<{ title:string; message:string; action:(value:string) => void; name?:string } | null>(null);
  const rack = store.library.racks.find(r => r.id === rackId);
  const macro = rack?.macros.find(m => m.id === selected);
  const confirm = (title:string,message:string,action:() => void) => setDialog({title,message,action});
  async function edit(change:(r:Rack)=>void) { if(!rack) return false; return store.execute(lib => { const r=lib.racks.find(r=>r.id===rack.id)!; change(r); r.updatedAt = new Date().toISOString(); }); }
  const openRack = (r:Rack) => { setRackId(r.id); setSelected(r.slots.find(Boolean) ?? null); };
  const newRack = () => setDialog({title:"Create rack",message:"Start with sixteen empty macro slots.",name:"",action:name => { const r=createRack(name); void store.execute(l=>{l.racks.push(r);}).then(ok=>{if(ok)openRack(r);}); }});
  function select(slot:number) { if(!rack) return; const id=rack.slots[slot]; if(id) { setSelected(id); return; } setDialog({ title:`Name macro ${slot+1}`,message:"A name is all you need to start.",name:"",action:name=>void edit(r=>{ const m=createMacro(r,slot,name); setSelected(m.id); }) }); }
  return <div className="mm"><header className="mm-header"><div className="mm-brand"><SlidersHorizontal size={25}/><div><h1>MacroMap</h1><p className="mm-eyebrow">Rack designer</p></div></div><div className="mm-row"><span className="mm-save" role="status">{store.status}</span>{rack && <div className="mm-segment">{(["Edit","Preview"] as const).map(m=><button key={m} aria-pressed={m===mode} onClick={()=>{setMode(m);setArrange(false);}}>{m}</button>)}</div>}</div></header>
    {store.error && <div role="alert" className="mm-warning"><p>{store.error}</p><div className="mm-row"><Action onClick={()=>void store.retry()}>Retry save</Action><Action onClick={()=>{const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([JSON.stringify(store.library)],{type:"application/json"}));a.download="macromap-recovery.json";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);}}>Export recovery JSON</Action><Action onClick={()=>confirm("Reload saved library?","Export your unsaved draft first. Reloading discards that draft.",()=>void store.reload())}>Reload saved</Action></div></div>}
    <fieldset disabled={store.busy || !store.ready || !!store.error} className="mm-workspace">
    {!rack ? <><div className="mm-section-head"><div><h2>Your racks</h2><p className="mm-help">Design the controls. Build the rack in Ableton.</p></div><Action primary onClick={newRack}>+ New rack</Action></div>{store.ready && !store.library.racks.length && <section className="mm-empty"><Grid2X2 size={35}/><h2>Make room for your next idea.</h2><p>Sixteen macros, one intentional layout. Add effects and map the parameters that shape your sound.</p><Action primary onClick={newRack}>Create your first rack</Action></section>}<div className="mm-library">{store.library.racks.map(r=><article className="mm-panel" key={r.id}><button className="mm-rack-open" onClick={()=>openRack(r)}><h2>{r.name}</h2><p className="mm-eyebrow">{r.macros.length} macros · {r.devices.length} effects · {r.mappings.length} mappings</p></button><MacroGrid rack={r} selected={null} compact select={()=>openRack(r)}/><div className="mm-row mm-wrap"><Action onClick={()=>setDialog({title:"Rename rack",message:"Give this rack a useful name.",name:r.name,action:name=>void store.execute(l=>{l.racks.find(x=>x.id===r.id)!.name=name;})})}>Rename</Action><Action onClick={()=>void store.execute(l=>{l.racks.push(duplicateRack(r));})}>Duplicate</Action><Action onClick={()=>confirm("Delete rack?",`Remove ${r.name}, ${r.mappings.length} mappings and ${r.pins.length} pins from this library. Undo is available during this session.`,()=>void store.execute(l=>{l.racks=l.racks.filter(x=>x.id!==r.id);}))}>Delete</Action></div></article>)}</div></> : <><div className="mm-rack-bar"><Action onClick={()=>setRackId(null)} aria-label="Back to rack library"><ChevronLeft size={16}/>Racks</Action><div className="mm-rack-title"><h2>{rack.name}</h2><p className="mm-eyebrow">{rack.macros.length} macros · {rack.devices.length} effects · {rack.mappings.length} mappings</p></div><div className="mm-row"><Action disabled={!store.canUndo} aria-label="Undo" onClick={()=>void store.history("undo")}><Undo2 size={17}/></Action><Action disabled={!store.canRedo} aria-label="Redo" onClick={()=>void store.history("redo")}><Redo2 size={17}/></Action></div></div>
    <section className="mm-panel mm-overview"><div className="mm-section-head"><h2>Macro layout</h2><Action onClick={()=>{setArrange(!arrange);setMode("Edit");}}>{arrange?"Done arranging":"Arrange"}</Action></div>{arrange && <p className="mm-help">Drag to swap on desktop, or select a macro and use “Move to slot…”.</p>}<MacroGrid rack={rack} selected={selected} select={select} arrange={arrange} move={(id,slot)=>void edit(r=>moveMacro(r,id,slot))}/></section>
    {macro ? <MacroEditor key={`${macro.id}-${mode}-${macro.value}`} rack={rack} macro={macro} edit={edit} mode={mode} confirm={confirm}/> : <section className="mm-empty mm-empty-small"><h2>Start with a name.</h2><p>Select any of the sixteen slots to create your first macro.</p></section>}
    </>}
    {!rack && <div className="mm-row"><Action disabled={!store.canUndo} onClick={()=>void store.history("undo")}>Undo</Action><Action disabled={!store.canRedo} onClick={()=>void store.history("redo")}>Redo</Action></div>}
    </fieldset>
    {dialog && <Modal title={dialog.title} description={dialog.message} close={()=>setDialog(null)}><form onSubmit={e=>{e.preventDefault();const value=String(new FormData(e.currentTarget).get("name")??"").trim();dialog.action(value);setDialog(null);}}>{dialog.name !== undefined && <Field label="Name"><input name="name" required autoFocus maxLength={160} defaultValue={dialog.name}/></Field>}<div className="mm-row"><Action onClick={()=>setDialog(null)}>Cancel</Action><Action primary type="submit">{dialog.name!==undefined?"Save":"Confirm"}</Action></div></form></Modal>}
  </div>;
}
