/**
 * Sinhala and Multilingual Text-to-Speech (TTS) Engine
 * Generates natural audio responses for WhatsApp Voice Notes (PTT).
 */

/**
 * Strips markdown, emojis, URLs, and formatting so TTS reads clean speech.
 */
export function cleanTextForTTS(raw: string): string {
  return raw
    .replace(/```[\s\S]*?```/g, "") // Code blocks
    .replace(/`[^`]+`/g, "") // Inline code
    .replace(/https?:\/\/\S+/g, "") // URLs
    .replace(/[*_~#]/g, "") // Markdown emphasis
    .replace(/^[•\-\*]\s+/gm, "") // List bullets
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "") // Emojis
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Splits text into chunks <= maxLength at sentence boundaries.
 */
function splitIntoTTSChunks(text: string, maxLength = 160): string[] {
  if (text.length <= maxLength) return [text];

  const sentences = text.match(/[^.!?\n]+[.!?\n]+|[^.!?\n]+$/g) || [text];
  const chunks: string[] = [];
  let current = "";

  for (const sentence of sentences) {
    const trimmed = sentence.trim();
    if (!trimmed) continue;

    if (current.length + trimmed.length + 1 <= maxLength) {
      current = current ? `${current} ${trimmed}` : trimmed;
    } else {
      if (current) chunks.push(current);
      if (trimmed.length > maxLength) {
        // Break long sentence by words
        const words = trimmed.split(" ");
        let sub = "";
        for (const w of words) {
          if (sub.length + w.length + 1 <= maxLength) {
            sub = sub ? `${sub} ${w}` : w;
          } else {
            if (sub) chunks.push(sub);
            sub = w;
          }
        }
        if (sub) current = sub;
        else current = "";
      } else {
        current = trimmed;
      }
    }
  }

  if (current) chunks.push(current);
  return chunks;
}

/**
 * Generates an MP3 audio Buffer using Sinhala neural TTS.
 * @param text The text to synthesize into spoken speech.
 * @param preferredLang "si" for Sinhala (default), or "en" for English.
 */
export async function generateSinhalaTTS(text: string, preferredLang?: "si" | "en"): Promise<Buffer | null> {
  const cleaned = cleanTextForTTS(text);
  if (!cleaned) return null;

  const hasSinhalaUnicode = /[\u0D80-\u0DFF]/.test(cleaned);
  const lang = preferredLang || (hasSinhalaUnicode ? "si" : "si");

  const chunks = splitIntoTTSChunks(cleaned, 160);
  const audioBuffers: Buffer[] = [];

  for (const chunk of chunks) {
    try {
      const url = `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(chunk)}&tl=${lang}&client=tw-ob`;
      const res = await fetch(url, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          Accept: "audio/mpeg,audio/*;q=0.9",
        },
        signal: AbortSignal.timeout(8000),
      });

      if (!res.ok) {
        console.warn(`[TTS] Fetch chunk failed: HTTP ${res.status}`);
        continue;
      }

      const arrayBuf = await res.arrayBuffer();
      if (arrayBuf.byteLength > 0) {
        audioBuffers.push(Buffer.from(arrayBuf));
      }
    } catch (err) {
      console.warn("[TTS] Error generating audio chunk:", err);
    }
  }

  if (audioBuffers.length === 0) return null;
  return Buffer.concat(audioBuffers);
}
