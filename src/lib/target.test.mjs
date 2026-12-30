import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

registerHooks({
  resolve: (spec, ctx, next) => next(spec.startsWith("@/") ? new URL(`../${spec.slice(2)}.ts`, import.meta.url).href : spec, ctx),
});
const { salesTarget } = await import("./dashboard.ts");

test("sales against purchases", () => {
  assert.equal(salesTarget(100, 0), null);
  assert.deepEqual(salesTarget(0, 500), { reached: false, left: 500, percent: 0 });
  assert.deepEqual(salesTarget(499.99, 500), { reached: false, left: 0.01, percent: 99 });
  assert.equal(salesTarget(0.1 + 0.2, 0.3).reached, true);
  assert.deepEqual(salesTarget(800, 500), { reached: true, left: -300, percent: 100 });
});
