/** Opens a PDF where it was chosen. The file, its password and the personal details on it stay there. */
import { isDemat, readDemat } from './demat.js';
import { isNote, readNote } from './contractNote.js';

const locked = message => Object.assign(new Error(message), { needsPassword: true });
export async function pagesOf(bytes, password) {
  const { getDocumentProxy } = await import('unpdf');
  let file;
  try { file = await getDocumentProxy(new Uint8Array(bytes), { password: password || undefined, verbosity: 0 }); } catch (error) {
    if (error?.name === 'PasswordException') throw locked(password ? 'That password does not open this file' : 'This file has a password. For a contract note or a statement of NSDL or CDSL it is usually your PAN in capitals. For CAMS and KFintech it is the one you chose');
    throw new Error('That PDF is damaged');
  }
  try {
    const pages = [];
    for (let number = 1; number <= file.numPages; number += 1) {
      const { items } = await (await file.getPage(number)).getTextContent();
      // Words that stand at an angle are watermarks.
      pages.push(items.filter(item => item.str?.trim() && Math.abs(item.transform[1]) < 0.01).map(item => ({ text: item.str, x: item.transform[4], y: item.transform[5], w: item.width, h: item.height })));
    }
    return pages;
  } finally { await (file.loadingTask?.destroy?.() ?? file.destroy?.()); }
}
/** { what: 'note' | 'demat', … }, or { what: 'other', pages }. */
export async function readPdf(bytes, password) {
  const pages = await pagesOf(bytes, password), text = pages.slice(0, 4).flat().map(item => item.text).join(' ');
  if (isNote(text)) return { what: 'note', ...readNote(pages) }; if (isDemat(pages.flat().map(item => item.text).join(' '))) return { what: 'demat', ...readDemat(pages) }; return { what: 'other', pages };
}
