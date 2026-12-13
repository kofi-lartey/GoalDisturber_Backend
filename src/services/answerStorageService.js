import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

const UPLOAD_ROOT = path.resolve(process.cwd(), 'uploads', 'answers');

function ensureDir(dir) { fs.mkdirSync(dir, { recursive: true }); }

export function getUploadRoot() { ensureDir(UPLOAD_ROOT); return UPLOAD_ROOT; }

export function makeStoredName(originalName = 'file') {
  const ext = path.extname(originalName).slice(0, 20).toLowerCase();
  return `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${ext}`;
}

export function answerDir(goalId, itemId) {
  const safeItem = String(itemId).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120) || 'item';
  const dir = path.join(getUploadRoot(), String(goalId), safeItem);
  ensureDir(dir);
  return dir;
}

export function publicFileUrl(goalId, itemId, fileId) {
  return `/goals/${encodeURIComponent(goalId)}/progress/items/${encodeURIComponent(itemId)}/answer/files/${encodeURIComponent(fileId)}`;
}

export function absPathFromKey(key) {
  // key is relative like answers/<goalId>/<itemId>/<filename>
  const normalized = String(key).replace(/\\/g, '/').replace(/^\/+/, '');
  const abs = path.resolve(process.cwd(), 'uploads', normalized.replace(/^answers\//, 'answers/'));
  const root = getUploadRoot();
  if (!abs.startsWith(root)) throw new Error('Invalid file path');
  return abs;
}

export async function deleteStoredFile(key) {
  try {
    const abs = absPathFromKey(key);
    if (fs.existsSync(abs)) fs.unlinkSync(abs);
  } catch (e) {
    console.warn('deleteStoredFile failed:', e.message);
  }
}
