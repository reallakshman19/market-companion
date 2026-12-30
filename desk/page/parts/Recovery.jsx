import React, { useState } from 'react';

const signature = new TextEncoder().encode('MCB1');
const isDatabase = bytes => new TextDecoder().decode(bytes.slice(0, 16)) === 'SQLite format 3\0';

/** File format MCB1. The passphrase never leaves this local browser. */
async function protect(bytes, password, opening) {
  const salt = opening ? bytes.slice(4, 20) : crypto.getRandomValues(new Uint8Array(16));
  const iv = opening ? bytes.slice(20, 32) : crypto.getRandomValues(new Uint8Array(12));
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  const mode = opening ? 'decrypt' : 'encrypt';
  const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600000 }, material,
    { name: 'AES-GCM', length: 256 }, false, [mode]);
  const result = await crypto.subtle[mode]({ name: 'AES-GCM', iv, additionalData: signature }, key, opening ? bytes.slice(32) : bytes);
  return opening ? new Uint8Array(result) : new Blob([signature, salt, iv, result]);
}
export function Recovery() {
  const [message, setMessage] = useState(''), [busy, setBusy] = useState(false);
  async function convert(event) {
    event.preventDefault();
    const form = event.currentTarget, file = form.elements.copy.files[0];
    const password = form.elements.pass.value;
    setBusy(true); setMessage('');
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const opening = signature.every((v, i) => bytes[i] === v);
      if (!opening && !isDatabase(bytes)) throw new Error();
      if (!opening && password !== form.elements.repeat.value) { setMessage('Repeat the same passphrase to create a copy.'); return; }
      const converted = await protect(bytes, password, opening);
      if (opening && !isDatabase(converted)) throw new Error();
      const link = document.createElement('a');
      const url = URL.createObjectURL(opening ? new Blob([converted]) : converted);
      link.href = url; link.download = opening ? 'market-b-recovered-' + Date.now() + '.sqlite' : file.name + '.mcb';
      link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
      form.reset();
      setMessage(opening ? 'Recovered a local SQLite file. Test it in a separate profile before restoring.' : 'Encrypted download requested. Open the copy here to verify it before moving it to other storage.');
    } catch { setMessage('Check the file and passphrase. Large files may exceed available browser memory. The original is unchanged.'); }
    finally { setBusy(false); }
  }
  return <details><summary>Encrypt or open a backup locally</summary>
    <p>Choose a completed backup from the backups folder or a protected .mcb file. Use a unique long passphrase and keep it separately. There is no password reset. Decryption creates a private, unencrypted download. No upload is performed.</p>
    <form className="mb-form" onSubmit={convert}>
      <label>Backup file<input required name="copy" type="file" accept=".sqlite,.mcb" /></label>
      <label>Passphrase<input required name="pass" type="password" autoComplete="new-password" /></label>
      <label>Repeat to encrypt<input name="repeat" type="password" autoComplete="new-password" /></label>
      <button disabled={busy} type="submit">Save converted copy</button>
    </form><p role="status">{message}</p>
  </details>;
}
