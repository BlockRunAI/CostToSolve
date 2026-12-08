import test from "node:test";
import assert from "node:assert/strict";
import {
  assertPositiveFinite,
  assertTcpPort,
  hasNonNegativeFinitePrices,
} from "./benchmark-input-validation.mjs";

test("paid caps reject non-finite, zero, and negative values", () => {
  for (const value of [NaN, Infinity, -Infinity, 0, -1]) {
    assert.throws(() => assertPositiveFinite(value, "--max-spend"));
  }
  assert.equal(assertPositiveFinite(0.25, "--max-spend"), 0.25);
});

test("TCP ports stay in the valid range", () => {
  assert.equal(assertTcpPort(18420, "--port"), 18420);
  for (const value of [0, 1.5, 65536, Infinity]) {
    assert.throws(() => assertTcpPort(value, "--port"));
  }
});

test("pricing rows cannot contain negative or non-finite prices", () => {
  assert.equal(hasNonNegativeFinitePrices({ inputPrice: 0, outputPrice: 1 }), true);
  assert.equal(hasNonNegativeFinitePrices({ inputPrice: -1, outputPrice: 1 }), false);
  assert.equal(hasNonNegativeFinitePrices({ inputPrice: 1, outputPrice: Infinity }), false);
});
