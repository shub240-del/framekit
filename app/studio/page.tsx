"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { formats, type Kit } from "../../lib/kit-format";
import { ClientKits } from "./client-kits";

const sample = "/campaign.webp";
function position(focal: number, total: number, cropped: number) {
  const travel = total - cropped;
  return travel > 0 ? 100 * Math.min(travel, Math.max(0, focal * total - cropped / 2)) / travel : 50;
}

export default function Studio() {
  const [kit,setKit] = useState<Kit | null>(null);
  const presets = kit?.outputs ?? formats;
  const [file, setFile] = useState<File>();
  const [source, setSource] = useState(sample);
  const [point, setPoint] = useState({ x: 0.5, y: 0.5 });
  const [size, setSize] = useState({ width: 4, height: 5 });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [locked, setLocked] = useState(false);
  const picker = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (source !== sample) return () => URL.revokeObjectURL(source);
  }, [source]);

  function loadImage(selected?: File) {
    if (!selected) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(selected.type) || selected.size > 4_000_000) {
      setNotice("Choose a JPEG, PNG, or WebP up to 4 MB.");
      return;
    }
    setNotice("");
    setFile(selected);
    setSource(URL.createObjectURL(selected));
    setPoint({ x: 0.5, y: 0.5 });
  }

  function updatePoint(event: React.PointerEvent<HTMLDivElement>) {
    const bounds = event.currentTarget.getBoundingClientRect();
    setPoint({
      x: Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)),
      y: Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height)),
    });
  }

  async function exportSet() {
    setBusy(true);
    setNotice("");
    setLocked(false);
    try {
      const image = file ?? await fetch(sample).then((response) => {
        if (!response.ok) throw new Error("The sample image could not be loaded.");
        return response.blob();
      });
      const formData = new FormData();
      if (!image) throw new Error("Choose an image to export.");
      formData.append("image", image, file?.name ?? "campaign.webp");
      formData.append("x", String(point.x));
      formData.append("y", String(point.y));
      if (kit) formData.append("kit",kit.id);
      const response = await fetch("/api/export", { method: "POST", body: formData });
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        if (response.status === 401 || response.status === 403) {
          setLocked(true);
          throw new Error("An active Framekit licence is required to export.");
        }
        throw new Error(typeof result?.error === "string" ? result.error : "The export failed. Try again.");
      }
      const url = URL.createObjectURL(await response.blob());
      const download = document.createElement("a");
      download.href = url;
      download.download = kit ? `${kit.prefix}-export.zip` : "framekit-export.zip";
      download.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNotice(`Exported ${presets.length} JPEG${presets.length === 1 ? "" : "s"} in one ZIP.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "The export failed. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="section-shell studio">
      <div className="studio-heading">
        <div><div className="section-label"><span /> FRAMEKIT STUDIO</div><h1>Build a campaign pack</h1><p>Set the focal point and reuse the export settings for your client.</p></div>
        <button type="button" className="button button-primary" onClick={exportSet} disabled={busy}>{busy ? "Preparing ZIP…" : "Export JPEGs"}</button>
      </div>
      <div className="studio-status" aria-live="polite">{notice}{locked && <Link href="/account?return=studio"> Go to your account</Link>}</div>
      <ClientKits selected={kit} onSelect={setKit} />
      <div className="studio-grid">
        <section className="studio-panel" aria-labelledby="source-heading">
          <div className="studio-panel-heading"><h2 id="source-heading">Source image</h2><span>{file ? "UPLOAD" : "SAMPLE"}</span></div>
          <div className="source-stage" onDragOver={(event) => event.preventDefault()} onDrop={(event) => {
            event.preventDefault();
            loadImage(event.dataTransfer.files[0]);
          }}>
            <div className="source-image" onPointerDown={(event) => {
              event.currentTarget.setPointerCapture(event.pointerId);
              updatePoint(event);
            }} onPointerMove={(event) => {
              if (event.currentTarget.hasPointerCapture(event.pointerId)) updatePoint(event);
            }}>
              {/* Uploaded image previews use a local object URL. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={source} alt={file ? "Source artwork" : "Sample athletic campaign artwork"} onLoad={(event) => setSize({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })} onError={() => setNotice("This image could not be opened. Try another file.")} />
              <span className="focus-dot" style={{ left: `${point.x * 100}%`, top: `${point.y * 100}%` }} aria-hidden="true" />
            </div>
          </div>
          <div className="source-actions">
            <input type="file" accept="image/jpeg,image/png,image/webp" ref={picker} hidden onChange={(event) => {
              loadImage(event.target.files?.[0]);
              event.target.value = "";
            }} />
            <button className="button button-outline" type="button" onClick={() => picker.current?.click()}>Upload image <span aria-hidden="true">↥</span></button>
            {file && <button className="text-link" type="button" onClick={() => {
              setFile(undefined);
              setSource(sample);
              setNotice("");
              setPoint({ x: 0.5, y: 0.5 });
            }}>Use sample</button>}
          </div>
          <div className="focus-controls">
            <label>Horizontal focus <input type="range" min="0" max="100" value={Math.round(point.x * 100)} onChange={(event) => setPoint({ ...point, x: Number(event.target.value) / 100 })} /></label>
            <label>Vertical focus <input type="range" min="0" max="100" value={Math.round(point.y * 100)} onChange={(event) => setPoint({ ...point, y: Number(event.target.value) / 100 })} /></label>
          </div>
        </section>
        <section className="studio-panel preview-panel" aria-labelledby="preview-heading">
          <div className="studio-panel-heading"><h2 id="preview-heading">Export previews</h2><span>{presets.length} JPEG {presets.length === 1 ? "FILE" : "FILES"}</span></div>
          <div className="preset-grid">
            {presets.map((preset) => {
              const scale = Math.max(preset.width / size.width, preset.height / size.height);
              const x = position(point.x, size.width, preset.width / scale);
              const y = position(point.y, size.height, preset.height / scale);
              return <div className="preset" key={preset.name}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={source} style={{ aspectRatio: `${preset.width}/${preset.height}`, objectPosition: `${x}% ${y}%` }} alt={`${preset.name} crop of source image`} />
                <strong>{preset.name}</strong><span>{preset.width} × {preset.height}</span>
              </div>;
            })}
          </div>
          <div className="preview-note">Preview is free. <Link href="/#pricing">Get a licence</Link> to download the ZIP.</div>
        </section>
      </div>
    </main>
  );
}
