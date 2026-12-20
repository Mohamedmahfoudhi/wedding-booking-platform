import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';

export interface MailMessage {
  to: string;
  subject: string;
  /** Greeting name, e.g. the recipient's first name. */
  name?: string | null;
  /** Plain-text paragraphs; escaped before being put in the HTML. */
  paragraphs: string[];
  /** Optional call to action, as a path on the web app (e.g. /account/bookings). */
  action?: { label: string; path: string };
}

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

/**
 * Transactional email. Sending is opt-in: unless MAIL_ENABLED=true, messages
 * are only logged, so development and test runs never email real people.
 * A failed send is logged and never breaks the request that triggered it.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly enabled: boolean;
  private readonly from: string;
  private readonly appUrl: string;
  private readonly transporter?: nodemailer.Transporter;

  constructor(config: ConfigService) {
    this.enabled = config.get<string>('MAIL_ENABLED') === 'true';
    this.from = config.get<string>('MAIL_FROM') || 'WeddingBook <noreply@weddingbook.tn>';
    this.appUrl = (config.get<string>('FRONTEND_URL') || 'http://localhost:5173').replace(/\/$/, '');

    if (this.enabled) {
      const port = Number(config.get('MAIL_PORT') || 587);
      this.transporter = nodemailer.createTransport({
        host: config.get<string>('MAIL_HOST'),
        port,
        secure: port === 465,
        auth: {
          user: config.get<string>('MAIL_USER'),
          pass: config.get<string>('MAIL_PASSWORD'),
        },
      });
    }
  }

  /** Absolute link into the web app. */
  link(path: string): string {
    return `${this.appUrl}${path.startsWith('/') ? path : `/${path}`}`;
  }

  /** Fire-and-forget: callers don't wait for SMTP. */
  send(message: MailMessage): void {
    void this.deliver(message);
  }

  async deliver(message: MailMessage): Promise<boolean> {
    if (!message.to) return false;
    const actionUrl = message.action ? this.link(message.action.path) : null;

    if (!this.enabled || !this.transporter) {
      this.logger.log(
        `[mail not sent: MAIL_ENABLED is off] to=${message.to} subject="${message.subject}"${actionUrl ? ` link=${actionUrl}` : ''}`,
      );
      return false;
    }

    try {
      await this.transporter.sendMail({
        from: this.from,
        to: message.to,
        subject: message.subject,
        text: this.renderText(message, actionUrl),
        html: this.renderHtml(message, actionUrl),
      });
      return true;
    } catch (error) {
      this.logger.error(`Failed to send "${message.subject}" to ${message.to}: ${(error as Error).message}`);
      return false;
    }
  }

  private renderText(message: MailMessage, actionUrl: string | null): string {
    return [
      message.name ? `Hello ${message.name},` : 'Hello,',
      '',
      ...message.paragraphs.flatMap((p) => [p, '']),
      actionUrl ? `${message.action!.label}: ${actionUrl}` : '',
      '',
      '— WeddingBook',
    ].join('\n');
  }

  private renderHtml(message: MailMessage, actionUrl: string | null): string {
    const paragraphs = message.paragraphs
      .map((p) => `<p style="margin:0 0 14px;line-height:1.55">${escapeHtml(p)}</p>`)
      .join('');
    const button = actionUrl
      ? `<p style="margin:22px 0"><a href="${escapeHtml(actionUrl)}" style="background:#6366f1;color:#fff;text-decoration:none;padding:11px 20px;border-radius:8px;display:inline-block;font-weight:600">${escapeHtml(message.action!.label)}</a></p>`
      : '';
    return `<!doctype html><html><body style="margin:0;background:#f9fafb;font-family:Arial,Helvetica,sans-serif;color:#1f2937">
<div style="max-width:560px;margin:0 auto;padding:24px">
<p style="font-size:18px;font-weight:700;color:#6366f1;margin:0 0 20px">WeddingBook</p>
<div style="background:#fff;border:1px solid #e5e7eb;border-radius:12px;padding:24px">
<p style="margin:0 0 14px">${message.name ? `Hello ${escapeHtml(message.name)},` : 'Hello,'}</p>
${paragraphs}${button}
</div>
<p style="font-size:12px;color:#6b7280;margin:16px 0 0">You receive this email because you have a WeddingBook account or booking.</p>
</div></body></html>`;
  }
}
