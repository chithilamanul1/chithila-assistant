import {
  addListItem,
  createFamilyExpense,
  createMemory,
  createReminder,
  createUserTask,
  getUserOrCreateList,
  getUserOrCreateTaskBoard,
} from "./db";
import { parseRelativeDate, detectFamilyMemberAndCategory, formatFamilyMemberLabel } from "./whatsappAssistant";
import { parseReminderTimeAndDate } from "./secondBrain";

export interface VisionAnalysisResult {
  category:
    | "NOTICE_OR_MEETING"
    | "BILL_OR_RECEIPT"
    | "WIFI_OR_DEVICE_LABEL"
    | "BUSINESS_CARD"
    | "DRIVER_OR_VEHICLE_DOC"
    | "LIST_OR_NOTE"
    | "GENERAL_PHOTO";
  title?: string;
  summary?: string;
  dateStr?: string;
  timeStr?: string;
  amount?: number;
  vendor?: string;
  wifiSsid?: string;
  wifiPassword?: string;
  contactName?: string;
  contactPhone?: string;
  contactEmail?: string;
  contactCompany?: string;
  driverName?: string;
  driverNic?: string;
  vehicleNumber?: string;
  driverPhone?: string;
  listItems?: string[];
  conversationalReply?: string;
}

/**
 * Analyzes an incoming photo/document image from WhatsApp using Gemini Multimodal Vision.
 * Powers Memorae-style photo inputs (Meeting Notices -> Calendar/Reminder, Bills -> Tasks/Expenses, NIC -> Pass/Profile).
 */
