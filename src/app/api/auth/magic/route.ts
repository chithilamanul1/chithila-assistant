import { NextResponse } from "next/server";
import { createSessionCookieValue, SESSION_COOKIE_NAME } from "@/lib/auth";
import {
  createMagicLoginToken,
  findUserByPhone,
  verifyAndConsumeMagicLoginToken,
} from "@/lib/db";
import { sendEvolutionWhatsApp } from "@/lib/evolution";
import { canonicalSriLankaNumber } from "@/lib/notify";
import { toPublicUser } from "@/lib/types";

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

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const rawPhone = String(body?.phone || "").trim();
    const phone = canonicalSriLankaNumber(rawPhone) || rawPhone.replace(/\D/g, "");

    if (!phone || phone.length < 9) {
      return NextResponse.json({ error: "Please enter a valid WhatsApp phone number." }, { status: 400 });
    }

    const user = await findUserByPhone(phone);
    // Return a generic success message to avoid leaking whether a phone number is registered
    if (!user || !user.is_active || (user.access_status && user.access_status !== "ACTIVE")) {
      return NextResponse.json({
        success: true,
        message: "If your number is approved, a 1-time login link has been sent to your WhatsApp.",
      });
    }

    const tokenRec = await createMagicLoginToken(user.id, phone);
    const magicUrl = `${getAppOrigin(req)}/api/auth/magic?token=${encodeURIComponent(tokenRec.token)}`;

    await sendEvolutionWhatsApp({
      to: phone,
      message:
        `🔐 *Sera AI Dashboard Login*\n\n` +
        `Tap this 1-time link to log in (valid for 15 minutes):\n${magicUrl}\n\n` +
        `If you didn't request this, you can safely ignore this message.`,
    });

    return NextResponse.json({
      success: true,
      message: "If your number is approved, a 1-time login link has been sent to your WhatsApp.",
    });
  } catch (err) {
    console.error("POST /api/auth/magic error:", err);
    return NextResponse.json({ error: "Failed to send login link." }, { status: 500 });
  }
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const token = (url.searchParams.get("token") || "").trim();
  const origin = getAppOrigin(req);

  if (!token) {
    return NextResponse.redirect(`${origin}/login?error=missing_token`);
  }

  const user = await verifyAndConsumeMagicLoginToken(token);
  if (!user) {
    return NextResponse.redirect(`${origin}/login?error=invalid_or_expired_token`);
  }

  const cookieVal = createSessionCookieValue(toPublicUser(user));
  const res = NextResponse.redirect(`${origin}/dashboard`);
  res.cookies.set(SESSION_COOKIE_NAME, cookieVal, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 14,
  });
  return res;
}
