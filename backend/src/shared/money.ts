/**
 * Exact money arithmetic on decimal strings, using integer paise as bigint. Never floating point,
 * which can't represent values like 0.10 exactly.
 */
export function toPaise(amount: string): bigint {
  const [rupees = '0', paise = ''] = amount.split('.');
  return BigInt(rupees) * 100n + BigInt(paise.padEnd(2, '0').slice(0, 2));
}

export function fromPaise(paise: bigint): string {
  const sign = paise < 0n ? '-' : '';
  const abs = paise < 0n ? -paise : paise;
  return `${sign}${abs / 100n}.${(abs % 100n).toString().padStart(2, '0')}`;
}
