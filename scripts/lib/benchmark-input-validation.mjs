export function assertPositiveFinite(value, label, { integer = false, max = Infinity } = {}) {
  if (!Number.isFinite(value) || value <= 0 || value > max || (integer && !Number.isInteger(value))) {
    const kind = integer ? "positive integer" : "positive finite number";
    const upper = Number.isFinite(max) ? ` no greater than ${max}` : "";
    throw new Error(`${label} must be a ${kind}${upper}`);
  }
  return value;
}

export function assertTcpPort(value, label = "port") {
  return assertPositiveFinite(value, label, { integer: true, max: 65535 });
}

export function hasNonNegativeFinitePrices(model) {
  return Number.isFinite(model?.inputPrice)
    && model.inputPrice >= 0
    && Number.isFinite(model?.outputPrice)
    && model.outputPrice >= 0;
}
