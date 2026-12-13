import { useState } from 'react';
import { Button } from '@/ui/primitives';
import { Field, Input } from '@/ui/forms';
import { Sheet } from '@/ui/overlay';
import { decryptBackupFile, validateBackup, type BackupCheck, type EncryptedBackupFile } from '@/domain/backup';
import { passwordProblem } from '@/security/crypto';

/** Asks for the passphrase of an encrypted backup, then hands back the validated plain backup. */
export function DecryptBackupSheet({ file, onChecked, onClose }: { file: EncryptedBackupFile | null; onChecked: (c: BackupCheck) => void; onClose: () => void }) {
  const [pw, setPw] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  async function go() {
    setBusy(true); setErr('');
    try { const raw = await decryptBackupFile(file!, pw); setPw(''); onChecked(validateBackup(raw)); }
    catch (e) { setErr(e instanceof Error ? e.message : 'Could not decrypt'); } finally { setBusy(false); }
  }
  return <Sheet open={!!file} onClose={() => { setPw(''); setErr(''); onClose(); }} title="Encrypted backup" footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!pw || busy} onClick={go}>{busy ? 'Decrypting…' : 'Decrypt'}</Button></>}>
    <Field label="Backup passphrase" error={err}><Input type="password" autoComplete="off" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
    <p className="text-xs text-ink-3 mt-3">This is the passphrase you chose when you exported the file. It is not your vault password, unless you used the same one.</p>
  </Sheet>;
}

/** Chooses the passphrase for an encrypted export. */
export function EncryptExportSheet({ open, onClose, onExport }: { open: boolean; onClose: () => void; onExport: (passphrase: string) => Promise<void> }) {
  const [pw, setPw] = useState(''); const [pw2, setPw2] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  async function go() {
    const p = passwordProblem(pw); if (p) return setErr(p); if (pw !== pw2) return setErr('The passphrases do not match.');
    setBusy(true); setErr(''); try { await onExport(pw); setPw(''); setPw2(''); onClose(); } catch (e) { setErr(e instanceof Error ? e.message : 'Export failed'); } finally { setBusy(false); }
  }
  return <Sheet open={open} onClose={onClose} title="Encrypted backup" footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={busy} onClick={go}>{busy ? 'Encrypting…' : 'Export'}</Button></>}>
    <div className="space-y-4"><Field label="Passphrase"><Input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></Field><Field label="Repeat passphrase" error={err}><Input type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} /></Field></div>
    <p className="text-xs text-ink-3 mt-3 leading-relaxed">The file is encrypted with AES-256-GCM, with a key derived from this passphrase. If you forget the passphrase the backup cannot be opened. Your vault recovery key does not open it.</p>
  </Sheet>;
}
