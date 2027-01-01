import { NextResponse } from "next/server";
import { getSessionUser, isAdminUser } from "@/lib/auth";
import {
  createFriend,
  createMagicLoginToken,
  createReminder,
  deleteFriend,
  findFriendById,
  listAirforceDriverProfiles,
  listFriends,
  updateFriend,
  upsertFriendPortalUser,
} from "@/lib/db";
import { sendEvolutionWhatsApp } from "@/lib/evolution";
import { canonicalSriLankaNumber } from "@/lib/notify";
import type {
  FriendContactRecord,
  PersonaTone,
  PreferredLanguage,
  UserFeatureFlags,
} from "@/lib/types";

function getAppOrigin(req: Request): string {
  const envUrl = (process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL || "").trim().replace(/\/$/, "");
  if (envUrl && !envUrl.includes("0.0.0.0") && !envUrl.includes("localhost")) return envUrl;
  const fwdHost = req.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const fwdProto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || "https";
  if (fwdHost && !fwdHost.includes("0.0.0.0") && !fwdHost.includes("localhost")) {
    return `${fwdProto}://${fwdHost}`;
  }
  const host = req.headers.get("host")?.trim();
  if (host && !host.includes("0.0.0.0") && !host.includes("localhost")) {
    return `https://${host}`;
  }
  return "https://assistant.seranex.lk";
}

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized. Please log in." }, { status: 401 });
  }

  try {
    const [friends, drivers] = await Promise.all([
      listFriends(),
      isAdminUser(user) ? listAirforceDriverProfiles().catch(() => []) : Promise.resolve([]),
    ]);

    return NextResponse.json({
      success: true,
      friends: isAdminUser(user) ? friends : friends.filter((f) => f.access_status === "ACTIVE" || !f.access_status),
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

    const adminActions = new Set([
      "CREATE_FRIEND",
      "APPROVE_FRIEND",
      "SUSPEND_FRIEND",
      "UPDATE_FRIEND",
      "DELETE_FRIEND",
      "SEND_MAGIC_LINK",
    ]);

    if (adminActions.has(action) && !isAdminUser(user)) {
      return NextResponse.json({ error: "Forbidden. Admin access required." }, { status: 403 });
    }

    if (action === "CREATE_FRIEND") {
      const name = String(body.name || "").trim();
      const rawPhone = String(body.phone || "").trim();
      const phone = canonicalSriLankaNumber(rawPhone) || rawPhone.replace(/\D/g, "");
      const group = (body.group || "FRIEND") as FriendContactRecord["group"];
      const notes = body.notes ? String(body.notes).trim() : null;
      const monthlyQuotaLimit = Number.isFinite(Number(body.monthlyQuotaLimit))
        ? Math.max(1, Number(body.monthlyQuotaLimit))
        : 100;
      const dailyQuotaLimit = Number.isFinite(Number(body.dailyQuotaLimit))
        ? Math.max(1, Number(body.dailyQuotaLimit))
        : 25;
      const preferredLanguage = (body.preferredLanguage || "singlish") as PreferredLanguage;
      const personaTone = (body.personaTone || "friendly") as PersonaTone;
      const featureFlags = body.featureFlags as UserFeatureFlags | undefined;
      const botAccessEnabled = body.botAccessEnabled !== false;
      const sendWelcome = body.sendWelcome !== false;

      if (!name || !phone || phone.length < 9) {
        return NextResponse.json(
          { error: "Valid name and phone number are required." },
          { status: 400 }
        );
      }

      const portalUser = await upsertFriendPortalUser({
        name,
        phone,
        access_status: "ACTIVE",
        bot_access_enabled: botAccessEnabled,
        monthly_quota_limit: monthlyQuotaLimit,
        daily_quota_limit: dailyQuotaLimit,
        preferred_language: preferredLanguage,
        persona_tone: personaTone,
        feature_flags: featureFlags,
      });

      const friend = await createFriend({
        owner_id: user.id,
        user_id: portalUser.id,
        name,
        phone,
        group,
        notes,
        access_status: "ACTIVE",
        bot_access_enabled: botAccessEnabled,
        monthly_quota_limit: monthlyQuotaLimit,
        daily_quota_limit: dailyQuotaLimit,
        preferred_language: preferredLanguage,
        persona_tone: personaTone,
        feature_flags: featureFlags,
      });

      if (sendWelcome && botAccessEnabled) {
        try {
          const tokenRec = await createMagicLoginToken(portalUser.id, phone);
          const magicUrl = `${getAppOrigin(req)}/api/auth/magic?token=${encodeURIComponent(tokenRec.token)}`;
          const welcomeMsg =
            `👋 Hi ${name}! Welcome to *Sera AI*.\n\n` +
            `Your WhatsApp assistant is now active! You can send me:\n` +
            `• Reminders ("heta 8ta gym remind karanna")\n` +
            `• Expenses ("lunch 650")\n` +
            `• Lists & tasks ("add milk to shopping list")\n` +
            `• Photos, PDFs & Sinhala voice notes to save in Memory\n\n` +
            `🔗 *Open your private dashboard (1-click login link, valid 15 min):*\n${magicUrl}`;
          await sendEvolutionWhatsApp({ to: phone, message: welcomeMsg });
        } catch (err) {
          console.warn("[Welcome WhatsApp Error]", err);
        }
      }

      return NextResponse.json({ success: true, friend });
    }

    if (action === "APPROVE_FRIEND") {
      const id = String(body.id || "").trim();
      if (!id) return NextResponse.json({ error: "Contact id is required." }, { status: 400 });
      const existing = await findFriendById(id);
      if (!existing) return NextResponse.json({ error: "Friend not found." }, { status: 404 });

      const portalUser = await upsertFriendPortalUser({
        name: existing.name,
        phone: existing.phone,
        access_status: "ACTIVE",
        bot_access_enabled: true,
        monthly_quota_limit: existing.monthly_quota_limit ?? 100,
        daily_quota_limit: existing.daily_quota_limit ?? 25,
        preferred_language: existing.preferred_language ?? "singlish",
        persona_tone: existing.persona_tone ?? "friendly",
        feature_flags: existing.feature_flags,
      });

      const updated = await updateFriend(id, {
        user_id: portalUser.id,
        access_status: "ACTIVE",
        bot_access_enabled: true,
      });

      try {
        const tokenRec = await createMagicLoginToken(portalUser.id, existing.phone);
        const magicUrl = `${getAppOrigin(req)}/api/auth/magic?token=${encodeURIComponent(tokenRec.token)}`;
        await sendEvolutionWhatsApp({
          to: existing.phone,
          message:
            `✅ Hi ${existing.name}! Your access to *Sera AI* has been approved.\n\n` +
            `You can chat with me right here on WhatsApp or open your private dashboard:\n${magicUrl}\n(Link expires in 15 minutes.)`,
        });
      } catch (err) {
        console.warn("[Approve WhatsApp Error]", err);
      }

      return NextResponse.json({ success: true, friend: updated });
    }

    if (action === "SUSPEND_FRIEND") {
      const id = String(body.id || "").trim();
      if (!id) return NextResponse.json({ error: "Contact id is required." }, { status: 400 });
      const existing = await findFriendById(id);
      if (!existing) return NextResponse.json({ error: "Friend not found." }, { status: 404 });

      await upsertFriendPortalUser({
        name: existing.name,
        phone: existing.phone,
        access_status: "SUSPENDED",
        bot_access_enabled: false,
      });

      const updated = await updateFriend(id, {
        access_status: "SUSPENDED",
        bot_access_enabled: false,
      });
      return NextResponse.json({ success: true, friend: updated });
    }

    if (action === "UPDATE_FRIEND") {
      const id = String(body.id || "").trim();
      if (!id) return NextResponse.json({ error: "Contact id is required." }, { status: 400 });
      const existing = await findFriendById(id);
      if (!existing) return NextResponse.json({ error: "Friend not found." }, { status: 404 });

      const patch: Partial<FriendContactRecord> = {};
      if (body.name !== undefined) patch.name = String(body.name).trim();
      if (body.group !== undefined) patch.group = body.group as FriendContactRecord["group"];
      if (body.notes !== undefined) patch.notes = body.notes ? String(body.notes).trim() : null;
      if (body.botAccessEnabled !== undefined) patch.bot_access_enabled = Boolean(body.botAccessEnabled);
      if (body.accessStatus !== undefined) patch.access_status = body.accessStatus;
      if (body.monthlyQuotaLimit !== undefined && Number.isFinite(Number(body.monthlyQuotaLimit))) {
        patch.monthly_quota_limit = Math.max(1, Number(body.monthlyQuotaLimit));
      }
      if (body.dailyQuotaLimit !== undefined && Number.isFinite(Number(body.dailyQuotaLimit))) {
        patch.daily_quota_limit = Math.max(1, Number(body.dailyQuotaLimit));
      }
      if (body.preferredLanguage !== undefined) patch.preferred_language = body.preferredLanguage;
      if (body.personaTone !== undefined) patch.persona_tone = body.personaTone;
      if (body.featureFlags !== undefined) patch.feature_flags = body.featureFlags;

      const merged = { ...existing, ...patch };
      const portalUser = await upsertFriendPortalUser({
        name: merged.name,
        phone: merged.phone,
        access_status: merged.access_status ?? "ACTIVE",
        bot_access_enabled: merged.bot_access_enabled ?? true,
        monthly_quota_limit: merged.monthly_quota_limit ?? 100,
        daily_quota_limit: merged.daily_quota_limit ?? 25,
        preferred_language: merged.preferred_language ?? "singlish",
        persona_tone: merged.persona_tone ?? "friendly",
        feature_flags: merged.feature_flags,
      });

      const updated = await updateFriend(id, { ...patch, user_id: portalUser.id });
      return NextResponse.json({ success: true, friend: updated });
    }

    if (action === "SEND_MAGIC_LINK") {
      const id = String(body.id || "").trim();
      const existing = id ? await findFriendById(id) : null;
      if (!existing) return NextResponse.json({ error: "Friend not found." }, { status: 404 });

      const portalUser = await upsertFriendPortalUser({
        name: existing.name,
        phone: existing.phone,
        access_status: existing.access_status ?? "ACTIVE",
        bot_access_enabled: existing.bot_access_enabled ?? true,
      });

      const tokenRec = await createMagicLoginToken(portalUser.id, existing.phone);
      const magicUrl = `${getAppOrigin(req)}/api/auth/magic?token=${encodeURIComponent(tokenRec.token)}`;
      const sent = await sendEvolutionWhatsApp({
        to: existing.phone,
        message:
          `🔐 *Sera AI Dashboard Login*\n\n` +
          `Tap this 1-time link to log in (expires in 15 minutes):\n${magicUrl}`,
      });
      return NextResponse.json({ success: sent.ok, sent });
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
