/**
 * Product image storage (KAR-1222).
 * local: files on disk, served by this API at /uploads. For development only.
 * s3: any S3-compatible store; images are served from S3_PUBLIC_URL (bucket or CDN).
 */
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { config, publicApiUrl } from '../config.js';
import { badRequest } from '../lib/errors.js';

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

const TYPES = {
  'image/jpeg': { ext: 'jpg', magic: (b: Buffer) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  'image/png': { ext: 'png', magic: (b: Buffer) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  'image/webp': { ext: 'webp', magic: (b: Buffer) => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP' },
} as const;
export type ImageType = keyof typeof TYPES;
export const IMAGE_TYPES = Object.keys(TYPES) as ImageType[];

export interface Storage {
  put(key: string, body: Buffer, contentType: string): Promise<string>;
}

class LocalStorage implements Storage {
  async put(key: string, body: Buffer) {
    const file = path.resolve(config.UPLOAD_DIR, key);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, body);
    return `${publicApiUrl}/uploads/${key}`;
  }
}

class S3Storage implements Storage {
  private client = new S3Client({
    region: config.S3_REGION,
    endpoint: config.S3_ENDPOINT || undefined,
    forcePathStyle: !!config.S3_ENDPOINT,
    credentials: config.S3_ACCESS_KEY_ID ? { accessKeyId: config.S3_ACCESS_KEY_ID, secretAccessKey: config.S3_SECRET_ACCESS_KEY } : undefined,
  });

  async put(key: string, body: Buffer, contentType: string) {
    await this.client.send(
      new PutObjectCommand({ Bucket: config.S3_BUCKET, Key: key, Body: body, ContentType: contentType, CacheControl: 'public, max-age=31536000, immutable' }),
    );
    return `${config.S3_PUBLIC_URL.replace(/\/$/, '')}/${key}`;
  }
}

export const storage: Storage = config.STORAGE_MODE === 's3' ? new S3Storage() : new LocalStorage();

/** Checks the file really is a JPEG, PNG or WebP image, stores it and returns its public URL. */
export async function saveProductImage(body: unknown, contentType: string | undefined) {
  const type = (contentType ?? '').split(';')[0]!.trim().toLowerCase() as ImageType;
  if (!(type in TYPES)) throw badRequest('BAD_IMAGE_TYPE', 'Upload a JPEG, PNG or WebP image.');
  if (!Buffer.isBuffer(body) || body.length === 0) throw badRequest('EMPTY_IMAGE', 'The image is empty.');
  if (body.length > MAX_IMAGE_BYTES) throw badRequest('IMAGE_TOO_LARGE', 'Images must be 5 MB or smaller.');
  if (!TYPES[type].magic(body)) throw badRequest('BAD_IMAGE_TYPE', "This file isn't a valid image of the type it claims to be.");
  const key = `products/${randomUUID()}.${TYPES[type].ext}`;
  const url = await storage.put(key, body, type);
  return { url, key, bytes: body.length, contentType: type };
}
