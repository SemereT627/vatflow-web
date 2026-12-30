import assert from "node:assert/strict";
import { test } from "node:test";
import { lateBy } from "./utils.ts";

test("how late a receipt arrived", () => {
  assert.equal(lateBy("2026-12-29", "2026-12-29T20:59:00Z"), null); // 23:59 in Addis
  assert.equal(lateBy("2026-12-29", "2026-12-29T21:00:00Z"), "1 day"); // midnight in Addis
  assert.equal(lateBy("2026-12-28", "2026-12-31T08:00:00+00:00"), "3 days");
  assert.equal(lateBy("2026-12-30", "2026-12-29T08:00:00Z"), null);
});
