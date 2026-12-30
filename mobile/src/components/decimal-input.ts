export function readDecimal(raw: string, minimum: number, maximum = Infinity) {
  const normalized = raw.trim().replace(/[०-९౦-౯]/g, (digit) => {
    const code = digit.charCodeAt(0);
    return String(code - (code >= 0x0c66 ? 0x0c66 : 0x0966));
  }).replace('−', '-').replace(',', '.');
  const value = Number(normalized);

  if (!normalized) return { error: 'required' } as const;
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(normalized) || !Number.isFinite(value)) return { error: 'number' } as const;
  if (value < minimum || value > maximum) return { error: 'range' } as const;
  return { value } as const;
}
