/**
 * Speech-to-Text Transcription for WhatsApp Voice Messages (PTT / Audio Notes)
 * Powered by Google Gemini 3.5 Flash Lite with full support for Sri Lankan Sinhala,
 * Singlish, and English audio.
 */

export interface TranscribeAudioParams {
  base64Audio: string;
  mimeType?: string;
  languageHint?: string;
}

export async function transcribeSinhalaAudio(params: TranscribeAudioParams): Promise<string | null> {
  const apiKey = (
    process.env.GEMINI_API_KEY ||
    "AIzaSyByWPPi-4xYbdOMora8K3H_1XmzwPQ_vxM"
  ).trim();

  if (!params.base64Audio) {
    return null;
  }

  // Strip data URL prefix if present
  const cleanBase64 = params.base64Audio.replace(/^data:audio\/[a-zA-Z0-9.\-_+]+;base64,/, "").trim();
  if (!cleanBase64) {
    return null;
  }

  // Normalize mime type (WhatsApp voice notes are audio/ogg; codecs=opus)
  let mimeType = (params.mimeType || "audio/ogg").split(";")[0].trim().toLowerCase();
  if (!mimeType || mimeType === "audio" || mimeType === "application/octet-stream") {
    mimeType = "audio/ogg";
  }

  try {
    const promptText =
      "You are an expert Sri Lankan Sinhala and Singlish speech-to-text transcriber for a transport, logistics, and personal assistant platform.\n" +
      "Listen to this audio note carefully. The speaker is speaking in Sinhala, Singlish (Sinhala written in English alphabet), or English.\n" +
      "Examples of things the user might say:\n" +
      "• 'Air force pass ekak hadanna driver Bandara lorry WP PP-8993 NIC 870920326V phone 0776562266 heta'\n" +
      "• 'thawa winadi 2 kin pass office ekata call karanna mathak karann'\n" +
      "• 'Invoice ekak hadanna client MAS Holdings amount 45000 route BIA to Biyagama vehicle WP PP-8993'\n" +
      "• 'Kade giya 3500'\n" +
      "• 'unpaid summary eka ewanna'\n" +
      "• 'ref 19 details monawada'\n" +
      "• 'remind me tomorrow morning to check pass office'\n\n" +
      "Translate the Sinhala meaning cleanly into English or clear Singlish so the system can extract intent, keeping names, vehicle numbers, phone numbers, NICs, and money amounts exact.\n" +
      "Output ONLY the transcribed text. Do not include any greeting, intro, conversational filler, quotation marks, or markdown explanations.";

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  inlineData: {
                    mimeType,
                    data: cleanBase64,
                  },
                },
                {
                  text: promptText,
                },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.1,
            maxOutputTokens: 600,
          },
        }),
        signal: AbortSignal.timeout(25000),
      }
    );

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      console.warn("[Gemini Audio Transcribe] API Error:", res.status, errText);
      return null;
    }

    const data = await res.json();
    const candidateText = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!candidateText || typeof candidateText !== "string") {
      return null;
    }

    const cleaned = candidateText.trim().replace(/^["']|["']$/g, "").trim();
    console.log("[Audio Transcribed Successfully]:", cleaned);
    return cleaned || null;
  } catch (err) {
    console.error("[Gemini Audio Transcribe] Exception:", err);
    return null;
  }
}
