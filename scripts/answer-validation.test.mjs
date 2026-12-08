import test from "node:test";
import assert from "node:assert/strict";

import { validateAnswer } from "./lib/answer-validation.mjs";

const gpqa = { validator: { kind: "multiple_choice_exact", answerLabel: "C" } };
const mgsm = { validator: { kind: "last_number_exact", answer: "30" } };

test("accepts equivalent explicit multiple-choice final-answer formats", () => {
  assert.equal(validateAnswer(gpqa, "Reasoning. Answer: C").success, true);
  assert.equal(validateAnswer(gpqa, "The final answer is \\boxed{C}.").success, true);
  assert.equal(validateAnswer(gpqa, "The correct choice is C.").success, true);
  assert.equal(validateAnswer(gpqa, "The correct answer is **C**.\n\nExplanation follows.").success, true);
  assert.equal(validateAnswer(gpqa, "The final answer is (C).").success, true);
  assert.equal(validateAnswer(gpqa, "*Auto → google/example*\n\nC").success, true);
  assert.equal(validateAnswer(gpqa, "**Correct Answer:** **C**").success, true);
  assert.equal(validateAnswer(gpqa, "Final answer choice: **C**").success, true);
});

test("accepts equivalent explicit numeric final-answer formats", () => {
  assert.equal(validateAnswer(mgsm, "Answer: 30").success, true);
  assert.equal(validateAnswer(mgsm, "The final answer is $\\boxed{30}$").success, true);
  assert.equal(validateAnswer(mgsm, "Answer: 30.0").success, true);
  assert.equal(validateAnswer(mgsm, "*Auto → google/example*\n\n30").success, true);
  assert.equal(validateAnswer({ validator: { kind: "last_number_exact", answer: "70000" } }, "Josh a réalisé un bénéfice de **70 000 $**.").success, true);
  assert.equal(validateAnswer({ validator: { kind: "last_number_exact", answer: "3" } }, "答：他看了 **3 集** 每集 30 分钟的节目。").success, true);
  assert.equal(validateAnswer({ validator: { kind: "last_number_exact", answer: "18" } }, "মোট খরচ **$১৮**।").success, true);
});

test("does not grade intermediate values or wrong units as correct", () => {
  assert.equal(validateAnswer(mgsm, "120 - 90 = 30, but no final answer was produced").success, false);
  assert.equal(validateAnswer({ validator: { kind: "last_number_exact", answer: "5" } }, "Answer: 500").success, false);
  assert.equal(validateAnswer(gpqa, "A and B were considered, then the response ended").success, false);
});