export async function analyzeWhatsAppPhotoWithVision(params: {
  base64Image: string;
  mimeType?: string;
  caption?: string;
}): Promise<VisionAnalysisResult | null> {
  const openRouterKey = (process.env.OPENROUTER_API_KEY || "").trim();
  const directGeminiKey = (
    process.env.GEMINI_API_KEY?.startsWith("AIzaSy")
      ? process.env.GEMINI_API_KEY
      : process.env.GOOGLE_TTS_API_KEY?.startsWith("AIzaSy")
        ? process.env.GOOGLE_TTS_API_KEY
        : process.env.GEMINI_API_KEY || process.env.GOOGLE_TTS_API_KEY || ""
  ).trim();

  if (!params.base64Image) return null;

  // Clean data URL prefix if present
  const cleanBase64 = params.base64Image.replace(/^data:image\/[a-zA-Z0-9.\-_+]+;base64,/, "").trim();
  if (!cleanBase64) return null;

  let mimeType = (params.mimeType || "image/jpeg").split(";")[0].trim().toLowerCase();
  if (!mimeType.startsWith("image/")) {
    mimeType = "image/jpeg";
  }

  const systemInstruction = `You are the Multimodal Vision AI for the Memorae-level personal and transport WhatsApp assistant in Sri Lanka.
Analyze the provided image and any user caption carefully.

Classify the image into one of these categories:
1. "NOTICE_OR_MEETING": A committee meeting notice, event flyer, calendar notice, invitation, announcement, or schedule with dates/times.
2. "BILL_OR_RECEIPT": A bill (electricity, water, telecom, internet), purchase receipt, fuel slip, invoice, or payment document with prices/amounts.
3. "WIFI_OR_DEVICE_LABEL": A photo of a Wi-Fi router sticker, device label, modem tag with SSID/Network Name and Wi-Fi Password.
4. "BUSINESS_CARD": A personal or corporate business card with contact name, phone, email, and company.
5. "DRIVER_OR_VEHICLE_DOC": A Sri Lankan National Identity Card (NIC), driving license, passport, vehicle registration (CR), or gate pass document.
6. "LIST_OR_NOTE": A photo of a whiteboard, handwritten notes, to-do list, shopping list, or sticky note.
7. "GENERAL_PHOTO": Any other photo (vehicle, cargo, location, selfie, person, object).

Return strict JSON with this schema:
{
  "category": "NOTICE_OR_MEETING" | "BILL_OR_RECEIPT" | "WIFI_OR_DEVICE_LABEL" | "BUSINESS_CARD" | "DRIVER_OR_VEHICLE_DOC" | "LIST_OR_NOTE" | "GENERAL_PHOTO",
  "title": string or null,
  "summary": string or null,
  "dateStr": string or null (e.g. "Monday", "2026-12-31", or relative day),
  "timeStr": string or null (e.g. "09:00", "14:30"),
  "amount": number or null (numeric total amount in LKR or foreign currency),
  "vendor": string or null (vendor or issuer name),
  "wifiSsid": string or null (Wi-Fi network name),
  "wifiPassword": string or null (Wi-Fi password or network key),
  "contactName": string or null,
  "contactPhone": string or null,
  "contactEmail": string or null,
  "contactCompany": string or null,
  "driverName": string or null,
  "driverNic": string or null,
  "vehicleNumber": string or null,
  "driverPhone": string or null,
  "listItems": string[] or null,
  "conversationalReply": string or null (friendly Singlish or English one-sentence answer if user asked a question in caption)
}

Return ONLY valid JSON. No markdown code blocks or extra text.`;

  const userPrompt = params.caption?.trim()
    ? `User sent this photo with caption: "${params.caption}". Extract details accordingly.`
    : `Analyze this photo and extract all key dates, amounts, names, or tasks.`;

  // 1. Primary Engine: OpenRouter Vision (Fast & Paid)
  if (openRouterKey) {
    try {
      const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${openRouterKey}`,
          "Content-Type": "application/json",
          "HTTP-Referer": process.env.NEXT_PUBLIC_APP_URL || "https://chithilatransport.lk",
          "X-Title": "Chithila Transport Vision AI",
        },
        body: JSON.stringify({
          model: process.env.OPENROUTER_VISION_MODEL || process.env.OPENROUTER_DEFAULT_MODEL || "google/gemini-3.8-flash",
          messages: [
            {
              role: "user",
              content: [
                { type: "text", text: `${systemInstruction}\n\n${userPrompt}` },
                {
                  type: "image_url",
                  image_url: {
                    url: `data:${mimeType};base64,${cleanBase64}`,
                  },
                },
              ],
            },
          ],
        }),
        signal: AbortSignal.timeout(20000),
      });

      if (res.ok) {
        const data = await res.json().catch(() => null);
        const textOutput = data?.choices?.[0]?.message?.content?.trim() || "";
        const jsonMatch = textOutput.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          return JSON.parse(jsonMatch[0]) as VisionAnalysisResult;
        }
      } else {
        console.warn("[OpenRouter Vision HTTP Error]", res.status, await res.text().catch(() => ""));
      }
    } catch (err) {
      console.warn("[OpenRouter Vision Exception]", err);
    }
  }

  // 2. Secondary Engine: Direct Google Gemini API
  if (directGeminiKey && !directGeminiKey.includes("ByWPPi")) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${directGeminiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  { text: systemInstruction },
                  { text: userPrompt },
                  {
                    inlineData: {
                      mimeType,
                      data: cleanBase64,
                    },
                  },
                ],
              },
            ],
            generationConfig: {
              temperature: 0.1,
              maxOutputTokens: 600,
            },
          }),
          signal: AbortSignal.timeout(18000),
        }
      );

      if (res.ok) {
        const data = await res.json().catch(() => null);
        const textOutput = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || "";
        const jsonMatch = textOutput.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          return JSON.parse(jsonMatch[0]) as VisionAnalysisResult;
        }
      }
    } catch (err) {
      console.warn("[Direct Gemini Vision Exception]", err);
    }
  }

  return null;
}

/**
 * Handles an incoming photo from WhatsApp and performs the corresponding Memorae action.
 */
export async function processInboundWhatsAppPhoto(params: {
  userIdOrPhone: string;
  userName: string;
  base64Image: string;
  mimeType?: string;
  caption?: string;
  mediaPath?: string;
  fileName?: string;
}): Promise<string> {
  const { userIdOrPhone, userName, base64Image, mimeType, caption, mediaPath, fileName } = params;

  const analysis = await analyzeWhatsAppPhotoWithVision({
    base64Image,
    mimeType,
    caption,
  });

  if (!analysis) {
    return (
      `📸 *Photo Received!*\n\n` +
      `I received your photo, but couldn't clearly read specific text or numbers.\n` +
      `You can tell me what to do with it (e.g., _"Remind me about this bill tomorrow"_ or _"Save this note"_).`
    );
  }

  // 1. NOTICE OR MEETING (Memorae: Photo of committee notice -> Calendar / Reminder)
  if (analysis.category === "NOTICE_OR_MEETING") {
    const rawWhen = `${analysis.dateStr || "tomorrow"} ${analysis.timeStr || "09:00"}`.trim();
    const { isoString, displayString } = parseReminderTimeAndDate(rawWhen);
    const meetingTitle = analysis.title || analysis.summary || "Scheduled Meeting / Event";

    await createReminder({
      creator_id: userIdOrPhone,
      creator_name: userName,
      target_user_id: userIdOrPhone,
      target_phone: userIdOrPhone,
      title: meetingTitle,
      remind_at: isoString,
      is_critical: false,
      status: "PENDING",
      escalated_to_sms: false,
    });

    const board = await getUserOrCreateTaskBoard(userIdOrPhone);
    await createUserTask({
      boardId: board.id,
      ownerId: userIdOrPhone,
      title: `📅 ${meetingTitle} (${displayString})`,
      columnStatus: "THIS_WEEK",
      priority: "HIGH",
    });

    return (
      `📅 *Meeting / Notice Added to Calendar!* (Memorae Vision 🧠)\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `📌 *Event:* ${meetingTitle}\n` +
      `⏰ *Scheduled:* ${displayString}\n` +
      (analysis.summary ? `ℹ️ *Details:* ${analysis.summary}\n` : "") +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `Done. I'll remind you ${displayString}. Reply _"today"_ to see your schedule.`
    );
  }

  // 2. BILL OR RECEIPT (Memorae: Forwarded bill / Photo of receipt -> Expense / To-Pay Task)
  if (analysis.category === "BILL_OR_RECEIPT") {
    const rawAmt = Number(analysis.amount) || 0;
    const amountStr = rawAmt > 0 ? `LKR ${rawAmt.toLocaleString("en-US")}` : "";
    const vendor = analysis.vendor || "Bill / Receipt";
    const billTitle = `Pay ${vendor} ${amountStr}`.trim();

    // Add to task board
    const board = await getUserOrCreateTaskBoard(userIdOrPhone);
    await createUserTask({
      boardId: board.id,
      ownerId: userIdOrPhone,
      title: billTitle,
      columnStatus: "TODAY",
      priority: "HIGH",
    });

    // Save to Home & Family Financial Manager!
    let memberLabel = "Me";
    if (rawAmt > 0) {
      const { member, category } = detectFamilyMemberAndCategory(`${vendor} ${analysis.summary || ""}`);
      memberLabel = formatFamilyMemberLabel(member);
      await createFamilyExpense({
        ownerId: userIdOrPhone,
        member,
        amount: rawAmt,
        category,
        description: `${vendor} (Bill/Receipt Photo)`,
      }).catch((err) => console.warn("[Vision createFamilyExpense Error]", err));
    }

    // Save as memory expense with durable media attachment
    await createMemory({
      owner_id: userIdOrPhone,
      source_type: "IMAGE",
      content_text: `Expense/Bill: ${vendor} ${amountStr} ${analysis.summary || ""}`.trim(),
      media_path: mediaPath || null,
      extracted_metadata: {
        fileName: fileName || "receipt.jpg",
        mimeType: mimeType || "image/jpeg",
        isReceipt: true,
        vendor,
        amount: rawAmt,
      },
      is_archived: false,
    });

    return (
      `🧾 *Bill / Receipt Logged to Family Finances!* (Memorae Vision 🧠)\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `🏢 *Vendor:* ${vendor}\n` +
      (amountStr ? `💰 *Amount:* ${amountStr} (${memberLabel})\n` : "") +
      (analysis.dateStr ? `📅 *Due / Date:* ${analysis.dateStr}\n` : "") +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `Done. Logged in your *Family Financial Manager* & added to today's To-Pay tasks!`
    );
  }

  // 2.5 WIFI OR DEVICE LABEL (Memorae: Turn router label into Wi-Fi password)
  if (analysis.category === "WIFI_OR_DEVICE_LABEL") {
    const ssid = analysis.wifiSsid || analysis.title || "Home Wi-Fi";
    const pass = analysis.wifiPassword || "Not detected";

    await createMemory({
      owner_id: userIdOrPhone,
      source_type: "IMAGE",
      content_text: `Wi-Fi Network SSID: ${ssid}, Password: ${pass}`,
      is_archived: false,
    });

    return (
      `📶 *Wi-Fi Router Password Stored!* (Memorae Vision 🧠)\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `📡 *Network (SSID):* ${ssid}\n` +
      `🔑 *Password:* \`${pass}\`\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `Saved to your photographic memory! Ask me _"Wi-Fi password eka mokakda"_ anytime to retrieve it.`
    );
  }

  // 2.6 BUSINESS CARD (Memorae: Turn business card into saved contact)
  if (analysis.category === "BUSINESS_CARD") {
    const contact = analysis.contactName || analysis.title || "New Contact";
    const phone = analysis.contactPhone || "";
    const email = analysis.contactEmail || "";
    const company = analysis.contactCompany || analysis.vendor || "";

    await createMemory({
      owner_id: userIdOrPhone,
      source_type: "IMAGE",
      content_text: `Contact: ${contact}, Phone: ${phone}, Email: ${email}, Company: ${company}`,
      is_archived: false,
    });

    return (
      `👤 *Business Card Saved to Contacts!* (Memorae Vision 🧠)\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `• *Name:* ${contact}\n` +
      (company ? `• *Company:* ${company}\n` : "") +
      (phone ? `• *Phone:* ${phone}\n` : "") +
      (email ? `• *Email:* ${email}\n` : "") +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `Saved to your Second Brain! Reply _"Recall ${contact}"_ anytime to find their details.`
    );
  }

  // 3. DRIVER OR VEHICLE DOC (NIC / License / CR / Gate Pass)
  if (analysis.category === "DRIVER_OR_VEHICLE_DOC") {
    const driver = analysis.driverName || "Driver";
    const nic = analysis.driverNic || "N/A";
    const veh = analysis.vehicleNumber || "WP PP - 8993";

    await createMemory({
      owner_id: userIdOrPhone,
      source_type: "IMAGE",
      content_text: `Driver Document: Name: ${driver}, NIC: ${nic}, Vehicle: ${veh}`,
      is_archived: false,
    });

    return (
      `🪖 *Driver Identity Document Recognized!*\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `👤 *Driver Name:* ${driver}\n` +
      `🆔 *NIC / ID:* ${nic}\n` +
      `🚛 *Vehicle:* ${veh}\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `Details saved to memory. To create an Air Force Pass for this driver, reply:\n` +
      `_Pass for ${driver} ${veh} tomorrow_`
    );
  }

  // 4. LIST OR NOTES (Whiteboard / Sticky note)
  if (analysis.category === "LIST_OR_NOTE" && analysis.listItems && analysis.listItems.length > 0) {
    const list = await getUserOrCreateList(userIdOrPhone, "Personal Checklist");
    for (const item of analysis.listItems) {
      await addListItem(list.id, item);
    }

    const preview = analysis.listItems.map((item, i) => `${i + 1}. [ ] ${item}`).join("\n");
    return (
      `📝 *Notes Unpacked to Your Checklist!* (${analysis.listItems.length} items)\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `${preview}\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `Reply _"list"_ to view all your checklist items.`
    );
  }

  // 5. GENERAL PHOTO
  if (mediaPath) {
    await createMemory({
      owner_id: userIdOrPhone,
      source_type: "IMAGE",
      content_text: `Photo: ${analysis.summary || analysis.title || caption || "Stored Photo"}`,
      media_path: mediaPath,
      extracted_metadata: {
        fileName: fileName || "photo.jpg",
        mimeType: mimeType || "image/jpeg",
        isImage: true,
      },
      is_archived: false,
    }).catch(() => null);
  }

  if (analysis.conversationalReply) {
    return analysis.conversationalReply;
  }

  if (analysis.summary || analysis.title) {
    return (
      `📸 *Photo Analyzed:*\n\n` +
      `${analysis.summary || analysis.title}\n\n` +
      `_Saved to your memory. You can ask me about this anytime!_`
    );
  }

  return `📸 Photo received and stored in your Second Brain! Send _"Remember [fact]"_ or _"Remind me"_ if you want to set an action for it.`;
}
