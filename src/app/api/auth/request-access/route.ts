import { NextResponse } from "next/server";
import { createFriend, findFriendByPhone } from "@/lib/db";
import { sendEvolutionWhatsApp } from "@/lib/evolution";
import { canonicalSriLankaNumber } from "@/lib/notify";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const name = String(body?.name || "").trim();
    const rawPhone = String(body?.phone || "").trim();
    const notes = body?.notes ? String(body.notes).trim().slice(0, 200) : null;
    const phone = canonicalSriLankaNumber(rawPhone) || rawPhone.replace(/\D/g, "");

    if (!name || name.length < 2 || !phone || phone.length < 9) {
      return NextResponse.json(
        { error: "Please enter a valid name and WhatsApp phone number." },
        { status: 400 }
      );
    }

    const existing = await findFriendByPhone(phone);
    if (existing) {
      if (existing.access_status === "ACTIVE") {
        return NextResponse.json({
          success: true,
          status: "ACTIVE",
          message: "You already have access! Use WhatsApp Magic Link on the login page.",
        });
      }
      return NextResponse.json({
        success: true,
        status: "PENDING",
        message: "Your access request is already pending approval.",
      });
    }

    await createFriend({
      owner_id: "public_request",
      name: name.slice(0, 80),
      phone,
      group: "FRIEND",
      notes,
      access_status: "PENDING",
      bot_access_enabled: false,
      monthly_quota_limit: 100,
      daily_quota_limit: 25,
    });

    const adminPhone = (process.env.ADMIN_WHATSAPP_NUMBER || "").replace(/\D/g, "");
    if (adminPhone) {
      sendEvolutionWhatsApp({
        to: adminPhone,
        message:
          `📩 *New Sera AI Access Request*\n` +
          `Name: ${name}\n` +
          `Phone: +${phone}\n` +
          (notes ? `Note: ${notes}\n` : "") +
          `\nApprove or reject in your dashboard → Friends & Team.`,
      }).catch((err) => console.warn("[Admin Request Notify Error]", err));
    }

    return NextResponse.json({
      success: true,
      status: "PENDING",
      message: "Request sent! Once approved, you'll get a WhatsApp message with your login link.",
    });
  } catch (err) {
    console.error("POST /api/auth/request-access error:", err);
    return NextResponse.json({ error: "Failed to submit access request." }, { status: 500 });
  }
}
