// Public Supabase Storage bucket for survey pictures (question + option images).
// Unlike slips these are meant to be seen, so the bucket is public and the app links to
// files directly. Talks to the Storage REST API (no SDK), like SlipStorageService.
import { randomUUID } from 'node:crypto';
import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

const BUCKET = 'survey-images';
const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };

@Injectable()
export class SurveyImagesService {
  private readonly logger = new Logger('SurveyImagesService');

  constructor(private readonly cfg: ConfigService) {}

  private get conf() {
    const url = this.cfg.get<string>('SUPABASE_URL')?.replace(/\/+$/, '');
    const key = this.cfg.get<string>('SUPABASE_SERVICE_ROLE_KEY');
    return url && key ? { url, key } : null;
  }

  private headers(key: string, extra: Record<string, string> = {}) {
    return { Authorization: `Bearer ${key}`, apikey: key, ...extra };
  }

  /** Public URL for a stored path (null when storage isn't configured). */
  url(path: string | null | undefined): string | null {
    const c = this.conf;
    if (!path || !c) return null;
    return `${c.url}/storage/v1/object/public/${BUCKET}/${path}`;
  }

  /** Stores an image and returns its path. */
  async upload(data: Buffer, contentType: string): Promise<string> {
    const c = this.conf;
    if (!c) throw new ServiceUnavailableException('ยังไม่ได้ตั้งค่าที่เก็บรูป');
    const path = `${new Date().toISOString().slice(0, 7)}/${randomUUID()}.${EXT[contentType] ?? 'jpg'}`;
    const put = () =>
      fetch(`${c.url}/storage/v1/object/${BUCKET}/${path}`, {
        method: 'POST',
        headers: this.headers(c.key, { 'Content-Type': contentType }),
        body: new Uint8Array(data),
      });
    let res = await put();
    if (!res.ok && (await res.clone().text()).includes('Bucket not found')) {
      await this.createBucket(c.url, c.key);
      res = await put();
    }
    if (!res.ok) {
      this.logger.error(`Survey image upload failed: ${res.status} ${await res.text()}`);
      throw new ServiceUnavailableException('อัปโหลดรูปไม่สำเร็จ ลองใหม่อีกครั้ง');
    }
    return path;
  }

  private async createBucket(url: string, key: string) {
    const res = await fetch(`${url}/storage/v1/bucket`, {
      method: 'POST',
      headers: this.headers(key, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ id: BUCKET, name: BUCKET, public: true, file_size_limit: 5 * 1024 * 1024 }),
    });
    if (!res.ok) this.logger.warn(`Create bucket failed: ${res.status} ${await res.text()}`);
  }
}
