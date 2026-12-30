/**
 * Sinhala & Multilingual Google Text-to-Speech (TTS) Engine
 * Generates natural, human-sounding audio responses for WhatsApp Voice Notes (PTT).
 *
 * Supported engines (Cascading with automatic fallback):
 * 1. Google Gemini 3.8 Flash TTS (gemini-3.8-flash-tts / gemini-3.8-flash-lite-tts) with studio-grade delivery & emotion
 * 2. Google Cloud Text-to-Speech API (Neural2 / Journey voices via GOOGLE_TTS_API_KEY)
 * 3. Google Official Sinhala Neural Speech Model (translate_tts with authentic Sri Lankan Sinhala phonetics)
 */

/**
 * Strips markdown, emojis, URLs, and technical codes so TTS reads clean speech.
 */
export function cleanTextForTTS(raw: string): string {
  return raw
    .replace(/```[\s\S]*?```/g, "") // Code blocks
    .replace(/`[^`]+`/g, "") // Inline code
    .replace(/https?:\/\/\S+/g, "") // URLs
    .replace(/[*_~#]/g, "") // Markdown emphasis
    .replace(/^[•\-\*]\s+/gm, "") // List bullets
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "") // Emojis
    .replace(/\b(?:Ref|PO|NIC|AF|CTS|SRX)-[A-Za-z0-9-_]+\b/g, "") // Serial / ref IDs
    .replace(/Reply with a number:[\s\S]*/i, "") // Menu prompts
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Converts structured or Singlish bot replies into a warm, natural 1-2 sentence spoken script
 * in authentic colloquial Sri Lankan Sinhala script (or English) using fast AI.
 * This ensures Google's Sinhala voice pronounces every word naturally without robotic choking.
 */
export async function prepareSpokenScriptForVoiceNote(
  rawText: string,
  preferredLang?: "si" | "en"
): Promise<{ text: string; lang: "si" | "en" }> {
  const cleaned = cleanTextForTTS(rawText);
  if (!cleaned) return { text: "", lang: "si" };

  const openRouterKey = (process.env.OPENROUTER_API_KEY || "").trim();
  const hasSinhalaUnicode = /[\u0D80-\u0DFF]/.test(cleaned);

  // If already clean Sinhala Unicode and short, use directly
  if (hasSinhalaUnicode && cleaned.length < 120 && !cleaned.includes("\n")) {
    return { text: cleaned, lang: "si" };
  }

  if (openRouterKey) {
    try {
      const isEnglishOnly = preferredLang === "en" || (!hasSinhalaUnicode && /^[A-Za-z0-9\s.,!?'"-]+$/.test(cleaned) && !/\b(?:eka|naha|karan|thiyen|inna|giya|oyage|mata|apita|heta|ada|machan|karannada)\b/i.test(cleaned));

      const systemPrompt = isEnglishOnly
        ? "You are creating a natural spoken audio script for a WhatsApp voice note response from a friendly personal assistant.\n" +
          "Convert this written text into a short, warm, natural 1-2 sentence spoken message in English.\n" +
          "Never read bullet points, IDs, or 'reply with a number'. Keep it under 25 words. Output ONLY the spoken text."
        : "You are creating a natural spoken audio script for a WhatsApp voice note response from a friendly Sri Lankan assistant and close buddy.\n" +
          "Convert this written text into a short, warm, natural 1-2 sentence spoken message in colloquial spoken Sri Lankan Sinhala script (e.g. 'හරි මචං, මම ඒ වියදම සේව් කරගත්තා.', 'ඔන්න පාස් එක රෙඩි කරලා දැම්මා මචං.', 'අම්මගේ වියදම් ටික මම අප්ඩේට් කරා.').\n" +
          "Use natural conversational words like 'මචං', 'හරි', 'ඔන්න', 'කරලා තියෙන්නේ'. Never sound robotic, bookish or formal. Never read codes, bullet points, or IDs. Keep it under 22 words. Output ONLY the Sinhala Unicode script.";

      const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${openRouterKey}`,
          "Content-Type": "application/json",
          "HTTP-Referer": process.env.NEXT_PUBLIC_APP_URL || "https://chithilatransport.lk",
          "X-Title": "Chithila Spoken Script AI",
        },
        body: JSON.stringify({
          model: "google/gemini-2.5-flash-lite",
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: cleaned.slice(0, 500) },
          ],
          temperature: 0.2,
          max_tokens: 90,
        }),
        signal: AbortSignal.timeout(3500),
      });

      if (res.ok) {
        const data = await res.json().catch(() => null);
        const script = data?.choices?.[0]?.message?.content?.trim();
        if (script) {
          const scriptHasSinhala = /[\u0D80-\u0DFF]/.test(script);
          return {
            text: script.replace(/^["']|["']$/g, "").trim(),
            lang: scriptHasSinhala ? "si" : isEnglishOnly ? "en" : "si",
          };
        }
      }
    } catch (err) {
      console.warn("[TTS Script Conversion Fallback]", err);
    }
  }

  // Fast regex fallback
  const lang = hasSinhalaUnicode ? "si" : preferredLang || "si";
  return { text: cleaned, lang };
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
 * Synthesizes expressive, human-like speech using Google's flagship Gemini 3.8 Flash TTS model.
 * Directs conversational tone and emotion via speech_metadata.
 */
