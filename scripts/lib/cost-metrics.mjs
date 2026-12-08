/**
 * Reconstruct a chain-neutral inference cost from the tokens actually consumed.
 * This deliberately excludes x402 minimums, service fees, quote reservation,
 * and chain settlement mechanics so Router policies can be compared fairly.
 */
export function normalizedTokenCost(usageRows, pricingByModel) {
  const errors = [];
  const calls = usageRows.map((row, index) => {
    const pricing = pricingByModel.get(row.model);
    if (!pricing) errors.push(`call ${index}: no canonical token price for ${row.model}`);
    if (!Number.isFinite(row.inputTokens) || row.inputTokens < 0) {
      errors.push(`call ${index}: invalid inputTokens`);
    }
    if (!Number.isFinite(row.outputTokens) || row.outputTokens < 0) {
      errors.push(`call ${index}: invalid outputTokens`);
    }
    const cacheCreationInputTokens = row.cacheCreationInputTokens ?? 0;
    const cacheReadInputTokens = row.cacheReadInputTokens ?? 0;
    if (!Number.isFinite(cacheCreationInputTokens) || cacheCreationInputTokens < 0) {
      errors.push(`call ${index}: invalid cacheCreationInputTokens`);
    }
    if (!Number.isFinite(cacheReadInputTokens) || cacheReadInputTokens < 0) {
      errors.push(`call ${index}: invalid cacheReadInputTokens`);
    }
    const inputPricePerMillion = pricing?.inputPrice;
    const outputPricePerMillion = pricing?.outputPrice;
    if (!Number.isFinite(inputPricePerMillion) || inputPricePerMillion < 0) {
      errors.push(`call ${index}: invalid input price for ${row.model}`);
    }
    if (!Number.isFinite(outputPricePerMillion) || outputPricePerMillion < 0) {
      errors.push(`call ${index}: invalid output price for ${row.model}`);
    }
    const effectiveInputTokens = row.inputTokens + cacheCreationInputTokens + cacheReadInputTokens;
    const costUsd = errors.some((error) => error.startsWith(`call ${index}:`))
      ? null
      : (effectiveInputTokens * inputPricePerMillion + row.outputTokens * outputPricePerMillion) / 1_000_000;
    return {
      model: row.model,
      inputTokens: row.inputTokens,
      cacheCreationInputTokens,
      cacheReadInputTokens,
      effectiveInputTokens,
      outputTokens: row.outputTokens,
      inputPricePerMillion: inputPricePerMillion ?? null,
      outputPricePerMillion: outputPricePerMillion ?? null,
      normalizedTokenCostUsd: costUsd,
      settledCostUsd: Number.isFinite(row.settledCostUsd) ? row.settledCostUsd : null,
      latencyMs: Number.isFinite(row.latencyMs) ? row.latencyMs : null,
      chain: row.chain ?? null,
      requestedMaxOutputTokens: row.requestedMaxOutputTokens ?? null,
    };
  });
  return {
    method: "actual_effective_input_output_tokens_x_public_price_per_million",
    errors,
    calls,
    totalUsd: errors.length
      ? null
      : calls.reduce((sum, call) => sum + call.normalizedTokenCostUsd, 0),
  };
}

export function benchmarkCostUsd(row) {
  for (const field of ["benchmarkCostUsd", "normalizedTokenCostUsd", "actualCostUsd"]) {
    if (Number.isFinite(row?.[field]) && row[field] >= 0) return row[field];
  }
  return null;
}
