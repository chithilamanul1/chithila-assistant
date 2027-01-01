/**
 * Sri Lankan Bank & Telco SMS Parser
 * Supports:
 * - HNB (Hatton National Bank) — Chithila
 * - RDB (Regional Development Bank) — Dad
 * - Dialog & Hutch Data Packages (activation + expiry date extraction)
 */

export type ParsedSms =
  | {
      kind: "BANK_TX";
      bank: "HNB" | "RDB";
      txType: "EXPENSE" | "INCOME";
      amount: number;
      balance?: number;
      merchant?: string;
      rawText: string;
    }
  | {
      kind: "DATA_PACKAGE";
      telco: "DIALOG" | "HUTCH";
      packageName: string;
      expiryDate?: string; // ISO YYYY-MM-DD
      rawText: string;
    }
  | {
      kind: "IGNORED";
      rawText: string;
    };

function parseAmount(raw: string): number | undefined {
  const cleaned = raw.replace(/[, ]+/g, "").trim();
  const n = Number(cleaned);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

function extractFirstAmount(text: string): number | undefined {
  const m = text.match(/(?:LKR|RS\.?|SLR)\s*([\d,]+(?:\.\d{1,2})?)/i);
  if (m?.[1]) return parseAmount(m[1]);
  const m2 = text.match(/([\d,]+\.\d{2})/);
  if (m2?.[1]) return parseAmount(m2[1]);
  return undefined;
}

function extractBalance(text: string): number | undefined {
  const m = text.match(
    /(?:avail(?:able)?\s*bal(?:ance)?|bal(?:ance)?|new\s*bal(?:ance)?)\s*[:\-]?\s*(?:LKR|RS\.?|SLR)?\s*([\d,]+(?:\.\d{1,2})?)/i
  );
  if (m?.[1]) return parseAmount(m[1]);
  return undefined;
}

function extractMerchant(text: string): string | undefined {
  const m = text.match(/\b(?:at|to|from)\s+([A-Za-z0-9 &.,\-/]{3,40}?)(?:\.|,|on\s+\d|avail|bal|$)/i);
  const val = m?.[1]?.trim();
  return val && val.length >= 3 ? val : undefined;
}

function extractExpiryDate(text: string): string | undefined {
  // Matches DD/MM/YYYY, DD-MM-YYYY, YYYY-MM-DD
  const ymd = text.match(/(?:exp(?:ir(?:y|es|ing))?|valid(?:\s*till|\s*until)?)\D{0,15}(20\d{2})[-/](\d{1,2})[-/](\d{1,2})/i);
  if (ymd) {
    return `${ymd[1]}-${ymd[2].padStart(2, "0")}-${ymd[3].padStart(2, "0")}`;
  }
  const dmy = text.match(/(?:exp(?:ir(?:y|es|ing))?|valid(?:\s*till|\s*until)?)\D{0,15}(\d{1,2})[-/](\d{1,2})[-/](20\d{2}|\d{2})/i);
  if (dmy) {
    const year = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    return `${year}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
  }
  return undefined;
}

export function parseIncomingSms(sender: string, body: string): ParsedSms {
  const s = (sender || "").toUpperCase();
  const b = (body || "").trim();
  const lower = b.toLowerCase();

  // 1. Bank SMS (HNB / RDB)
  const isHnb = s.includes("HNB") || /\bhnb\b/i.test(b);
  const isRdb = s.includes("RDB") || /\brdb\b|regional development bank/i.test(b);

  if (isHnb || isRdb) {
    const bank: "HNB" | "RDB" = isHnb ? "HNB" : "RDB";
    const isCredit =
      /\b(?:credit(?:ed)?|received|deposit(?:ed)?|inward|salary|cr\b|added to your)\b/i.test(lower);
    const isDebit =
      /\b(?:debit(?:ed)?|purchase|withdrawn|withdrawal|payment|paid|transfer(?:red)?\s+to|dr\b|pos|atm|spent)\b/i.test(lower);

    if (isCredit || isDebit) {
      const amount = extractFirstAmount(b);
      if (amount) {
        const balance = extractBalance(b);
        const merchant = extractMerchant(b);
        // Prefer CREDIT when both appear in "received ... from" phrasing
        const txType: "EXPENSE" | "INCOME" = isCredit && !isDebit ? "INCOME" : isDebit ? "EXPENSE" : "INCOME";
        return {
          kind: "BANK_TX",
          bank,
          txType,
          amount,
          balance,
          merchant,
          rawText: b,
        };
      }
    }
  }

  // 2. Telco Data Package SMS (Dialog / Hutch)
  const isDialog = s.includes("DIALOG") || /\bdialog\b/i.test(b);
  const isHutch = s.includes("HUTCH") || /\bhutch\b/i.test(b);

  if (
    (isDialog || isHutch) &&
    /\b(?:data|package|pack|plan|gb|mb|activated|active|valid|expiry|expires|bundle)\b/i.test(lower)
  ) {
    const telco: "DIALOG" | "HUTCH" = isDialog ? "DIALOG" : "HUTCH";
    const expiryDate = extractExpiryDate(b);
    const pkgMatch = b.match(/(\d+(?:\.\d+)?\s*(?:GB|MB)[^\n.,]{0,30})/i);
    const packageName = pkgMatch?.[1]?.trim() || `${telco} Data Package`;
    return {
      kind: "DATA_PACKAGE",
      telco,
      packageName,
      expiryDate,
      rawText: b,
    };
  }

  return { kind: "IGNORED", rawText: b };
}
