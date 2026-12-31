import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  checkAndConsumeQuota,
  createMagicLoginToken,
  deleteFriend,
  upsertFriendPortalUser,
  verifyAndConsumeMagicLoginToken,
} from "../lib/db";
import { isAllowlistedSender } from "../lib/whatsappAssistant";

describe("Multi-user isolation, magic login & quota enforcement", () => {
  it("allows active friend in isAllowlistedSender and blocks suspended friend", async () => {
    const phone = "94779990001";
    await upsertFriendPortalUser({
      name: "Test Active Friend",
      phone,
      access_status: "ACTIVE",
      bot_access_enabled: true,
    });

    const ok = await isAllowlistedSender(phone);
    assert.equal(ok.authorized, true);
    assert.equal(ok.user?.role, "USER");

    await upsertFriendPortalUser({
      name: "Test Active Friend",
      phone,
      access_status: "SUSPENDED",
      bot_access_enabled: false,
    });

    const blocked = await isAllowlistedSender(phone);
    assert.equal(blocked.authorized, false);
  });

  it("consumes magic login token once and rejects replay", async () => {
    const phone = "94779990002";
    const user = await upsertFriendPortalUser({
      name: "Magic Token Tester",
      phone,
      access_status: "ACTIVE",
      bot_access_enabled: true,
    });

    const tokenRec = await createMagicLoginToken(user.id, phone);
    const first = await verifyAndConsumeMagicLoginToken(tokenRec.token);
    assert.ok(first);
    assert.equal(first.id, user.id);

    const replay = await verifyAndConsumeMagicLoginToken(tokenRec.token);
    assert.equal(replay, null);
  });

  it("enforces daily quota limit for USER accounts", async () => {
    const phone = "94779990003";
    const user = await upsertFriendPortalUser({
      name: "Quota Tester",
      phone,
      access_status: "ACTIVE",
      bot_access_enabled: true,
      daily_quota_limit: 2,
      monthly_quota_limit: 10,
    });

    const r1 = await checkAndConsumeQuota(user.id);
    const r2 = await checkAndConsumeQuota(user.id);
    const r3 = await checkAndConsumeQuota(user.id);

    assert.equal(r1.allowed, true);
    assert.equal(r2.allowed, true);
    assert.equal(r3.allowed, false);
    assert.equal(r3.reason, "DAILY_LIMIT");
    void deleteFriend;
  });
});
