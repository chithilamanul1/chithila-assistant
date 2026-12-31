import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import {
  createFriend,
  createReminder,
  deleteFriend,
  listAirforceDriverProfiles,
  listFriends,
} from "@/lib/db";
import { sendEvolutionWhatsApp } from "@/lib/evolution";
import { canonicalSriLankaNumber } from "@/lib/notify";
import type { FriendContactRecord } from "@/lib/types";

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized. Please log in." }, { status: 401 });
  }

  try {
    const [friends, drivers] = await Promise.all([
      listFriends(),
      listAirforceDriverProfiles().catch(() => []),
    ]);

    return NextResponse.json({
      success: true,
      friends,
      drivers,
    });
  } catch (err) {
    console.error("GET /api/friends error:", err);
    return NextResponse.json({ error: "Failed to load friends & team contacts" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized. Please log in." }, { status: 401 });
  }

  try {
    const body = await req.json();
    const { action } = body || {};

    if (action === "CREATE_FRIEND") {
      const name = String(body.name || "").trim();
      const rawPhone = String(body.phone || "").trim();
      const phone = canonicalSriLankaNumber(rawPhone) || rawPhone.replace(/\D/g, "");
      const group = (body.group || "FRIEND") as FriendContactRecord["group"];
      const notes = body.notes ? String(body.notes).trim() : null;

      if (!name || !phone || phone.length < 9) {
        return NextResponse.json(
          { error: "Valid name and phone number are required." },
          { status: 400 }
        );
      }

      const friend = await createFriend({
        owner_id: user.id,
        name,
        phone,
        group,
        notes,
      });

      return NextResponse.json({ success: true, friend });
    }

    if (action === "DELETE_FRIEND") {
      const id = String(body.id || "").trim();
      if (!id) return NextResponse.json({ error: "Contact id is required." }, { status: 400 });
      const deleted = await deleteFriend(id);
      return NextResponse.json({ success: deleted });
    }

    if (action === "SEND_MESSAGE") {
      const rawPhone = String(body.phone || "").trim();
      const message = String(body.message || "").trim();
      const phone = canonicalSriLankaNumber(rawPhone) || rawPhone.replace(/\D/g, "");
      if (!phone || !message) {
        return NextResponse.json({ error: "Phone and message are required." }, { status: 400 });
      }
      const sent = await sendEvolutionWhatsApp({ to: phone, message });
      return NextResponse.json({ success: sent.ok, sent });
    }

    if (action === "SEND_REMINDER") {
      const name = String(body.name || "Friend").trim();
      const rawPhone = String(body.phone || "").trim();
      const title = String(body.title || "").trim();
      const remindAt = String(body.remindAt || "").trim();
      const phone = canonicalSriLankaNumber(rawPhone) || rawPhone.replace(/\D/g, "");

      if (!phone || !title || !remindAt) {
        return NextResponse.json(
          { error: "Phone, reminder title, and date/time are required." },
          { status: 400 }
        );
      }

      const reminder = await createReminder({
        creator_id: user.id,
        creator_name: user.full_name || user.username || "Admin",
        target_user_id: null,
        target_phone: phone,
        title: `${name}: ${title}`,
        remind_at: new Date(remindAt).toISOString(),
        is_critical: Boolean(body.isCritical),
        status: "PENDING",
        escalated_to_sms: false,
      });

      return NextResponse.json({ success: true, reminder });
    }

    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (err) {
    console.error("POST /api/friends error:", err);
    return NextResponse.json({ error: "Failed to process contact action" }, { status: 500 });
  }
}
