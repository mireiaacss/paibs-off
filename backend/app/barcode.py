"""Barcode validation for EAN-13, EAN-8, UPC-A and UPC-E (GS1 check digits)."""
from __future__ import annotations

import re


def gs1_check_digit(body: str) -> int:
    total = sum(int(d) * (3 if i % 2 == 0 else 1) for i, d in enumerate(reversed(body)))
    return (10 - total % 10) % 10


def upce_to_upca(code: str) -> str | None:
    """Expand an 8-digit UPC-E (number system 0/1) into its 12-digit UPC-A form."""
    if len(code) != 8 or code[0] not in "01":
        return None
    ns, d, check = code[0], code[1:7], code[7]
    last = d[5]
    if last in "012":
        body = d[0:2] + last + "0000" + d[2:5]
    elif last == "3":
        body = d[0:3] + "00000" + d[3:5]
    elif last == "4":
        body = d[0:4] + "00000" + d[4]
    else:
        body = d[0:5] + "0000" + last
    return ns + body + check


def validate(raw: str) -> dict:
    """
    Returns {valid, format, normalized (13-digit GTIN used by Open Food Facts when possible), digits, error}.
    """
    digits = re.sub(r"\D", "", str(raw or ""))
    if not digits:
        return {"valid": False, "format": None, "normalized": "", "digits": "", "error": "No digits in barcode."}
    n = len(digits)
    if n == 13:
        ok = gs1_check_digit(digits[:-1]) == int(digits[-1])
        return {"valid": ok, "format": "EAN-13", "normalized": digits, "digits": digits,
                "error": None if ok else "EAN-13 check digit does not match. Rescan or retype the code."}
    if n == 12:
        ok = gs1_check_digit(digits[:-1]) == int(digits[-1])
        return {"valid": ok, "format": "UPC-A", "normalized": "0" + digits, "digits": digits,
                "error": None if ok else "UPC-A check digit does not match."}
    if n == 8:
        upca = upce_to_upca(digits)
        if gs1_check_digit(digits[:-1]) == int(digits[-1]):
            # 8 digits can be valid as both EAN-8 and UPC-E; keep the UPC-E expansion as an alternate
            alt = ["0" + upca] if upca and gs1_check_digit(upca[:-1]) == int(upca[-1]) else []
            return {"valid": True, "format": "EAN-8", "normalized": digits, "digits": digits, "error": None,
                    "alternates": alt}
        if upca and gs1_check_digit(upca[:-1]) == int(upca[-1]):
            return {"valid": True, "format": "UPC-E", "normalized": "0" + upca, "digits": digits, "error": None}
        return {"valid": False, "format": "EAN-8", "normalized": digits, "digits": digits,
                "error": "Check digit does not match (EAN-8 / UPC-E)."}
    if n == 6 or n == 7:
        return {"valid": False, "format": "UPC-E", "normalized": digits, "digits": digits,
                "error": "Enter the full 8-digit UPC-E code including number system and check digit."}
    return {"valid": False, "format": None, "normalized": digits, "digits": digits,
            "error": f"{n} digits is not a supported length (EAN-13, EAN-8, UPC-A, UPC-E)."}
