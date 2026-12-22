import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { config } from '../config.ts';

export type StorageBucket = 'photos' | 'reports';

export interface StoredFile {
  storageKey: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
}

/**
 * StorageAdapter abstracts local file storage so Firebase Storage can be plugged
 * in later without changing route handlers or UI components.
 */
export interface StorageAdapter {
  saveFile(bucket: StorageBucket, buffer: Buffer, originalName: string, mimeType: string): Promise<StoredFile>;
  resolveReadPath(bucket: StorageBucket, storageKey: string): string | null;
  deleteFile(bucket: StorageBucket, storageKey: string): Promise<void>;
}

const ALLOWED_EXTENSIONS: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'application/pdf': '.pdf',
};

function sanitizeBaseName(name: string): string {
  const base = path.basename(name).replace(/[^a-zA-Z0-9._-]/g, '_');
  return base.slice(0, 80) || 'file';
}

export class LocalStorageAdapter implements StorageAdapter {
  private getBaseDir(bucket: StorageBucket): string {
    return bucket === 'photos' ? config.photosDir : config.reportsDir;
  }

  async saveFile(
    bucket: StorageBucket,
    buffer: Buffer,
    originalName: string,
    mimeType: string
  ): Promise<StoredFile> {
    const ext = ALLOWED_EXTENSIONS[mimeType];
    if (!ext) {
      throw new Error('Unsupported file type.');
    }
    const baseDir = this.getBaseDir(bucket);
    fs.mkdirSync(baseDir, { recursive: true });

    const storageKey = `${crypto.randomUUID()}${ext}`;
    const targetPath = path.resolve(baseDir, storageKey);
    if (!targetPath.startsWith(baseDir + path.sep)) {
      throw new Error('Invalid file storage path.');
    }

    await fs.promises.writeFile(targetPath, buffer);
    return {
      storageKey,
      originalName: sanitizeBaseName(originalName),
      mimeType,
      sizeBytes: buffer.length,
    };
  }

  resolveReadPath(bucket: StorageBucket, storageKey: string): string | null {
    if (!storageKey || storageKey.includes('..') || storageKey.includes('/') || storageKey.includes('\\')) {
      return null;
    }
    const baseDir = this.getBaseDir(bucket);
    const resolved = path.resolve(baseDir, path.basename(storageKey));
    if (!resolved.startsWith(baseDir + path.sep)) {
      return null;
    }
    if (!fs.existsSync(resolved)) {
      return null;
    }
    return resolved;
  }

  async deleteFile(bucket: StorageBucket, storageKey: string): Promise<void> {
    const resolved = this.resolveReadPath(bucket, storageKey);
    if (resolved) {
      await fs.promises.unlink(resolved).catch(() => undefined);
    }
  }
}

export const storageAdapter: StorageAdapter = new LocalStorageAdapter();
