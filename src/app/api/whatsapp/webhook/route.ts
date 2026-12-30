import { NextResponse } from "next/server";
import { handleInboundWhatsAppMessage } from "@/lib/whatsappAssistant";
import { downloadEvolutionMediaBase64, sendEvolutionWhatsApp } from "@/lib/evolution";
import { transcribeSinhalaAudio } from "@/lib/audioTranscription";
import { processInboundWhatsAppPhoto } from "@/lib/visionAssistant";
import { runReminderWatchdog } from "@/lib/secondBrain";

export async function GET() {
  return NextResponse.json({
    ok: true,
    service: "Chithila AI WhatsApp Assistant Webhook",
    status: "online",
    evolution: {
      url: "https://evo.chithilatransport.lk",
      instance: "chithila-portal",
    },
    version: "2026.12.30-v2-voice-sinhala",
    features: [
      "Sinhala/Singlish Gemini Voice Note Transcription",
      "Air Force Day Pass PDF Generation",
      "Direct Invoice & PO Generator",
      "Second Brain Sinhala Reminders & Expenses",
    ],
  });
}

export async function POST(request: Request) {
  try {
    // Check and trigger due reminders in background
    runReminderWatchdog().catch((err) => console.warn("[Watchdog Background Note]", err));

    const url = new URL(request.url);
    const tokenHeader = request.headers.get("x-evolution-token") || request.headers.get("apikey");
    const tokenQuery = url.searchParams.get("token");
    const incomingToken = (tokenHeader || tokenQuery || "").trim();

    // Verify webhook secret if configured
    const configuredSecret = (process.env.EVOLUTION_WEBHOOK_SECRET || "").trim();
    if (configuredSecret && incomingToken && incomingToken !== configuredSecret) {
      console.warn("[WEBHOOK AUTH FAILED] Provided token did not match EVOLUTION_WEBHOOK_SECRET.");
      return NextResponse.json({ error: "Unauthorized webhook token" }, { status: 401 });
    }

    const payload = await request.json().catch(() => ({}));
    const event = payload.event || payload.type || "";

    // Ignore non-message events (e.g. presence.update, connection.update)
    if (event && !event.toLowerCase().includes("message")) {
      return NextResponse.json({ ok: true, ignored: `event_${event}` });
    }

    // Evolution API payload extraction
    const data = payload.data || payload;
    const key = data.key || {};

    const fromMe = Boolean(key.fromMe);
    if (fromMe) {
      return NextResponse.json({ ok: true, ignored: "from_me" });
    }

    const remoteJid = key.remoteJid || data.remoteJid || data.sender || data.participant || "";
    const altJid = key.remoteJidAlt || data.remoteJidAlt || key.participantAlt || data.participantAlt || "";

    if (!remoteJid) {
      return NextResponse.json({ ok: true, ignored: "no_remote_jid" });
    }

    // Ignore group chats
    if (remoteJid.endsWith("@g.us") || remoteJid.includes("-")) {
      return NextResponse.json({ ok: true, ignored: "group_message" });
    }

    // Extract sender phone, preferring altJid if remoteJid is a WhatsApp LID (@lid)
    let senderPhone = "";
    if (altJid && !altJid.endsWith("@lid")) {
      senderPhone = altJid.replace(/@.*$/, "").replace(/\D/g, "");
    }
    if (!senderPhone) {
      senderPhone = remoteJid.replace(/@.*$/, "").replace(/\D/g, "");
    }

    const replyTarget = remoteJid.endsWith("@lid") ? remoteJid : senderPhone;
    const messageId = key.id || data.id || `wa-${Date.now()}`;

    // Extract text from all potential Evolution message formats
    const messageObj = data.message || {};
    let incomingText =
      messageObj.conversation ||
      messageObj.extendedTextMessage?.text ||
      messageObj.imageMessage?.caption ||
      messageObj.documentMessage?.caption ||
      messageObj.videoMessage?.caption ||
      data.body ||
      "";

    let isVoiceNote = false;
    let voiceTranscript = "";

    // Check for Audio / PTT (Voice Message)
    const isAudio = Boolean(
      messageObj.audioMessage ||
      messageObj.pttMessage ||
      data.messageType === "audioMessage" ||
      data.messageType === "pttMessage"
    );

    if (isAudio && !incomingText.trim()) {
      console.log(`[VOICE MESSAGE DETECTED] From ${senderPhone}, downloading audio for transcription...`);
      const media = await downloadEvolutionMediaBase64(data);
      if (media && media.base64) {
        const transcript = await transcribeSinhalaAudio({
          base64Audio: media.base64,
          mimeType: media.mimeType,
        });

        if (transcript) {
          incomingText = transcript;
          isVoiceNote = true;
          voiceTranscript = transcript;
          console.log(`[VOICE TRANSCRIBED] "${transcript}"`);
        } else {
          const couldNotHearMsg =
            `🎙️ *Could not clearly hear the voice message.*\n\n` +
            `Please record again in a quieter area or type your request (e.g. _Pass for Bandara 8993 tomorrow_ or _Invoice MAS Holdings 45000_).`;
          await sendEvolutionWhatsApp({ to: replyTarget, message: couldNotHearMsg });
          return NextResponse.json({ ok: true, handled: true, reason: "audio_transcription_failed" });
        }
      } else {
        const fetchFailedMsg =
          `🎙️ *Unable to download voice message from WhatsApp.*\n\n` +
          `Please check your internet connection or type your message.`;
        await sendEvolutionWhatsApp({ to: replyTarget, message: fetchFailedMsg });
        return NextResponse.json({ ok: true, handled: true, reason: "audio_download_failed" });
      }
    }

    // Check for Image / Photo (Memorae Vision: Notice -> Calendar, Receipt -> Task, Document -> Pass)
    const isImage = Boolean(
      messageObj.imageMessage ||
      data.messageType === "imageMessage" ||
      (messageObj.documentMessage?.mimetype || "").startsWith("image/")
    );

    if (isImage) {
      console.log(`[PHOTO DETECTED] From ${senderPhone}, downloading image for Memorae Vision analysis...`);
      const media = await downloadEvolutionMediaBase64(data);
      if (media && media.base64) {
        const photoReply = await processInboundWhatsAppPhoto({
          userIdOrPhone: senderPhone,
          userName: "Chithila Personnel",
          base64Image: media.base64,
          mimeType: media.mimeType,
          caption: incomingText,
        });

        if (photoReply) {
          await sendEvolutionWhatsApp({ to: replyTarget, message: photoReply });
          return NextResponse.json({ ok: true, handled: true, type: "photo_processed", reply: photoReply });
        }
      }
    }

    if (!incomingText.trim()) {
      return NextResponse.json({ ok: true, ignored: "empty_text" });
    }

    // Delegate to assistant engine
    const result = await handleInboundWhatsAppMessage({
      messageId,
      remoteJid,
      senderPhone,
      fromMe,
      body: incomingText,
      rawPayload: payload,
      isVoiceNote,
      voiceTranscript,
    });

    return NextResponse.json({
      ok: true,
      messageId,
      sender: senderPhone,
      result,
    });
  } catch (err) {
    console.error("Evolution webhook processing error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Webhook handler failed" },
      { status: 500 }
    );
  }
}