async function synthesizeGeminiFlashTTS(
  text: string,
  style = "warm, colloquial, friendly Sri Lankan buddy tone"
): Promise<Buffer | null> {
  const apiKey = (process.env.GEMINI_API_KEY || process.env.GOOGLE_TTS_API_KEY || "").trim();
  if (!apiKey || apiKey.includes("ByWPPi")) return null;

  const candidateModels = [
    "gemini-3.8-flash-tts",
    "gemini-3.8-flash-lite-tts",
    "gemini-2.5-flash-preview-tts",
  ];

  for (const model of candidateModels) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
      const payload = {
        contents: [
          {
            parts: [
              {
                text,
                speech_metadata: {
                  style,
                  speaker: "ChithilaAssistant",
                },
              },
            ],
          },
        ],
        generationConfig: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName: "Puck",
              },
            },
          },
        },
      };

      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(10000),
      });

      if (res.ok) {
        const data = await res.json().catch(() => null);
        const part = data?.candidates?.[0]?.content?.parts?.[0];
        const base64Audio = part?.inlineData?.data;
        if (base64Audio) {
          console.log(`[Gemini Flash TTS] Generated voice note successfully using ${model}`);
          return Buffer.from(base64Audio, "base64");
        }
      }
    } catch (err) {
      console.warn(`[Gemini Flash TTS Exception for ${model}]`, err);
    }
  }

  return null;
}

/**
 * Synthesizes English speech using Google Cloud Text-to-Speech API with Neural2/Journey voices.
 */
async function synthesizeGoogleCloudTTS(text: string): Promise<Buffer | null> {
  const apiKey = (
    process.env.GOOGLE_TTS_API_KEY ||
    process.env.GEMINI_API_KEY ||
    ""
  ).trim();

  if (!apiKey || apiKey.includes("ByWPPi")) return null;

  try {
    const res = await fetch(`https://texttospeech.googleapis.com/v1/text:synthesize?key=${apiKey}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        input: { text },
        voice: { languageCode: "en-IN", name: "en-IN-Neural2-B" }, // Natural South Asian English
        audioConfig: { audioEncoding: "MP3", speakingRate: 1.0 },
      }),
      signal: AbortSignal.timeout(8000),
    });

    if (res.ok) {
      const data = await res.json().catch(() => null);
      if (data?.audioContent) {
        return Buffer.from(data.audioContent, "base64");
      }
    }
  } catch (err) {
    console.warn("[Google Cloud TTS Exception]", err);
  }

  return null;
}

/**
 * Generates an MP3 audio Buffer using Google's Neural Sinhala Speech Model.
 * @param text The text to synthesize into spoken speech.
 * @param preferredLang "si" for Sinhala (default), or "en" for English.
 */
export async function generateSinhalaTTS(
  text: string,
  preferredLang?: "si" | "en"
): Promise<Buffer | null> {
  // 1. Prepare natural spoken script (converts Singlish / raw templates into natural spoken Sinhala)
  const { text: spokenScript, lang } = await prepareSpokenScriptForVoiceNote(text, preferredLang);
  if (!spokenScript) return null;

  // 2. Primary: Synthesize with Google Gemini 3.8 Flash TTS
  const geminiAudio = await synthesizeGeminiFlashTTS(spokenScript);
  if (geminiAudio) return geminiAudio;

  // 3. If English and Cloud TTS key available, synthesize with Google Cloud Neural voice
  if (lang === "en") {
    const cloudAudio = await synthesizeGoogleCloudTTS(spokenScript);
    if (cloudAudio) return cloudAudio;
  }

  // 4. Fallback: Synthesize with Google's Sinhala Neural Voice Model (translate_tts with si / en)
  const chunks = splitIntoTTSChunks(spokenScript, 160);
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
        console.warn(`[Google Sinhala TTS] Fetch chunk failed: HTTP ${res.status}`);
        continue;
      }

      const arrayBuf = await res.arrayBuffer();
      if (arrayBuf.byteLength > 0) {
        audioBuffers.push(Buffer.from(arrayBuf));
      }
    } catch (err) {
      console.warn("[Google Sinhala TTS] Error generating audio chunk:", err);
    }
  }

  if (audioBuffers.length === 0) return null;
  return Buffer.concat(audioBuffers);
}
