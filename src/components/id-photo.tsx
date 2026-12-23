'use client';
import { useEffect, useRef, useState } from 'react';
import { BadgeCheck, Camera, ImageUp, ShieldAlert, X } from 'lucide-react';
import { supabase } from '@/lib/supabase/client';
import { useQuery } from '@/lib/hooks';
import { compressImage, validateFile } from '@/lib/storage';
import { Badge } from './ui';

/** Take a photo with the phone camera (or choose a file) for one side of a national ID. */
export function IdPhotoPicker({
  label, file, onChange, error,
}: { label: string; file: File | null; onChange: (f: File | null) => void; error?: string }) {
  const camRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (!file || !file.type.startsWith('image/')) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const pick = async (f?: File) => {
    if (!f) return;
    const small = await compressImage(f);
    const bad = validateFile(small);
    setProblem(bad);
    if (!bad) onChange(small);
  };

  return (
    <div>
      <p className="label">{label}</p>
      <div className="flex min-h-[170px] flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 p-3 text-center">
        {file ? (
          <div className="w-full">
            {preview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={preview} alt={label} className="mx-auto max-h-44 rounded-lg object-contain" />
            ) : (
              <p className="py-6 text-sm text-slate-600">{file.name}</p>
            )}
            <div className="mt-2 flex items-center justify-center gap-3 text-xs text-slate-500">
              <span>{(file.size / 1024).toFixed(0)} KB</span>
              <button type="button" onClick={() => { onChange(null); setProblem(null); }} className="inline-flex items-center gap-1 text-red-600 hover:underline">
                <X className="h-3.5 w-3.5" /> Remove
              </button>
            </div>
          </div>
        ) : (
          <>
            <Camera className="mb-2 h-8 w-8 text-slate-400" />
            <div className="flex flex-wrap justify-center gap-2">
              <button type="button" className="btn-primary btn-sm" onClick={() => camRef.current?.click()}>
                <Camera className="h-4 w-4" /> Take photo
              </button>
              <button type="button" className="btn-secondary btn-sm" onClick={() => fileRef.current?.click()}>
                <ImageUp className="h-4 w-4" /> Choose file
              </button>
            </div>
            <p className="mt-2 text-xs text-slate-500">Lay the ID flat in good light so every detail can be read.</p>
          </>
        )}
      </div>
      <input ref={camRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }} />
      <input ref={fileRef} type="file" accept="image/*,.pdf" className="hidden" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }} />
      {(problem || error) && <p className="mt-1 text-xs text-red-600">{problem || error}</p>}
    </div>
  );
}

/** Small badge: is a national ID on file for this person? */
export function IdStatus({ candidateId }: { candidateId: string }) {
  const { data } = useQuery(async () => {
    const { count } = await supabase
      .from('documents')
      .select('id', { count: 'exact', head: true })
      .eq('candidate_id', candidateId)
      .like('doc_type', 'National ID%');
    return count ?? 0;
  }, [candidateId]);
  if (data === null) return null;
  return data > 0 ? (
    <Badge tone="green" className="gap-1"><BadgeCheck className="h-3.5 w-3.5" /> National ID on file</Badge>
  ) : (
    <Badge tone="amber" className="gap-1"><ShieldAlert className="h-3.5 w-3.5" /> National ID missing</Badge>
  );
}
