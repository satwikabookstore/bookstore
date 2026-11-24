const USED_UTR_KEY = "satwika-book-store-used-utrs";

export type UtrCheck = { ok: true; utr: string } | { ok: false; reason: string };

function readUsedUtrs(): string[] {
  try {
    const raw = localStorage.getItem(USED_UTR_KEY);
    if (!raw) return [];
    const list = JSON.parse(raw) as unknown;
    return Array.isArray(list) ? list.map(String) : [];
  } catch {
    return [];
  }
}

function writeUsedUtrs(utrs: string[]) {
  localStorage.setItem(USED_UTR_KEY, JSON.stringify(utrs));
}

export function normalizeUtr(raw: string) {
  return raw.replace(/[\s-]/g, "").toUpperCase();
}

/** Pull likely UPI / UTR reference numbers from OCR text. */
export function extractUtrFromText(text: string): string | null {
  const cleaned = text.replace(/\s+/g, " ").toUpperCase();

  const labeled =
    cleaned.match(
      /(?:UTR|UPI\s*(?:REF(?:ERENCE)?|TXN(?:\s*ID)?|TRANSACTION\s*ID)|REF(?:ERENCE)?\s*(?:NO|NUMBER|#)?|TRANSACTION\s*ID)[:\s#.-]*([A-Z0-9]{10,22})/,
    )?.[1] ?? null;
  if (labeled) return normalizeUtr(labeled);

  // Standalone 12-digit UTR (most common for UPI)
  const twelve = cleaned.match(/\b(\d{12})\b/);
  if (twelve?.[1]) return twelve[1];

  // Alphanumeric refs sometimes used by banks
  const alnum = cleaned.match(/\b([A-Z0-9]{12,18})\b/);
  if (alnum?.[1] && /\d/.test(alnum[1])) return normalizeUtr(alnum[1]);

  return null;
}

export function isUtrAlreadyUsed(utr: string) {
  const n = normalizeUtr(utr);
  return readUsedUtrs().includes(n);
}

/** Accept only if UTR is new. Reject duplicates. */
export function claimUtr(utr: string): UtrCheck {
  const n = normalizeUtr(utr);
  if (n.length < 10 || n.length > 22) {
    return { ok: false, reason: "UTR looks invalid. Check the number from your payment screenshot." };
  }
  if (!/[0-9]/.test(n)) {
    return { ok: false, reason: "UTR must include numbers from your Google Pay receipt." };
  }
  const used = readUsedUtrs();
  if (used.includes(n)) {
    return {
      ok: false,
      reason: "This UTR is already used on another order. Upload a new payment screenshot.",
    };
  }
  writeUsedUtrs([...used, n]);
  return { ok: true, utr: n };
}

export async function readUtrFromScreenshot(file: File): Promise<string | null> {
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("eng");
  try {
    const {
      data: { text },
    } = await worker.recognize(file);
    return extractUtrFromText(text);
  } finally {
    await worker.terminate();
  }
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}
