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
