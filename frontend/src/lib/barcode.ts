/** GS1 check-digit validation, mirrored from backend/app/barcode.py for instant feedback. */
export function gs1CheckDigit(body: string): number {
  let total = 0;
  [...body].reverse().forEach((d, i) => { total += Number(d) * (i % 2 === 0 ? 3 : 1); });
  return (10 - (total % 10)) % 10;
}

export function upceToUpca(code: string): string | null {
  if (code.length !== 8 || !"01".includes(code[0])) return null;
  const ns = code[0], d = code.slice(1, 7), check = code[7], last = d[5];
  let body: string;
  if ("012".includes(last)) body = d.slice(0, 2) + last + "0000" + d.slice(2, 5);
  else if (last === "3") body = d.slice(0, 3) + "00000" + d.slice(3, 5);
  else if (last === "4") body = d.slice(0, 4) + "00000" + d[4];
  else body = d.slice(0, 5) + "0000" + last;
  return ns + body + check;
}

export function validateBarcode(raw: string): { valid: boolean; format: string | null; digits: string; error: string | null } {
  const digits = raw.replace(/\D/g, "");
  const ok = (c: string) => gs1CheckDigit(c.slice(0, -1)) === Number(c.slice(-1));
  if (!digits) return { valid: false, format: null, digits, error: "Enter the numbers under the barcode." };
  if (digits.length === 13) return { valid: ok(digits), format: "EAN-13", digits, error: ok(digits) ? null : "Check digit doesn't match. Retype the code." };
  if (digits.length === 12) return { valid: ok(digits), format: "UPC-A", digits, error: ok(digits) ? null : "Check digit doesn't match. Retype the code." };
  if (digits.length === 8) {
    if (ok(digits)) return { valid: true, format: "EAN-8", digits, error: null };
    const a = upceToUpca(digits);
    if (a && ok(a)) return { valid: true, format: "UPC-E", digits, error: null };
    return { valid: false, format: "EAN-8", digits, error: "Check digit doesn't match. Retype the code." };
  }
  return { valid: false, format: null, digits, error: "Barcodes have 8, 12 or 13 digits." };
}
