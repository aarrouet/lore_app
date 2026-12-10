/** Integer division rounding toward minus infinity (works for negative years). */
export function floorDiv(a: number, b: number): number {
  return Math.floor(a / b);
}

/** Modulo that is never negative for a positive divisor. */
export function mod(a: number, b: number): number {
  return ((a % b) + b) % b;
}

export function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y) [x, y] = [y, x % y];
  return x;
}
