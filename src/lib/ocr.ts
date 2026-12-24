/**
 * Tries to read the national ID number from a photo of the card. Runs in the browser (nothing is sent to a third party;
 * only the OCR language file is downloaded the first time). The result is a SUGGESTION: staff must confirm it.
 */
export async function readIdNumber(file: File): Promise<string | null> {
  if (!file.type.startsWith('image/')) return null;
  try {
    const { createWorker } = await import('tesseract.js');
    const worker = await createWorker('eng');
    const { data } = await worker.recognize(file);
    await worker.terminate();
    return pickIdNumber(data.text);
  } catch {
    return null;
  }
}

/** Looks for an 8-character code that mixes letters and digits (the usual Malawi national ID format). */
export function pickIdNumber(text: string): string | null {
  const cleaned = text.toUpperCase().replace(/[^A-Z0-9\s]/g, ' ');
  const tokens = cleaned.split(/\s+/).filter(Boolean);
  const good = tokens.filter((t) => /^[A-Z0-9]{8}$/.test(t) && /[A-Z]/.test(t) && /[0-9]/.test(t));
  if (good.length) return good[0];
  // the number is sometimes split by a space, e.g. "BS5R ZKH2"
  for (let i = 0; i < tokens.length - 1; i++) {
    const j = tokens[i] + tokens[i + 1];
    if (/^[A-Z0-9]{8}$/.test(j) && /[A-Z]/.test(j) && /[0-9]/.test(j)) return j;
  }
  return null;
}
