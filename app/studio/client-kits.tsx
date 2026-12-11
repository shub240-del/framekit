"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { fileStem, formats, parseKit, type Kit, type KitDraft } from "../../lib/kit-format";

const blank = (): KitDraft => ({name:"",prefix:"",outputs:formats.map(output => ({...output}))});

export function ClientKits({ selected, onSelect }: {selected:Kit | null; onSelect:(kit:Kit | null)=>void}) {
  const [kits,setKits] = useState<Kit[]>([]);
  const [working,setWorking] = useState<KitDraft>(blank);
  const [loading,setLoading] = useState(true);
  const [guest,setGuest] = useState(false);
  const [saving,setSaving] = useState(false);
  const [message,setMessage] = useState("");
  const [editing,setEditing] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/kits",{signal:controller.signal}).then(async response => {
      if (response.status === 401) { setGuest(true); return; }
      if (!response.ok) throw new Error();
      const data = await response.json() as {kits:Kit[]};
      setKits(data.kits);
    }).catch(() => {
      if (!controller.signal.aborted) setMessage("Couldn’t load your kits. Reload the studio to try again.");
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  },[]);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const draft = parseKit(working);
    if (!draft) { setMessage("Add a kit name, filename prefix, and unique output labels. Each dimension must be 128–2048 px."); return; }
    setSaving(true);
    setMessage("");
    try {
      const response = await fetch("/api/kits",{
        method:"POST", headers:{"Content-Type":"application/json"},
        body:JSON.stringify({...draft,id:editing ? selected?.id : undefined}),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.kit) throw new Error(data?.error ?? "Couldn’t save your kit.");
      const kit = data.kit as Kit;
      setKits(items => [...items.filter(item => item.id !== kit.id),kit].sort((a,b) => a.name.localeCompare(b.name)));
      onSelect(kit);
      setWorking(kit);
      setEditing(false);
      setMessage("Kit saved and applied to your export previews.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Couldn’t save your kit.");
    } finally { setSaving(false); }
  }

  return <section className="studio-panel kits-panel" aria-labelledby="kits-heading">
    <div className="studio-panel-heading"><h2 id="kits-heading">Client export kits</h2></div>
    <div className="kits-content">
      <p>Save a client’s dimensions and filename prefix once. Apply the same kit to their next campaign image.</p>
      {loading ? <p role="status">Loading client kits…</p> : guest ? <Link className="button button-outline" href="/account?return=studio">Sign in to save a kit</Link> : <>
        <div className="kit-picker">
          <label>Export kit<select value={selected?.id ?? ""} disabled={saving || editing} onChange={event => {
            const kit = kits.find(item => item.id === event.target.value) ?? null;
            onSelect(kit);
            setWorking(kit ?? blank());
            setMessage("");
          }}><option value="">Standard social formats</option>{kits.map(kit => <option key={kit.id} value={kit.id}>{kit.name}</option>)}</select></label>
          <button className="button button-outline" type="button" disabled={saving} onClick={() => {
            if (editing) { setWorking(selected ?? blank()); setEditing(false); }
            else { onSelect(null); setWorking(blank()); setEditing(true); }
            setMessage("");
          }}>{editing ? "Close editor" : "New kit"}</button>
          {selected && !editing && <button className="button button-outline" type="button" onClick={() => {setWorking(selected);setEditing(true);}}>Edit kit</button>}
        </div>
        {editing && <form className="kit-form" onSubmit={save}>
          <div className="kit-names">
            <label>Kit name<input required maxLength={48} value={working.name} placeholder="Client campaign" onChange={event => setWorking({...working,name:event.target.value})} /></label>
            <label>Filename prefix<input required maxLength={40} value={working.prefix} placeholder="client-launch" onChange={event => setWorking({...working,prefix:event.target.value})} /></label>
          </div>
          {working.outputs.map((output,index) => <fieldset className="kit-output" key={index}>
            <legend>Output {index+1}</legend>
            <label>Label<input required maxLength={30} value={output.name} onChange={event => setWorking({...working,outputs:working.outputs.map((item,i) => i===index?{...item,name:event.target.value}:item)})} /></label>
            {(["width","height"] as const).map(axis => <label key={axis}>{axis === "width" ? "Width (px)" : "Height (px)"}<input type="number" min={128} max={2048} required value={output[axis] || ""} onChange={event => setWorking({...working,outputs:working.outputs.map((item,i) => i===index?{...item,[axis]:Number(event.target.value)}:item)})} /></label>)}
            {working.outputs.length>1 && <button type="button" className="text-link" aria-label={`Remove output ${index+1}`} onClick={() => setWorking({...working,outputs:working.outputs.filter((_,i) => i!==index)})}>Remove</button>}
          </fieldset>)}
          <p className="kit-filename">Example filename <code>{fileStem(working.prefix) || "client"}-{fileStem(working.outputs[0].name)||"output"}-{working.outputs[0].width}x{working.outputs[0].height}.jpg</code></p>
          <div className="hero-actions">
            <button type="submit" className="button button-primary" disabled={saving}>{saving ? "Saving…" : "Save and apply"}</button>
            {working.outputs.length<3 && <button type="button" className="button button-outline" disabled={saving} onClick={() => setWorking({...working,outputs:[...working.outputs,{name:"",width:1080,height:1080}]})}>Add output</button>}
          </div>
        </form>}
      </>}
      <p role="status" className="kit-message">{message}</p>
    </div>
  </section>;
}
