/** Opens a statement or a contract note here in the page. The password and the personal details on it stay here. */
import { parseStatement } from '../server/calc/statement.mjs';
import { readPdf } from '../../shared/files/pdf.js';

export async function readStatement(bytes, password) { const { what, pages, ...found } = await readPdf(bytes, password); return what === 'other' ? parseStatement(pages) : what === 'demat' ? { demat: true, ...found } : found; }
