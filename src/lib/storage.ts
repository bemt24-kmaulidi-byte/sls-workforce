import { supabase } from './supabase/client';

export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const ALLOWED_EXT = ['pdf', 'jpg', 'jpeg', 'png', 'doc', 'docx', 'xls', 'xlsx'];

export type DocOwner = {
  candidate_id?: string;
  employee_id?: string;
  leave_id?: string;
  availability_id?: string;
};

export function validateFile(file: File): string | null {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (!ALLOWED_EXT.includes(ext)) return `Allowed file types: ${ALLOWED_EXT.join(', ')}`;
  if (file.size > MAX_FILE_BYTES) return 'File is too large (maximum 10 MB)';
  return null;
}

/** Uploads a file to the private "documents" bucket and records it in the documents table. */
export async function uploadDocument(file: File, docType: string, owner: DocOwner, userId: string) {
  const problem = validateFile(file);
  if (problem) throw new Error(problem);
  const folder = owner.candidate_id ?? owner.employee_id ?? owner.leave_id ?? owner.availability_id ?? 'misc';
  const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const path = `${folder}/${crypto.randomUUID()}-${safe}`;
  const up = await supabase.storage.from('documents').upload(path, file, { contentType: file.type || undefined });
  if (up.error) throw up.error;
  const { error } = await supabase.from('documents').insert({
    ...owner,
    doc_type: docType,
    file_name: file.name,
    storage_path: path,
    size_bytes: file.size,
    uploaded_by: userId,
  });
  if (error) {
    await supabase.storage.from('documents').remove([path]);
    throw error;
  }
}

/** Opens a document using a short-lived signed link. */
export async function openDocument(path: string) {
  const { data, error } = await supabase.storage.from('documents').createSignedUrl(path, 60);
  if (error || !data) throw error ?? new Error('Could not open the file');
  window.open(data.signedUrl, '_blank', 'noopener');
}

export async function deleteDocument(id: string, path: string) {
  const { error } = await supabase.from('documents').delete().eq('id', id);
  if (error) throw error;
  await supabase.storage.from('documents').remove([path]);
}

/** Shrinks a phone photo (often 4-8 MB) to a clear but small JPEG before it is uploaded. */
export async function compressImage(file: File, maxSide = 1800, quality = 0.82): Promise<File> {
  if (!file.type.startsWith('image/')) return file;
  try {
    const url = URL.createObjectURL(file);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = url;
    });
    URL.revokeObjectURL(url);
    const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob: Blob | null = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', quality));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' });
  } catch {
    return file;
  }
}
