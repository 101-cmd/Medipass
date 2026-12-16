import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import nodemailer, { type Transporter } from 'nodemailer';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

/**
 * Email notification service powered by Nodemailer.
 *
 * MAIL_TRANSPORT=nodemailer (or smtp) -> sends via Nodemailer SMTP transporter.
 * MAIL_TRANSPORT=mock                -> development/test adapter (logs only, no delivery).
 *
 * Defaults to `nodemailer` in production and `mock` in local development.
 */
@Injectable()
export class MailService implements OnModuleDestroy {
  private readonly logger = new Logger('Mail');
  private transporter: Transporter | null = null;
  private transporterKey: string | null = null;

  onModuleDestroy() {
    if (this.transporter) {
      this.transporter.close();
      this.transporter = null;
      this.transporterKey = null;
    }
  }

  private resolveTransportMode(): string {
    if (process.env.MAIL_TRANSPORT) return process.env.MAIL_TRANSPORT.toLowerCase();
    return process.env.NODE_ENV === 'production' ? 'nodemailer' : 'mock';
  }

  async send(message: MailMessage): Promise<{ delivered: boolean; transport: string }> {
    const mode = this.resolveTransportMode();
    if (mode === 'nodemailer' || mode === 'smtp') {
      return this.sendViaNodemailer(message);
    }
    this.logger.log(
      `[MOCK EMAIL - NOT DELIVERED]\nto: ${message.to}\nsubject: ${message.subject}\n${message.text}`,
    );
    return { delivered: false, transport: 'mock' };
  }

  /**
   * Sends without throwing on transient SMTP errors so core workflows
   * (such as approvals or user creation with manual link fallback) stay resilient.
   */
  async sendSafe(
    message: MailMessage,
  ): Promise<{ delivered: boolean; transport: string; error?: string }> {
    try {
      return await this.send(message);
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      this.logger.error(`Failed to send email via Nodemailer to ${message.to}: ${error}`);
      return {
        delivered: false,
        transport: this.resolveTransportMode(),
        error,
      };
    }
  }

  private getTransporter(): Transporter {
    const key = [
      process.env.SMTP_HOST ?? '',
      process.env.SMTP_PORT ?? '587',
      process.env.SMTP_SECURE ?? 'false',
      process.env.SMTP_USER ?? '',
    ].join(':');
    if (this.transporter && this.transporterKey === key) {
      return this.transporter;
    }
    if (this.transporter) {
      this.transporter.close();
    }
    this.transporter = nodemailer.createTransport({
      pool: true,
      maxConnections: 5,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT ?? 587),
      secure: process.env.SMTP_SECURE === 'true',
      auth: process.env.SMTP_USER
        ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD }
        : undefined,
    });
    this.transporterKey = key;
    return this.transporter;
  }

  private async sendViaNodemailer(message: MailMessage) {
    const transporter = this.getTransporter();
    await transporter.sendMail({
      from: process.env.MAIL_FROM ?? 'medipass@example.org',
      to: message.to,
      subject: message.subject,
      text: message.text,
      ...(message.html ? { html: message.html } : {}),
    });
    this.logger.log(`Nodemailer SMTP email delivered to ${message.to}`);
    return { delivered: true, transport: 'nodemailer' };
  }
}
