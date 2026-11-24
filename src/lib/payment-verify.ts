const USED_UTR_KEY = "satwika-book-store-used-utrs";

/** Common UPI / GPay UTR patterns (12-digit, bank refs, etc.). */
const UTR_PATTERNS = [
  /\b(?:UTR|UPI\s*Ref(?:erence)?|Ref(?:erence)?\s*(?:No|ID)?|Transaction\s*ID)[:\s#-]*([A-Z0-9]{10,22})\b/i,
  /\b(\d{12})\b/,
  /\b([A-Z]{3,5}\d{9,16})\b/i,
];

export function normalizeUtr(raw: string) {
  return raw.replace(/[\s-]/g, "").toUpperCase();
}

export function extractUtrFromText(text: string): string | null {
  const cleaned = text.replace(/\s+/g, " ").trim();
  for (const re of UTR_PATTERNS) {
    const m = cleaned.match(re);
    const candidate = m?.[1] ?? m?.[0];
    if (!candidate) continue;
    const utr = normalizeUtr(candidate);
    if (utr.length >= 10 && utr.length <= 22) return utr;
  }
  return null;
}

function readUsedUtrs(): string[] {
  try {
    const raw = localStorage.getItem(USED_UTR_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function isUtrAlreadyUsed(utr: string) {
  const n = normalizeUtr(utr);
  return readUsedUtrs().includes(n);
}

export function markUtrUsed(utr: string) {
  const n = normalizeUtr(utr);
  const next = Array.from(new Set([...readUsedUtrs(), n]));
  localStorage.setItem(USED_UTR_KEY, JSON.stringify(next));
}

export type VerifyResult =
  | { ok: true; utr: string }
  | { ok: false; reason: "no_utr" | "duplicate" | "ocr_failed"; message: string };

/** If UTR already exists → reject. If new → accept and store. */
export function verifyAndClaimUtr(utr: string): VerifyResult {
  const n = normalizeUtr(utr);
  if (n.length < 10) {
    return { ok: false, reason: "no_utr", message: "Could not read a valid UTR from the screenshot." };
  }
  if (isUtrAlreadyUsed(n)) {
    return {
      ok: false,
      reason: "duplicate",
      message: "This UTR was already used for another order. Upload a different payment screenshot.",
    };
  }
  markUtrUsed(n);
  return { ok: true, utr: n };
}

export async function readUtrFromScreenshot(file: File): Promise<VerifyResult> {
  try {
    const { createWorker } = await import("tesseract.js");
    const worker = await createWorker("eng");
    const { data } = await worker.recognize(file);
    await worker.terminate();
    const utr = extractUtrFromText(data.text ?? "");
    if (!utr) {
      return {
        ok: false,
        reason: "no_utr",
        message: "No UTR found in the screenshot. Use a clear GPay success screen, or type the UTR below.",
      };
    }
    return verifyAndClaimUtr(utr);
  } catch {
    return {
      ok: false,
      reason: "ocr_failed",
      message: "Could not read the screenshot. Try again or enter the UTR manually.",
    };
  }
}
