import crypto from 'node:crypto';
import type { WhatsAppProviderMode } from '../shared/types';

export interface WhatsAppSendRequest {
  idempotencyKey: string;
  toPhone: string;
  recipientName: string;
  certificateNumber: string;
  messageBody: string;
}

export interface WhatsAppSendResponse {
  ok: boolean;
  providerMessageId?: string;
  errorCode?: string;
  errorMessage?: string;
  retryable: boolean;
}

export class WhatsAppStandinProvider {
  private mode: WhatsAppProviderMode;
  private deliveredByIdempotencyKey = new Map<string, string>();
  private latencyRangeMs: [number, number];

  constructor(options?: { mode?: WhatsAppProviderMode; latencyRangeMs?: [number, number] }) {
    const envFailRate = Number(process.env.WHATSAPP_STANDIN_FAIL_RATE ?? '0.30');
    this.mode = options?.mode ?? (envFailRate <= 0 ? 'healthy' : envFailRate >= 1 ? 'outage' : 'flaky');
    this.latencyRangeMs = options?.latencyRangeMs ?? [25, 90];
  }

  public getMode(): WhatsAppProviderMode {
    return this.mode;
  }

  public setMode(mode: WhatsAppProviderMode): void {
    this.mode = mode;
  }

  public async sendMessage(req: WhatsAppSendRequest): Promise<WhatsAppSendResponse> {
    // Realistic network delay
    const [minMs, maxMs] = this.latencyRangeMs;
    const delay = minMs + Math.floor(Math.random() * Math.max(1, maxMs - minMs));
    await new Promise((r) => setTimeout(r, delay));

    // Idempotency guarantee at provider gateway layer too
    const existingId = this.deliveredByIdempotencyKey.get(req.idempotencyKey);
    if (existingId) {
      return {
        ok: true,
        providerMessageId: existingId,
        retryable: false,
      };
    }

    if (this.mode === 'outage') {
      return {
        ok: false,
        errorCode: '503_GATEWAY_UNAVAILABLE',
        errorMessage: 'Stand-in WhatsApp Gateway returned 503 Service Unavailable (simulated outage).',
        retryable: true,
      };
    }

    if (this.mode === 'flaky') {
      const roll = Math.random();
      if (roll < 0.18) {
        return {
          ok: false,
          errorCode: '429_RATE_LIMITED',
          errorMessage: 'Stand-in WhatsApp Gateway rate limit exceeded (429). Retry with backoff.',
          retryable: true,
        };
      }
      if (roll < 0.34) {
        return {
          ok: false,
          errorCode: '504_GATEWAY_TIMEOUT',
          errorMessage: 'Stand-in WhatsApp Gateway request timed out after 5000ms.',
          retryable: true,
        };
      }
    }

    const providerMessageId = `wamid.psm.${crypto.randomBytes(8).toString('hex')}`;
    this.deliveredByIdempotencyKey.set(req.idempotencyKey, providerMessageId);

    return {
      ok: true,
      providerMessageId,
      retryable: false,
    };
  }
}
