import multer from 'multer';
import path from 'path';
import { answerDir, makeStoredName } from '../services/answerStorageService.js';

const ALLOWED = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'text/plain',
  'text/markdown',
  'text/csv',
  'application/json',
  'application/zip',
  'application/x-zip-compressed',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
]);

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    try { cb(null, answerDir(req.params.goalId, req.params.itemId)); }
    catch (e) { cb(e); }
  },
  filename: (req, file, cb) => cb(null, makeStoredName(file.originalname)),
});

function fileFilter(req, file, cb) {
  if (ALLOWED.has(file.mimetype)) return cb(null, true);
  // Allow common extensions when mime is generic
  const ext = path.extname(file.originalname || '').toLowerCase();
  const okExt = ['.pdf','.png','.jpg','.jpeg','.webp','.gif','.txt','.md','.csv','.json','.zip','.doc','.docx','.xls','.xlsx','.ppt','.pptx'].includes(ext);
  if (okExt) return cb(null, true);
  cb(new Error('Unsupported file type'));
}

export const uploadAnswerFiles = multer({
  storage,
  fileFilter,
  limits: { fileSize: 10 * 1024 * 1024, files: 5 },
});
