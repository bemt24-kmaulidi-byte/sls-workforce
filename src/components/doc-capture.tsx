'use client';
import { useRef, useState } from 'react';
import { Camera, FileText, ImageUp, Plus, X } from 'lucide-react';
import { compressImage } from '@/lib/storage';

/** One kind of paper (CV, certificates, letter...). Take several photos with the camera, or choose files. */
export function DocSlot({
  label, hint, files, onChange, multi = false,
}: { label: string; hint?: string; files: File[]; onChange: (f: File[]) => void; multi?: boolean }) {
  const cam = useRef<HTMLInputElement>(null);
  const pick = useRef<HTMLInputElement>(null);
  const [urls] = useState(() => new Map<File, string>());
  const add = async (list: FileList | null) => {
    if (!list) return;
    const next: File[] = [];
    for (const f of Array.from(list)) next.push(await compressImage(f));
    onChange(multi ? [...files, ...next] : next.slice(0, 1));
  };
  const thumb = (f: File) => {
    if (!f.type.startsWith('image/')) return null;
    if (!urls.has(f)) urls.set(f, URL.createObjectURL(f));
    return urls.get(f)!;
  };
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3 transition hover:border-sls-300 hover:shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-slate-900">{label}</p>
          {hint && <p className="text-xs text-slate-500">{hint}</p>}
        </div>
        <div className="flex shrink-0 gap-1.5">
          <button type="button" className="btn-primary btn-sm" onClick={() => cam.current?.click()}>
            {files.length && multi ? <Plus className="h-4 w-4" /> : <Camera className="h-4 w-4" />} {files.length && multi ? 'Add page' : 'Photo'}
          </button>
          <button type="button" className="btn-secondary btn-sm" onClick={() => pick.current?.click()}>
            <ImageUp className="h-4 w-4" /> File
          </button>
        </div>
      </div>
      {files.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {files.map((f, i) => (
            <div key={i} className="group relative h-20 w-16 overflow-hidden rounded-md border border-slate-200 bg-slate-50">
              {thumb(f) ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={thumb(f)!} alt={`${label} page ${i + 1}`} className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full flex-col items-center justify-center p-1 text-center text-[10px] text-slate-500">
                  <FileText className="mb-1 h-5 w-5" /> <span className="line-clamp-2 break-all">{f.name}</span>
                </div>
              )}
              <button type="button" aria-label="Remove" onClick={() => onChange(files.filter((_, j) => j !== i))}
                className="absolute right-0.5 top-0.5 rounded-full bg-black/60 p-0.5 text-white">
                <X className="h-3 w-3" />
              </button>
            </div>
          ))}
          {multi && files.filter((f) => f.type.startsWith('image/')).length > 1 && (
            <p className="self-end text-xs text-slate-500">Photos are saved together as one PDF.</p>
          )}
        </div>
      )}
      <input ref={cam} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { void add(e.target.files); e.target.value = ''; }} />
      <input ref={pick} type="file" multiple={multi} accept=".pdf,.jpg,.jpeg,.png,.doc,.docx" className="hidden" onChange={(e) => { void add(e.target.files); e.target.value = ''; }} />
    </div>
  );
}

/** Several photos of one paper become one PDF; other files are kept as they are. */
export async function packFiles(files: File[], baseName: string): Promise<File[]> {
  const images = files.filter((f) => f.type.startsWith('image/'));
  const others = files.filter((f) => !f.type.startsWith('image/'));
  if (images.length < 2) return files;
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  for (let i = 0; i < images.length; i++) {
    const url = URL.createObjectURL(images[i]);
    const img = await new Promise<HTMLImageElement>((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = url; });
    const canvas = document.createElement('canvas');
    canvas.width = img.width; canvas.height = img.height;
    canvas.getContext('2d')!.drawImage(img, 0, 0);
    const data = canvas.toDataURL('image/jpeg', 0.8);
    URL.revokeObjectURL(url);
    const r = Math.min((W - 40) / img.width, (H - 40) / img.height);
    const w = img.width * r, h = img.height * r;
    if (i > 0) doc.addPage();
    doc.addImage(data, 'JPEG', (W - w) / 2, (H - h) / 2, w, h);
  }
  const blob = doc.output('blob');
  return [new File([blob], `${baseName}.pdf`, { type: 'application/pdf' }), ...others];
}
