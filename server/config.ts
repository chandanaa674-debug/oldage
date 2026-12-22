import path from 'node:path';
import fs from 'node:fs';

const ROOT_DIR = process.cwd();
const DATA_DIR = path.resolve(ROOT_DIR, 'data');

export const config = {
  port: Number(process.env.PORT) || 3000,
  nodeEnv: process.env.NODE_ENV || 'development',
  dataDir: DATA_DIR,
  dbPath: path.resolve(ROOT_DIR, process.env.SQLITE_DB_PATH || './data/medminder.sqlite'),
  uploadsDir: path.resolve(ROOT_DIR, process.env.UPLOADS_DIR || './data/uploads'),
  photosDir: path.resolve(ROOT_DIR, process.env.UPLOADS_DIR || './data/uploads', 'photos'),
  reportsDir: path.resolve(ROOT_DIR, process.env.UPLOADS_DIR || './data/uploads', 'reports'),
  sessionTtlHours: 12,
  maxUploadBytes: 5 * 1024 * 1024, // 5 MB
  expiryWarningDays: 30,
};

export function ensureDirectories(): void {
  for (const dir of [config.dataDir, path.dirname(config.dbPath), config.uploadsDir, config.photosDir, config.reportsDir]) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

export function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDateOffsetIso(daysOffset: number): string {
  const dt = new Date();
  dt.setDate(dt.getDate() + daysOffset);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
