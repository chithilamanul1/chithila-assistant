import { openRouterService } from "./openrouter";
import { config } from "../config";

export interface ReceiptOcrResult {
  amount_lkr: number | null;
  merchant: string | null;
  date: string | null;
  category: string;
  summary: string;
}

export class MultimodalService {
  /**
   * Processes a receipt or bill image and extracts structured LKR expense details
   */
  async extractReceiptData(base64Image: string, mimeType: string = "image/jpeg"): Promise<ReceiptOcrResult> {
    const dataUrl = base64Image.startsWith("data:")
      ? base64Image
      : `data:${mimeType};base64,${base64Image}`;

    const prompt = `
You are an expert OCR financial receipt parser for Sri Lanka.
Examine this receipt/bill image and extract the following in valid JSON:
{
  "amount_lkr": number or null,
  "merchant": "merchant / vendor name or null",
  "date": "YYYY-MM-DD or null",
  "category": "Food | Fuel | Groceries | Transport | Utilities | Shopping | Other",
  "summary": "Brief 1-line itemization"
}
Output ONLY the raw JSON object.
`;

    try {
      const res = await openRouterService.createChatCompletion({
        model: config.OPENROUTER_VISION_MODEL,
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: prompt },
              { type: "image_url", image_url: { url: dataUrl } },
            ],
          },
        ],
        temperature: 0.1,
      });

      const raw = res.message.content || "{}";
      const cleaned = raw.replace(/```json/gi, "").replace(/```/g, "").trim();
      const parsed = JSON.parse(cleaned);

      return {
        amount_lkr: typeof parsed.amount_lkr === "number" ? parsed.amount_lkr : null,
        merchant: parsed.merchant || null,
        date: parsed.date || null,
        category: parsed.category || "General",
        summary: parsed.summary || "Receipt scan",
      };
    } catch (err) {
      console.warn("[MultimodalService] Receipt OCR failed:", err);
      return {
        amount_lkr: null,
        merchant: null,
        date: null,
        category: "General",
        summary: "Could not parse receipt image",
      };
    }
  }

  /**
   * Transcribes a WhatsApp voice note
   */
  async transcribeVoiceNote(base64Audio: string, mimeType: string = "audio/ogg"): Promise<string> {
    // If external audio API or Gemini audio model is used
    const prompt = `Please transcribe this audio note verbatim in English, Singlish, or Sinhala:`;
    try {
      const dataUrl = base64Audio.startsWith("data:")
        ? base64Audio
        : `data:${mimeType};base64,${base64Audio}`;

      const res = await openRouterService.createChatCompletion({
        model: config.OPENROUTER_DEFAULT_MODEL,
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: prompt },
              { type: "image_url", image_url: { url: dataUrl } },
            ],
          },
        ],
        temperature: 0.1,
      });

      return res.message.content?.trim() || "(Empty voice note)";
    } catch {
      return "(Voice note received, audio transcription unavailable)";
    }
  }
}

export const multimodalService = new MultimodalService();
