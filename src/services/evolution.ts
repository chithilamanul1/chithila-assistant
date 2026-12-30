import { config } from "../config";

export interface SendTextOptions {
  number: string;
  text: string;
  delay?: number;
  presence?: "composing" | "available" | "paused";
  linkPreview?: boolean;
}

export interface SendMediaOptions {
  number: string;
  media: string; // Base64 string or public URL
  mediatype: "document" | "image" | "video" | "audio";
  mimetype: string;
  caption?: string;
  fileName?: string;
  delay?: number;
}

export interface SendTextResult {
  ok: boolean;
  messageId?: string;
  error?: string;
}

export class EvolutionService {
  private get baseUrl(): string {
    return config.EVOLUTION_API_URL.replace(/\/$/, "");
  }

  private get apiKey(): string {
    return config.EVOLUTION_API_KEY;
  }

  private get instance(): string {
    return config.EVOLUTION_INSTANCE_NAME;
  }

  /**
   * Normalizes destination phone number or JID
   */
  private cleanRecipient(target: string): string {
    const withoutSuffix = target.replace(/@s\.whatsapp\.net$/, "").replace(/@g\.us$/, "");
    const digitsOnly = withoutSuffix.replace(/\D/g, "");
    return digitsOnly || target;
  }

  /**
   * Sends a text message via Evolution API v2 (/message/sendText)
   */
  async sendText(options: SendTextOptions): Promise<SendTextResult> {
    const recipient = this.cleanRecipient(options.number);
    const url = `${this.baseUrl}/message/sendText/${this.instance}`;

    const payload = {
      number: recipient,
      text: options.text,
      options: {
        delay: options.delay ?? config.RATE_LIMIT_DELAY_MS,
        presence: options.presence ?? "composing",
        linkPreview: options.linkPreview ?? false,
      },
    };

    try {
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: this.apiKey,
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(15000),
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        return {
          ok: true,
          messageId: data?.key?.id || data?.id,
        };
      }

      return {
        ok: false,
        error: data?.message || `Evolution API HTTP ${res.status}: ${res.statusText}`,
      };
    } catch (err: any) {
      return {
        ok: false,
        error: err?.message || "Failed to connect to Evolution API",
      };
    }
  }

  /**
   * Sends a media file (such as a PDF document or image) via Evolution API v2 (/message/sendMedia)
   */
  async sendMedia(options: SendMediaOptions): Promise<SendTextResult> {
    const recipient = this.cleanRecipient(options.number);
    const url = `${this.baseUrl}/message/sendMedia/${this.instance}`;

    // Ensure raw base64 or valid URL format
    let mediaData = options.media;
    if (mediaData.startsWith("data:") && mediaData.includes(",")) {
      mediaData = mediaData.split(",")[1];
    }

    const payload = {
      number: recipient,
      mediatype: options.mediatype,
      mimetype: options.mimetype,
      caption: options.caption || "",
      media: mediaData,
      fileName: options.fileName || "document.pdf",
    };

    try {
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: this.apiKey,
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(30000),
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        return {
          ok: true,
          messageId: data?.key?.id || data?.id,
        };
      }

      return {
        ok: false,
        error: data?.message || `Evolution API HTTP ${res.status}: ${res.statusText}`,
      };
    } catch (err: any) {
      return {
        ok: false,
        error: err?.message || "Failed to dispatch media via Evolution API",
      };
    }
  }

  /**
   * Updates typing presence indicator in WhatsApp
   */
  async sendPresence(
    number: string,
    presence: "composing" | "available" | "paused" = "composing",
    delayMs: number = 1200
  ): Promise<boolean> {
    const recipient = this.cleanRecipient(number);
    const url = `${this.baseUrl}/chat/sendPresence/${this.instance}`;

    try {
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: this.apiKey,
        },
        body: JSON.stringify({
          number: recipient,
          presence,
          delay: delayMs,
        }),
        signal: AbortSignal.timeout(6000),
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  /**
   * Downloads base64 media from Evolution API for incoming voice notes or photos
   */
  async downloadMedia(messageKey: { id: string }): Promise<{ base64?: string; mimetype?: string } | null> {
    const url = `${this.baseUrl}/chat/findMediaBase64/${this.instance}`;
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: this.apiKey,
        },
        body: JSON.stringify({
          message: {
            key: messageKey,
          },
          convertToMp4: false,
        }),
        signal: AbortSignal.timeout(20000),
      });

      if (!res.ok) return null;
      const data = await res.json().catch(() => null);
      return data?.base64 ? { base64: data.base64, mimetype: data.mimetype } : null;
    } catch {
      return null;
    }
  }

  /**
   * Retrieves connection state of Evolution instance
   */
  async getConnectionStatus(): Promise<{ state: string; connected: boolean }> {
    const url = `${this.baseUrl}/instance/connectionState/${this.instance}`;
    try {
      const res = await fetch(url, {
        headers: { apikey: this.apiKey },
        signal: AbortSignal.timeout(5000),
      });
      const data = await res.json().catch(() => ({}));
      const state = data?.instance?.state || data?.state || "offline";
      return {
        state,
        connected: state === "open",
      };
    } catch {
      return {
        state: "offline",
        connected: false,
      };
    }
  }

  /**
   * Configures Evolution API global/instance webhook endpoint
   */
  async setWebhook(webhookUrl: string): Promise<boolean> {
    const url = `${this.baseUrl}/webhook/set/${this.instance}`;
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: this.apiKey,
        },
        body: JSON.stringify({
          webhook: {
            enabled: true,
            url: webhookUrl,
            byEvents: false,
            base64: false,
            events: [
              "MESSAGES_UPSERT",
              "MESSAGES_UPDATE",
              "CONNECTION_UPDATE",
            ],
          },
        }),
        signal: AbortSignal.timeout(8000),
      });
      return res.ok;
    } catch {
      return false;
    }
  }
}

export const evolutionService = new EvolutionService();
