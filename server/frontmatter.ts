import { readFile } from 'node:fs/promises';
import { parseDocument } from 'yaml';
import writeFileAtomic from 'write-file-atomic';
import { markSelfWrite } from './watch';
import { HttpError } from './errors';

// group1 = frontmatter text; group2 = rest (leading EOL + body), '' if none.
const FM_RE = /^---\r?\n([\s\S]*?)\r?\n---((?:\r?\n[\s\S]*)|)$/;

// A file that *looks* like it already has frontmatter (optionally BOM-prefixed). Used to refuse
// prepending a second block when FM_RE didn't match a shape gray-matter would still parse.
const LOOKS_LIKE_FM = /^\uFEFF?\s*---\r?\n/;

/**
 * Non-destructively set a leaf's `completed`/`completed_at` (§12.3). Preserves all other keys,
 * their order, and comments via `eemeli/yaml`'s `parseDocument().toString()`. Atomic write.
 *
 * Read/write parser agreement is a hard requirement: if the file looks like it has frontmatter
 * the write path can't safely edit, refuse loudly (422) rather than prepend a duplicate block.
 */
export interface CompletionResult {
  completed: boolean;
  completedAt: string | null;
}

export async function setCompletion(absFile: string, completed: boolean): Promise<CompletionResult> {
  const raw = await readFile(absFile, 'utf8');
  const nowIso = new Date().toISOString();
  const m = raw.match(FM_RE);

  let out: string;
  let completedAt: string | null;
  if (!m) {
    // gray-matter (read path) recognizes some frontmatter shapes FM_RE does not (empty
    // `---\n---`, trailing-space fence, `...` end-marker, leading BOM). If the file *looks*
    // like it has frontmatter, do NOT prepend — that would create a second block and corrupt
    // the file. Refuse so the caller surfaces a 422.
    if (LOOKS_LIKE_FM.test(raw)) {
      throw new HttpError(
        422,
        'FRONTMATTER_UNPARSEABLE',
        'File appears to have frontmatter the write path cannot safely edit; refusing to prepend.',
      );
    }
    // No frontmatter: prepend a minimal block; body kept byte-for-byte.
    const fm = completed ? `completed: true\ncompleted_at: ${nowIso}\n` : `completed: false\n`;
    out = `---\n${fm}---\n${raw}`;
    completedAt = completed ? nowIso : null;
  } else {
    const [, fmText, rest] = m;
    const doc = parseDocument(fmText!); // preserves comments + key order
    const wasCompleted = doc.get('completed') === true;
    doc.set('completed', completed);
    if (completed) {
      if (!wasCompleted && !doc.has('completed_at')) doc.set('completed_at', nowIso); // only false→true
    } else {
      doc.delete('completed_at');
    }
    const ca = doc.get('completed_at');
    completedAt = completed ? (typeof ca === 'string' ? ca : nowIso) : null;
    const newFm = doc.toString().replace(/\n$/, ''); // normalize single trailing newline
    out = `---\n${newFm}\n---${rest}`; // body (`rest`) spliced verbatim
  }

  markSelfWrite(absFile); // suppress watcher echo (decision 3.8)
  await writeFileAtomic(absFile, out); // temp → fsync → rename
  return { completed, completedAt };
}
