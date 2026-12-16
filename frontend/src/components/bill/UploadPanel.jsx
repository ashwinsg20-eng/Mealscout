import { useEffect, useRef, useState } from 'react';
import { Camera, Crop, ImageUp, RefreshCw, ScanLine, Trash2, AlertCircle } from 'lucide-react';
import { ACCEPT, loadBillImage, exportCropped } from '../../utils/bill.js';

const NO_CROP = { top: 0, bottom: 0, left: 0, right: 0 };

/**
 * Choose / capture / drop a bill screenshot, preview it, optionally crop out personal details,
 * then hand a cropped, metadata-free Blob to onScan. Nothing is uploaded before "Scan Bill".
 */
export default function UploadPanel({ onScan, busy, scanning }) {
  const fileRef = useRef(null);
  const camRef = useRef(null);
  const [img, setImg] = useState(null); // { url, width, height, type, img, name, size }
  const [err, setErr] = useState('');
  const [over, setOver] = useState(false);
  const [crop, setCrop] = useState(NO_CROP);
  const [cropOpen, setCropOpen] = useState(false);
  const [preparing, setPreparing] = useState(false);

  useEffect(() => () => img && URL.revokeObjectURL(img.url), [img]);

  const take = async (file) => {
    setErr('');
    try {
      const r = await loadBillImage(file);
      setImg({ ...r, name: file.name, size: file.size });
      setCrop(NO_CROP);
      setCropOpen(false);
    } catch (e) {
      setErr(e.message);
    }
  };
  const onPick = (e) => {
    const f = e.target.files?.[0];
    e.target.value = ''; // allow picking the same file again
    if (f) take(f);
  };
  const onDrop = (e) => {
    e.preventDefault();
    setOver(false);
    const files = [...(e.dataTransfer?.files || [])];
    if (files.length > 1) setErr('Drop one screenshot at a time. The first file was used.');
    if (files[0]) take(files[0]);
  };
  const remove = () => {
    setImg(null);
    setErr('');
    setCrop(NO_CROP);
    setCropOpen(false);
  };
  const scan = async () => {
    if (!img) return;
    setPreparing(true);
    setErr('');
    setCropOpen(false);
    try {
      const blob = await exportCropped(img.img, img.type, crop);
      onScan(blob);
    } catch (e) {
      setErr(e.message);
    } finally {
      setPreparing(false);
    }
  };
  const cropped = crop.top + crop.bottom + crop.left + crop.right > 0;
  const setSide = (k) => (e) => setCrop((c) => ({ ...c, [k]: Math.min(Number(e.target.value), 90 - (k === 'top' ? c.bottom : k === 'bottom' ? c.top : k === 'left' ? c.right : c.left)) }));

  const pickers = (
    <>
      <input ref={fileRef} type="file" accept={ACCEPT} className="sr-only" onChange={onPick} tabIndex={-1} aria-hidden />
      <input ref={camRef} type="file" accept="image/*" capture="environment" className="sr-only" onChange={onPick} tabIndex={-1} aria-hidden />
    </>
  );

  if (!img) {
    return (
      <div>
        {pickers}
        <div
          className="ms-bs-drop flex flex-col items-center px-4 py-9 text-center sm:py-16"
          data-over={over}
          onDragOver={(e) => (e.preventDefault(), setOver(true))}
          onDragLeave={() => setOver(false)}
          onDrop={onDrop}
        >
          <ImageUp className="h-10 w-10 text-leaf dark:text-sage" strokeWidth={1.4} aria-hidden />
          <h2 className="mt-3 text-3xl text-ms-ink">Upload your food bill</h2>
          <p className="mt-1 max-w-xs text-sm text-ms-slate">
            <span className="sm:hidden">Pick a screenshot or take a photo of the bill.</span>
            <span className="hidden sm:inline">Drag & drop a screenshot here, or choose one from your device.</span> JPG, PNG or WebP, up to 10 MB.
          </p>
          <div className="mt-5 flex w-full max-w-md flex-col gap-2 sm:flex-row">
            <button type="button" className="ms-bs-btn flex min-h-[50px] flex-1 items-center justify-center gap-2 px-4" onClick={() => fileRef.current?.click()} disabled={busy}>
              <ImageUp className="h-5 w-5" aria-hidden /> Choose Screenshot
            </button>
            <button type="button" className="ms-bs-ghost flex min-h-[50px] flex-1 items-center justify-center gap-2 px-4" onClick={() => camRef.current?.click()} disabled={busy}>
              <Camera className="h-5 w-5" aria-hidden /> Take photo
            </button>
          </div>
        </div>
        {err && <ErrorLine>{err}</ErrorLine>}
      </div>
    );
  }

  return (
    <div>
      {pickers}
      <div className="grid gap-4 sm:grid-cols-[minmax(0,240px)_1fr]">
        <div className="relative mx-auto w-full max-w-[260px] overflow-hidden rounded-2xl border border-[#DDD8C8] bg-white dark:border-[#31473A]">
          <img src={img.url} alt="Preview of your uploaded bill" className="block max-h-[420px] w-full object-contain" />
          {/* crop overlay: dimmed areas are not uploaded */}
          {cropped && (
            <div className="pointer-events-none absolute inset-0" aria-hidden>
              <div className="absolute inset-x-0 top-0 bg-[#163D2B]/60" style={{ height: crop.top + '%' }} />
              <div className="absolute inset-x-0 bottom-0 bg-[#163D2B]/60" style={{ height: crop.bottom + '%' }} />
              <div className="absolute left-0 bg-[#163D2B]/60" style={{ top: crop.top + '%', bottom: crop.bottom + '%', width: crop.left + '%' }} />
              <div className="absolute right-0 bg-[#163D2B]/60" style={{ top: crop.top + '%', bottom: crop.bottom + '%', width: crop.right + '%' }} />
              <div className="absolute border-2 border-[#9DBF9F]" style={{ top: crop.top + '%', bottom: crop.bottom + '%', left: crop.left + '%', right: crop.right + '%' }} />
            </div>
          )}
          {scanning && (
            <div className="pointer-events-none absolute inset-0 bg-[#287A4D]/10" aria-hidden>
              <div className="ms-a-bs-sweep" />
            </div>
          )}
        </div>
        <div className="min-w-0 space-y-3">
          <div>
            <p className="truncate text-sm font-semibold">{img.name || 'Bill screenshot'}</p>
            <p className="text-[13px] text-ms-slate">
              {img.width}×{img.height}px · {(img.size / 1048576).toFixed(2)} MB · stays on this device until you tap Scan Bill
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="ms-bs-ghost flex h-10 items-center gap-1.5 px-3 text-sm" onClick={() => setCropOpen((o) => !o)} aria-expanded={cropOpen} disabled={busy}>
              <Crop className="h-4 w-4" aria-hidden /> {cropOpen ? 'Done cropping' : 'Crop'}
            </button>
            <button type="button" className="ms-bs-ghost flex h-10 items-center gap-1.5 px-3 text-sm" onClick={() => fileRef.current?.click()} disabled={busy}>
              <RefreshCw className="h-4 w-4" aria-hidden /> Replace
            </button>
            <button type="button" className="ms-bs-ghost flex h-10 items-center gap-1.5 px-3 text-sm text-red-600 dark:text-red-400" onClick={remove} disabled={busy}>
              <Trash2 className="h-4 w-4" aria-hidden /> Remove
            </button>
          </div>
          {cropOpen && (
            <fieldset className="rounded-2xl border border-[#E3DFCF] p-3 dark:border-[#26392E]">
              <legend className="px-1 text-[13px] font-semibold text-[#163D2B] dark:text-sage">Crop out your name, address or phone number</legend>
              {[
                ['top', 'Top'],
                ['bottom', 'Bottom'],
                ['left', 'Left'],
                ['right', 'Right'],
              ].map(([k, label]) => (
                <label key={k} className="flex items-center gap-3 py-1 text-[13px]">
                  <span className="w-12 text-ms-slate">{label}</span>
                  <input type="range" min="0" max="60" step="1" value={crop[k]} onChange={setSide(k)} className="ms-range ms-range-violet flex-1" style={{ '--ms-pct': (crop[k] / 60) * 100 + '%' }} aria-label={`Crop ${label.toLowerCase()} edge, percent`} />
                  <span className="w-9 text-right tabular-nums">{crop[k]}%</span>
                </label>
              ))}
              {cropped && <button type="button" className="mt-1 text-[13px] font-semibold text-[#287A4D] underline" onClick={() => setCrop(NO_CROP)}>Reset crop</button>}
            </fieldset>
          )}
          <button type="button" className="ms-bs-btn flex h-12 w-full items-center justify-center gap-2 px-4 text-base" onClick={scan} disabled={busy || preparing}>
            <ScanLine className="h-5 w-5" aria-hidden /> {preparing ? 'Preparing image…' : 'Scan Bill'}
          </button>
          <p className="text-[13px] leading-snug text-ms-slate">
            The image is read on MealScout’s own server (no third-party OCR), held in memory only and discarded after reading. Location data in the photo is removed before upload.
          </p>
        </div>
      </div>
      {err && <ErrorLine>{err}</ErrorLine>}
    </div>
  );
}

export const ErrorLine = ({ children }) => (
  <p role="alert" className="mt-3 flex items-start gap-2 rounded-2xl bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">
    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> <span>{children}</span>
  </p>
);
