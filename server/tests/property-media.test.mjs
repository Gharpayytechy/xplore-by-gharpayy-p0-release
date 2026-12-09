import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanPropertyMedia, uploadAssetKey } from "../dist/property/media.js";

test("expired media cleanup preserves referenced assets and recent staging", async () => {
  const property = "507f1f77bcf86cd799439011";
  const actor = "507f1f77bcf86cd799439012";
  const recent = uploadAssetKey(property, actor);
  const oldTimestamp = String(Date.now() - 3 * 24 * 60 * 60 * 1000);
  const expired = () => uploadAssetKey(property, actor).replace(/-\d{13}-/, `-${oldTimestamp}-`);
  const referenced = expired();
  const abandoned = expired();
  const removed = [];
  const storage = {
    async *list() {
      yield* [recent, referenced, abandoned];
    },
    async remove(key) {
      removed.push(key);
    },
  };
  await cleanPropertyMedia(storage, async (key) => key === referenced);
  assert.deepEqual(removed, [abandoned]);
});
