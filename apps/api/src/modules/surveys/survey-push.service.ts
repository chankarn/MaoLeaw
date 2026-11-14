// LINE push cards for surveys: the invite (when the admin ticks "แจ้งทาง LINE") and the
// reminder for people who haven't answered. Each card costs one push from the monthly quota.
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { LineService } from '../auth/line.service';

const AMBER = '#D97706';
const MUTED = '#78716C';

export interface SurveyCardInput {
  surveyId: string;
  eventId: string;
  eventName: string;
  title: string;
  questionCount: number;
  closesAt: Date | null;
}

@Injectable()
export class SurveyPushService {
  private readonly logger = new Logger('SurveyPushService');

  constructor(
    private readonly cfg: ConfigService,
    private readonly line: LineService,
  ) {}

  surveyUrl(eventId: string, surveyId: string) {
    return `https://liff.line.me/${this.cfg.getOrThrow<string>('LIFF_ID')}/events/${eventId}/surveys/${surveyId}`;
  }

  /** Sends to each LINE user id; returns how many went through. */
  async send(kind: 'invite' | 'reminder', s: SurveyCardInput, lineUserIds: string[]) {
    const card = this.card(kind, s);
    const altText = kind === 'invite' ? `มีแบบสอบถามใหม่: ${s.title}` : `อย่าลืมตอบแบบสอบถาม: ${s.title}`;
    let sent = 0;
    const delivered: string[] = [];
    for (const to of lineUserIds) {
      try {
        await this.line.sendPushFlex(to, altText, card);
        sent++;
        delivered.push(to);
      } catch (err) {
        this.logger.error(`Survey ${kind} push failed`, err);
      }
    }
    return { sent, failed: lineUserIds.length - sent, delivered };
  }

  card(kind: 'invite' | 'reminder', s: SurveyCardInput) {
    const closes = s.closesAt
      ? ` · ปิดรับ ${s.closesAt.toLocaleString('th-TH', { timeZone: 'Asia/Bangkok', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`
      : '';
    return {
      type: 'bubble',
      body: {
        type: 'box',
        layout: 'vertical',
        spacing: 'sm',
        contents: [
          { type: 'text', text: kind === 'invite' ? 'มีแบบสอบถามใหม่ 📋' : 'อย่าลืมตอบแบบสอบถามนะ 🙏', weight: 'bold', size: 'lg', wrap: true },
          { type: 'text', text: s.title, weight: 'bold', size: 'md', wrap: true },
          { type: 'text', text: s.eventName, size: 'sm', color: MUTED, wrap: true },
          { type: 'text', text: `${s.questionCount} คำถาม${closes}`, size: 'xs', color: MUTED, wrap: true },
        ],
      },
      footer: {
        type: 'box',
        layout: 'vertical',
        contents: [
          {
            type: 'button',
            style: 'primary',
            color: AMBER,
            action: { type: 'uri', label: 'ตอบแบบสอบถาม', uri: this.surveyUrl(s.eventId, s.surveyId) },
          },
        ],
      },
    };
  }
}
