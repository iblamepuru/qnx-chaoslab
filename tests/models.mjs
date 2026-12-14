import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const src = readFileSync(new URL("../web/models.js", import.meta.url));
const { inversion, rateMonotonic, queueModel } = await import(
  "data:text/javascript;base64," + src.toString("base64")
);
assert.equal(inversion(true, 8).response, 5);
assert.equal(inversion(false, 8).response, 13);
assert.equal(inversion(false, 0).response, 5);
assert.equal(rateMonotonic([1, 3, 4]).misses, 0);
assert.equal(rateMonotonic([1, 3, 10]).misses, 0);
assert.ok(rateMonotonic([4, 4, 6]).misses > 0);
assert.equal(queueModel(6, false).onTime, 0);
assert.equal(queueModel(6, true).onTime, 20);
console.log("Eight scheduling and queue checks passed.");
