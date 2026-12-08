/** Extract only explicit final-answer forms; never grade an intermediate number. */
function normalizeUnicodeDigits(value) {
  const ranges = [
    [0x0660, 0x0669], // Arabic-Indic
    [0x06f0, 0x06f9], // Extended Arabic-Indic
    [0x0966, 0x096f], // Devanagari
    [0x09e6, 0x09ef], // Bengali
    [0xff10, 0xff19], // Full-width
  ];
  return [...value].map((char) => {
    const code = char.codePointAt(0);
    const range = ranges.find(([start, end]) => code >= start && code <= end);
    return range ? String(code - range[0]) : char;
  }).join("");
}

export function validateAnswer(task, content) {
  if (task.validator.kind === "multiple_choice_exact") {
    const upper = content.toUpperCase();
    const withoutRouterBanner = upper.replace(/^\s*\*?AUTO\s*→[^\n]*\*?\s*/, "").trim();
    const standalone = withoutRouterBanner.match(/^[\s*_`(\[]*([ABCD])[\s*_`)\].]*$/)?.[1];
    const candidates = [
      ...(standalone ? [standalone] : []),
      ...[...upper.matchAll(/ANSWER\s*:\s*([ABCD])\b/g)].map((match) => match[1]),
      ...[...upper.matchAll(/\\BOXED\{\s*([ABCD])\s*\}/g)].map((match) => match[1]),
      // Markdown emphasis is common in Franklin output: "The correct answer
      // is **C**." Strip only formatting around the explicit answer slot;
      // never scan arbitrary standalone letters from the explanation.
      ...[...upper.matchAll(/(?:THE\s+)?(?:FINAL ANSWER(?:\s+CHOICE)?|CORRECT (?:ANSWER|CHOICE|OPTION))\s*(?:IS|:|=)\s*(?:OPTION\s*)?[\s*_`(\[]*([ABCD])\b/g)].map((match) => match[1]),
    ];
    const normalized = candidates.at(-1) ?? "";
    return { success: normalized === task.validator.answerLabel, normalized };
  }
  const plain = normalizeUnicodeDigits(content)
    .replace(/\\,/g, "")
    .replace(/,/g, "")
    .replace(/(?<=\d)[\s\u00a0\u202f](?=\d)/g, "");
  const withoutRouterBanner = plain.replace(/^\s*\*?Auto\s*→[^\n]*\*?\s*/i, "").trim();
  const standalone = withoutRouterBanner.match(/^\s*[$€£¥]?\s*(-?\d+(?:\.\d+)?)\s*[.!]?\s*$/)?.[1];
  const finalLine = withoutRouterBanner.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).at(-1) ?? "";
  const emphasizedFinal = [...finalLine.matchAll(/\*\*[\s$€£¥]*(-?\d+(?:\.\d+)?)(?:\s*[\p{L}\p{Script=Han}$€£¥]+)?\s*\*\*/gu)].at(-1)?.[1];
  const finalLineNumbers = [...finalLine.matchAll(/[$€£¥]?\s*(-?\d+(?:\.\d+)?)/g)].map((match) => match[1]);
  const explicitlyDisclaimsFinalAnswer = /\b(?:no final answer|without (?:a )?final answer|not (?:the )?(?:final )?answer)\b/i.test(finalLine);
  const finalLineAnswer = explicitlyDisclaimsFinalAnswer ? "" : emphasizedFinal ?? finalLineNumbers.at(-1) ?? "";
  const candidates = [
    ...(standalone ? [standalone] : []),
    ...[...plain.matchAll(/ANSWER\s*:\s*(-?\d+(?:\.\d+)?)/gi)].map((match) => match[1]),
    ...[...plain.matchAll(/\\BOXED\{\s*(-?\d+(?:\.\d+)?)\s*\}/gi)].map((match) => match[1]),
    ...[...plain.matchAll(/FINAL ANSWER\s+(?:IS|:)\s*\$?\s*(-?\d+(?:\.\d+)?)/gi)].map((match) => match[1]),
    ...(finalLineAnswer ? [finalLineAnswer] : []),
  ];
  const normalized = candidates.at(-1) ?? "";
  const actual = Number(normalized);
  const expected = Number(task.validator.answer);
  return { success: normalized !== "" && Number.isFinite(actual) && Number.isFinite(expected) && Math.abs(actual - expected) < 1e-9, normalized };
}
