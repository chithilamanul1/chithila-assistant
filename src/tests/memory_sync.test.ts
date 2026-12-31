import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createMemory,
  deleteMemory,
  findLatestMemoryWithMedia,
  searchMemories,
  updateMemory,
} from "../lib/db";

test("Dashboard <-> WhatsApp Memory Sync: owner aliases, filler stripping, and media lookup", async () => {
  const mem = await createMemory({
    owner_id: "user_chithila_admin",
    source_type: "IMAGE",
    content_text: "2027 post",
    summary: "[photo]",
    extracted_metadata: { kind: "photo", topic: "Home", isImage: true },
    is_shared: true,
    is_archived: false,
  });

  try {
    // Querying from WhatsApp phone number with natural phrasing ("the saved 2027 post image")
    const hits = await searchMemories("94711770186", "the saved 2027 post image");
    assert.ok(hits.some((m) => m.id === mem.id), "WhatsApp must find Dashboard memory '2027 post'");

    // Querying with "give me 2027 post"
    const hits2 = await searchMemories("94711770186", "give me 2027 post");
    assert.ok(hits2.some((m) => m.id === mem.id), "WhatsApp must find memory for 'give me 2027 post'");

    // Attach media path via updateMemory (simulating dashboard Edit -> attach photo)
    const updated = await updateMemory(mem.id, {
      media_path: "memories/test-2027-post.jpg",
      extracted_metadata: { kind: "photo", fileName: "2027-post.jpg", isImage: true },
    });
    assert.ok(updated?.media_path, "updateMemory should persist media_path");

    const mediaHit = await findLatestMemoryWithMedia({
      ownerId: "94711770186",
      type: "IMAGE",
      query: "the saved 2027 post image",
    });
    assert.equal(mediaHit?.id, mem.id, "findLatestMemoryWithMedia must match '2027 post' by tokens");

    // Unrelated query must NOT return an unrelated photo
    const miss = await findLatestMemoryWithMedia({
      ownerId: "94711770186",
      type: "IMAGE",
      query: "xyznonexistenttoken999",
    });
    assert.equal(miss, null, "Unrelated media query must return null instead of wrong file");
  } finally {
    await deleteMemory(mem.id);
  }
});
