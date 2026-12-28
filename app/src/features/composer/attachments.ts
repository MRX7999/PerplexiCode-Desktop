import type { Attachment } from '@pcd/protocol';

export interface DraftAttachment extends Attachment {
  id: string;
  /** Size in bytes (images, files) or characters (pasted text), for the chip. */
  size: number;
}

export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
export const MAX_TEXT_FILE_BYTES = 512 * 1024;
/** Pasted text above these limits becomes a chip instead of filling the textarea. */
export const PASTE_CHIP_CHARS = 3000;
export const PASTE_CHIP_LINES = 40;

let seq = 0;
export function attachmentId(): string {
  seq += 1;
  return `att-${Date.now().toString(36)}-${seq}`;
}

const TEXT_EXT =
  /\.(txt|md|markdown|json|jsonc|ya?ml|toml|ini|cfg|conf|csv|tsv|log|xml|html?|css|scss|less|js|jsx|mjs|cjs|ts|tsx|py|rb|go|rs|java|kt|kts|swift|c|h|cc|cpp|hpp|cs|php|sh|bash|zsh|fish|ps1|sql|graphql|gql|proto|lua|r|dart|scala|ex|exs|erl|hs|ml|vue|svelte|astro|env|gitignore|dockerfile|makefile|gradle)$/i;

export function isTextFile(file: File): boolean {
  return (
    file.type.startsWith('text/') ||
    file.type === 'application/json' ||
    file.type === 'application/xml' ||
    TEXT_EXT.test(file.name) ||
    /^(Dockerfile|Makefile|LICENSE|README)$/i.test(file.name)
  );
}

function readAs(file: File, kind: 'dataUrl' | 'text'): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error ?? new Error('read failed'));
    if (kind === 'dataUrl') reader.readAsDataURL(file);
    else reader.readAsText(file);
  });
}

export type FileRejection = { name: string; reason: 'tooLarge' | 'unsupported' };

/** Converts picked / dropped / pasted files into attachments; returns the rejected ones too. */
export async function filesToAttachments(files: File[]): Promise<{ attachments: DraftAttachment[]; rejected: FileRejection[] }> {
  const attachments: DraftAttachment[] = [];
  const rejected: FileRejection[] = [];
  for (const file of files) {
    const name = file.name || 'image.png';
    if (file.type.startsWith('image/')) {
      if (file.size > MAX_IMAGE_BYTES) rejected.push({ name, reason: 'tooLarge' });
      else attachments.push({ id: attachmentId(), kind: 'image', name, dataUrl: await readAs(file, 'dataUrl'), size: file.size });
    } else if (isTextFile(file)) {
      if (file.size > MAX_TEXT_FILE_BYTES) rejected.push({ name, reason: 'tooLarge' });
      else attachments.push({ id: attachmentId(), kind: 'text', name, text: await readAs(file, 'text'), size: file.size });
    } else {
      rejected.push({ name, reason: 'unsupported' });
    }
  }
  return { attachments, rejected };
}

export function isLargePaste(text: string): boolean {
  if (text.length > PASTE_CHIP_CHARS) return true;
  let lines = 1;
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === 10 && ++lines > PASTE_CHIP_LINES) return true;
  return false;
}

export function pastedTextAttachment(text: string, name: string): DraftAttachment {
  return { id: attachmentId(), kind: 'text', name, text, size: text.length };
}

/** Strips the draft-only fields before sending. */
export function toWire(list: DraftAttachment[]): Attachment[] {
  return list.map(({ kind, name, path, dataUrl, text }) => ({ kind, name, path, dataUrl, text }));
}
