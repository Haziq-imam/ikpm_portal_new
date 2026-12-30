// Crop, turn and brighten one picture before it is saved.
import React, { useEffect, useRef, useState } from 'react';
import { RotateCw, Trash2 } from 'lucide-react';
import { Modal } from '../../components/common/Modal';
import { useRun } from '../../ui';

const MAX_SIDE = 1600;
const WHOLE = { x: 0, y: 0, w: 1, h: 1 };

export const PictureEditor: React.FC<{
  source: Blob;
  onApply: (picture: Blob) => Promise<unknown>;
  onClose: () => void;
  onRemove?: () => void;
}> = ({ source, onApply, onClose, onRemove }) => {
  const canvas = useRef<HTMLCanvasElement>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const [bitmap, setBitmap] = useState<ImageBitmap | null>(null);
  const [turns, setTurns] = useState(0);
  const [light, setLight] = useState(100);
  const [crop, setCrop] = useState(WHOLE);
  const [broken, setBroken] = useState(false);
  const { busy, run } = useRun();

  useEffect(() => {
    createImageBitmap(source).then(setBitmap).catch(() => setBroken(true));
  }, [source]);

  useEffect(() => {
    const el = canvas.current;
    if (!el || !bitmap) return;
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const w = Math.round(bitmap.width * scale);
    const h = Math.round(bitmap.height * scale);
    el.width = turns % 2 ? h : w;
    el.height = turns % 2 ? w : h;
    const ctx = el.getContext('2d')!;
    ctx.filter = `brightness(${light}%)`;
    ctx.translate(el.width / 2, el.height / 2);
    ctx.rotate((turns * Math.PI) / 2);
    ctx.drawImage(bitmap, -w / 2, -h / 2, w, h);
  }, [bitmap, turns, light]);

  const point = (e: React.PointerEvent) => {
    const box = canvas.current!.getBoundingClientRect();
    const clamp = (n: number) => Math.min(1, Math.max(0, n));
    return { x: clamp((e.clientX - box.left) / box.width), y: clamp((e.clientY - box.top) / box.height) };
  };
  const drag = (e: React.PointerEvent) => {
    if (!start.current) return;
    const a = start.current;
    const b = point(e);
    setCrop({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) });
  };

  const apply = () =>
    run(async () => {
      const full = canvas.current!;
      // A click without dragging keeps the whole picture
      const c = crop.w < 0.03 || crop.h < 0.03 ? WHOLE : crop;
      const out = document.createElement('canvas');
      out.width = Math.max(1, Math.round(c.w * full.width));
      out.height = Math.max(1, Math.round(c.h * full.height));
      const ctx = out.getContext('2d')!;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, out.width, out.height);
      ctx.drawImage(full, c.x * full.width, c.y * full.height, out.width, out.height, 0, 0, out.width, out.height);
      const blob = await new Promise<Blob | null>((resolve) => out.toBlob(resolve, 'image/jpeg', 0.85));
      if (!blob) throw new Error('This picture could not be saved.');
      await onApply(blob);
    }, 'Picture saved').then((ok) => ok && onClose());

  return (
    <Modal isOpen center onClose={() => !busy && onClose()} title="Crop and adjust" maxWidth="640px">
      {broken ? <p className="error-hint">This file is not a picture that can be opened.</p> : (
        <>
          <p className="form-hint">Drag on the picture to choose the part to keep.</p>
          <div className="crop-stage">
            <div
              className="crop-box"
              onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); start.current = point(e); setCrop({ ...start.current, w: 0, h: 0 }); }}
              onPointerMove={drag}
              onPointerUp={() => (start.current = null)}
            >
              <canvas ref={canvas} />
              {crop.w > 0 && <div className="crop-area" style={{ left: `${crop.x * 100}%`, top: `${crop.y * 100}%`, width: `${crop.w * 100}%`, height: `${crop.h * 100}%` }} />}
            </div>
          </div>
          <div className="crop-tools">
            <button type="button" className="btn btn-sm btn-secondary" onClick={() => { setTurns((turns + 1) % 4); setCrop(WHOLE); }}><RotateCw size={14} /> Rotate</button>
            <label>Brightness <input type="range" min={60} max={160} value={light} onChange={(e) => setLight(Number(e.target.value))} /></label>
            <button type="button" className="btn btn-sm btn-secondary" onClick={() => { setCrop(WHOLE); setLight(100); setTurns(0); }}>Reset</button>
          </div>
        </>
      )}
      <div className="crop-actions">
        {onRemove && <button type="button" className="btn btn-danger" disabled={busy} onClick={onRemove}><Trash2 size={14} /> Remove picture</button>}
        <button type="button" className="btn btn-primary" disabled={busy || !bitmap} onClick={apply}>{busy ? 'Saving…' : 'Save picture'}</button>
      </div>
    </Modal>
  );
};
