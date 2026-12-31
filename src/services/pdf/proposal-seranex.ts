import { PDFDocument, StandardFonts, rgb, PDFFont } from "pdf-lib";
import * as fs from "fs";
import * as path from "path";

export interface BuildModule {
  code: string; // e.g., "A", "B", "C", "D"
  title: string;
  description?: string;
  bullets?: string[];
}

export interface ProjectStep {
  step: number;
  text: string;
}

export interface PriceItem {
  service: string;
  description?: string;
  amount_lkr: number;
}

export interface SeranexProposalData {
  refNumber?: string; // e.g., "SRX-WCT-P1"
  clientName: string;
  documentTitle?: string; // e.g., "WEBSITE PROPOSAL", "PROJECT PROPOSAL", "INVOICE", "RECEIPT"
  date?: string; // e.g., "July 28, 2026" or YYYY-MM-DD
  projectGoal: string;
  whatWeWillBuild: BuildModule[];
  projectSteps: ProjectStep[];
  priceBreakdown: PriceItem[];
  totalLkr?: number;
  annualRenewalNote?: string;
}

export interface SeranexProposalResult {
  pdfBase64: string;
  pdfBuffer: Buffer;
  fileName: string;
  refNumber: string;
  totalLkr: number;
}

function wrapText(text: string, maxWidth: number, font: PDFFont, fontSize: number): string[] {
  if (!text) return [];
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let currentLine = "";

  for (const word of words) {
    const candidate = currentLine ? `${currentLine} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
      currentLine = candidate;
    } else {
      if (currentLine) lines.push(currentLine);
      currentLine = word;
    }
  }
  if (currentLine) lines.push(currentLine);
  return lines;
}

export async function generateSeranexProposalPdf(data: SeranexProposalData): Promise<SeranexProposalResult> {
  const doc = await PDFDocument.create();
  const fontRegular = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);

  // Seranex New Purple Theme Colors
  const darkBlack = rgb(0.04, 0.04, 0.05); // #0a0a0d
  const royalPurple = rgb(0.48, 0.22, 0.88); // #7c3aed
  const electricViolet = rgb(0.60, 0.28, 0.98); // #9947fa
  const lightLavender = rgb(0.96, 0.95, 0.99); // #f5f3fc
  const textColor = rgb(0.12, 0.12, 0.14); // #1f1f24
  const mutedText = rgb(0.42, 0.42, 0.48); // #6b6b7b
  const lightBorder = rgb(0.88, 0.88, 0.92);
  const white = rgb(1, 1, 1);

  // Generate Reference Number if missing (e.g. SRX-WCT-P1)
  const clientInitials = data.clientName
    .split(/\s+/)
    .map((w) => w[0]?.toUpperCase() || "")
    .slice(0, 3)
    .join("") || "GEN";

  const refNumber = data.refNumber || `SRX-${clientInitials}-P1`;
  const documentTitle = (data.documentTitle || "WEBSITE PROPOSAL").toUpperCase();

  const formattedDate = data.date || new Date().toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });

  // Calculate sum of amount_lkr
  const calculatedTotal = data.totalLkr ?? data.priceBreakdown.reduce((sum, item) => sum + item.amount_lkr, 0);

  // =========================================================================
  // PAGE 1: HEADER, PROJECT GOAL, WHAT WE WILL BUILD, PROJECT STEPS
  // =========================================================================
  const page1 = doc.addPage([595.28, 841.89]); // A4 in points
  const p1Width = 595.28;

  // 1. Top Black Header Bar
  page1.drawRectangle({
    x: 0,
    y: 760,
    width: p1Width,
    height: 82,
    color: darkBlack,
  });

  // Embed Logo (New Purple Ribbon Logo)
  const logoPath = path.resolve(process.cwd(), "assets", "seranex_purple_logo.png");
  if (fs.existsSync(logoPath)) {
    try {
      const logoBytes = fs.readFileSync(logoPath);
      const logoImage = await doc.embedPng(logoBytes);
      page1.drawImage(logoImage, {
        x: 40,
        y: 775,
        width: 45,
        height: 52,
      });
    } catch {
      // Fallback
    }
  }

  // Header Title & Subtitle
  page1.drawText("SERANEX", {
    x: 95,
    y: 798,
    size: 20,
    font: fontBold,
    color: white,
  });

  page1.drawText(documentTitle, {
    x: 96,
    y: 782,
    size: 8.5,
    font: fontBold,
    color: electricViolet,
  });

  // Right Aligned Reference & Date
  page1.drawText(`Ref: ${refNumber}`, {
    x: 440,
    y: 802,
    size: 8.5,
    font: fontBold,
    color: white,
  });

  page1.drawText(`Date: ${formattedDate}`, {
    x: 440,
    y: 788,
    size: 8.5,
    font: fontRegular,
    color: rgb(0.8, 0.8, 0.85),
  });

  // Purple Accent Stripe under Header
  page1.drawRectangle({
    x: 0,
    y: 755,
    width: p1Width,
    height: 5,
    color: royalPurple,
  });

  // --- SECTION 1: PROJECT GOAL ---
  let cursorY = 720;
  page1.drawText("1. PROJECT ", {
    x: 40,
    y: cursorY,
    size: 13,
    font: fontBold,
    color: textColor,
  });
  page1.drawText("GOAL", {
    x: 40 + fontBold.widthOfTextAtSize("1. PROJECT ", 13),
    y: cursorY,
    size: 13,
    font: fontBold,
    color: royalPurple,
  });

  cursorY -= 8;
  page1.drawLine({
    start: { x: 40, y: cursorY },
    end: { x: 555, y: cursorY },
    thickness: 1,
    color: darkBlack,
  });

  cursorY -= 18;
  const goalLines = wrapText(data.projectGoal, 510, fontRegular, 9.2);
  for (const line of goalLines) {
    page1.drawText(line, {
      x: 40,
      y: cursorY,
      size: 9.2,
      font: fontRegular,
      color: textColor,
    });
    cursorY -= 14;
  }

  // --- SECTION 2: WHAT WE WILL BUILD ---
  cursorY -= 14;
  page1.drawText("2. WHAT WE WILL ", {
    x: 40,
    y: cursorY,
    size: 13,
    font: fontBold,
    color: textColor,
  });
  page1.drawText("BUILD", {
    x: 40 + fontBold.widthOfTextAtSize("2. WHAT WE WILL ", 13),
    y: cursorY,
    size: 13,
    font: fontBold,
    color: royalPurple,
  });

  cursorY -= 8;
  page1.drawLine({
    start: { x: 40, y: cursorY },
    end: { x: 555, y: cursorY },
    thickness: 1,
    color: darkBlack,
  });

  cursorY -= 16;
  for (const mod of data.whatWeWillBuild) {
    // Module Title: e.g. "A. Custom & Unique Mobile-Friendly Design"
    page1.drawText(`${mod.code}. ${mod.title}`, {
      x: 40,
      y: cursorY,
      size: 10,
      font: fontBold,
      color: royalPurple,
    });
    cursorY -= 14;

    // Module Description (if any)
    if (mod.description) {
      const descLines = wrapText(mod.description, 510, fontRegular, 8.8);
      for (const line of descLines) {
        page1.drawText(line, {
          x: 40,
          y: cursorY,
          size: 8.8,
          font: fontRegular,
          color: textColor,
        });
        cursorY -= 12.5;
      }
    }

    // Bullets (if any)
    if (mod.bullets && mod.bullets.length > 0) {
      for (const bullet of mod.bullets) {
        page1.drawCircle({
          x: 46,
          y: cursorY + 3,
          size: 2,
          color: darkBlack,
        });
        const bulletLines = wrapText(bullet, 495, fontRegular, 8.5);
        for (let bIdx = 0; bIdx < bulletLines.length; bIdx++) {
          page1.drawText(bulletLines[bIdx], {
            x: 54,
            y: cursorY,
            size: 8.5,
            font: fontRegular,
            color: textColor,
          });
          cursorY -= 11.5;
        }
      }
    }
    cursorY -= 6;
  }

  // --- SECTION 3: PROJECT STEPS ---
  cursorY -= 8;
  page1.drawText("3. PROJECT ", {
    x: 40,
    y: cursorY,
    size: 13,
    font: fontBold,
    color: textColor,
  });
  page1.drawText("STEPS", {
    x: 40 + fontBold.widthOfTextAtSize("3. PROJECT ", 13),
    y: cursorY,
    size: 13,
    font: fontBold,
    color: royalPurple,
  });

  cursorY -= 8;
  page1.drawLine({
    start: { x: 40, y: cursorY },
    end: { x: 555, y: cursorY },
    thickness: 1,
    color: darkBlack,
  });

  cursorY -= 16;
  page1.drawText("We will complete your project in four easy steps:", {
    x: 40,
    y: cursorY,
    size: 9,
    font: fontRegular,
    color: textColor,
  });
  cursorY -= 14;

  for (const step of data.projectSteps) {
    page1.drawCircle({
      x: 46,
      y: cursorY + 3,
      size: 2,
      color: darkBlack,
    });
    page1.drawText(`Step ${step.step}:`, {
      x: 54,
      y: cursorY,
      size: 8.8,
      font: fontBold,
      color: textColor,
    });
    const prefixWidth = fontBold.widthOfTextAtSize(`Step ${step.step}: `, 8.8);
    const stepLines = wrapText(step.text, 495 - prefixWidth, fontRegular, 8.8);

    if (stepLines.length > 0) {
      page1.drawText(stepLines[0], {
        x: 54 + prefixWidth,
        y: cursorY,
        size: 8.8,
        font: fontRegular,
        color: textColor,
      });
      cursorY -= 12;

      for (let sIdx = 1; sIdx < stepLines.length; sIdx++) {
        page1.drawText(stepLines[sIdx], {
          x: 54 + prefixWidth,
          y: cursorY,
          size: 8.8,
          font: fontRegular,
          color: textColor,
        });
        cursorY -= 12;
      }
    } else {
      cursorY -= 12;
    }
  }

  // Page 1 Footer
  page1.drawLine({
    start: { x: 40, y: 35 },
    end: { x: 555, y: 35 },
    thickness: 0.5,
    color: lightBorder,
  });
  page1.drawText("www.seranex.org", {
    x: 40,
    y: 24,
    size: 8.5,
    font: fontRegular,
    color: mutedText,
  });
  page1.drawText("Page 1", {
    x: 525,
    y: 24,
    size: 8.5,
    font: fontRegular,
    color: mutedText,
  });

  // =========================================================================
  // PAGE 2: 4. PRICE BREAKDOWN, 5. PAYMENT DETAILS, SIGNATURES
  // =========================================================================
  const page2 = doc.addPage([595.28, 841.89]);
  const p2Width = 595.28;

  let p2Y = 790;

  // --- SECTION 4: PRICE BREAKDOWN ---
  page2.drawText("4. PRICE ", {
    x: 40,
    y: p2Y,
    size: 14,
    font: fontBold,
    color: textColor,
  });
  page2.drawText("BREAKDOWN", {
    x: 40 + fontBold.widthOfTextAtSize("4. PRICE ", 14),
    y: p2Y,
    size: 14,
    font: fontBold,
    color: royalPurple,
  });

  p2Y -= 8;
  page2.drawLine({
    start: { x: 40, y: p2Y },
    end: { x: 555, y: p2Y },
    thickness: 1,
    color: darkBlack,
  });

  p2Y -= 22;

  // Table Header Box
  page2.drawRectangle({
    x: 40,
    y: p2Y - 14,
    width: 515,
    height: 24,
    color: darkBlack,
  });

  page2.drawText("Service Description", {
    x: 50,
    y: p2Y - 7,
    size: 9.5,
    font: fontBold,
    color: white,
  });

  page2.drawText("Amount (LKR)", {
    x: 470,
    y: p2Y - 7,
    size: 9.5,
    font: fontBold,
    color: white,
  });

  p2Y -= 20;

  // Price Table Rows
  for (let idx = 0; idx < data.priceBreakdown.length; idx++) {
    const item = data.priceBreakdown[idx];
    const isDiscount = item.amount_lkr < 0;
    const rowHeight = item.description ? 34 : 24;

    page2.drawRectangle({
      x: 40,
      y: p2Y - rowHeight + 10,
      width: 515,
      height: rowHeight,
      color: idx % 2 === 1 ? rgb(0.98, 0.98, 0.99) : white,
      borderColor: lightBorder,
      borderWidth: 0.5,
    });

    // Service Name
    page2.drawText(item.service, {
      x: 50,
      y: p2Y - 2,
      size: 9.2,
      font: fontBold,
      color: isDiscount ? royalPurple : textColor,
    });

    // Amount Formatted
    const formattedAmount = isDiscount
      ? `- ${Math.abs(item.amount_lkr).toLocaleString("en-LK", { minimumFractionDigits: 2 })}`
      : `${item.amount_lkr.toLocaleString("en-LK", { minimumFractionDigits: 2 })}`;

    page2.drawText(formattedAmount, {
      x: 470,
      y: p2Y - 2,
      size: 9.2,
      font: isDiscount ? fontBold : fontRegular,
      color: isDiscount ? royalPurple : textColor,
    });

    // Item Subtext Description (if present)
    if (item.description) {
      page2.drawText(item.description.slice(0, 75), {
        x: 50,
        y: p2Y - 14,
        size: 7.8,
        font: fontRegular,
        color: mutedText,
      });
    }

    p2Y -= rowHeight;
  }

  // Total Row Box
  p2Y -= 4;
  page2.drawRectangle({
    x: 40,
    y: p2Y - 16,
    width: 515,
    height: 28,
    color: rgb(0.97, 0.97, 0.98),
    borderColor: darkBlack,
    borderWidth: 0.8,
  });

  page2.drawText("TOTAL PRICE (1st Year)", {
    x: 50,
    y: p2Y - 7,
    size: 10.5,
    font: fontBold,
    color: textColor,
  });

  page2.drawText(`LKR ${calculatedTotal.toLocaleString("en-LK", { minimumFractionDigits: 2 })}`, {
    x: 420,
    y: p2Y - 7,
    size: 11.5,
    font: fontBold,
    color: textColor,
  });

  // Annual Renewal Callout Box
  p2Y -= 45;
  const renewalText = data.annualRenewalNote ||
    `Starting from the 2nd year, the annual fee for maintaining the website, domain name, hosting, and SSL security will be LKR ${calculatedTotal.toLocaleString("en-LK", { minimumFractionDigits: 2 })} per year.`;

  const renewalLines = wrapText(renewalText, 480, fontRegular, 8.8);
  const boxHeight = 24 + renewalLines.length * 13;

  page2.drawRectangle({
    x: 40,
    y: p2Y - boxHeight + 20,
    width: 515,
    height: boxHeight,
    color: lightLavender,
  });

  // Purple Left Accent Border
  page2.drawRectangle({
    x: 40,
    y: p2Y - boxHeight + 20,
    width: 4,
    height: boxHeight,
    color: royalPurple,
  });

  page2.drawText("Annual Renewal Fee:", {
    x: 52,
    y: p2Y + 4,
    size: 9,
    font: fontBold,
    color: darkBlack,
  });

  let rY = p2Y - 10;
  for (const line of renewalLines) {
    page2.drawText(line, {
      x: 52,
      y: rY,
      size: 8.8,
      font: fontRegular,
      color: textColor,
    });
    rY -= 13;
  }

  p2Y = p2Y - boxHeight - 8;

  // --- SECTION 5: PAYMENT DETAILS ---
  p2Y -= 10;
  page2.drawText("5. PAYMENT ", {
    x: 40,
    y: p2Y,
    size: 14,
    font: fontBold,
    color: textColor,
  });
  page2.drawText("DETAILS", {
    x: 40 + fontBold.widthOfTextAtSize("5. PAYMENT ", 14),
    y: p2Y,
    size: 14,
    font: fontBold,
    color: royalPurple,
  });

  p2Y -= 8;
  page2.drawLine({
    start: { x: 40, y: p2Y },
    end: { x: 555, y: p2Y },
    thickness: 1,
    color: darkBlack,
  });

  p2Y -= 22;

  // Bank Transfer Card Box
  const cardHeight = 85;
  page2.drawRectangle({
    x: 40,
    y: p2Y - cardHeight + 10,
    width: 280,
    height: cardHeight,
    color: rgb(0.99, 0.99, 1.0),
    borderColor: lightBorder,
    borderWidth: 0.8,
  });

  page2.drawText("Bank Transfer Information:", {
    x: 52,
    y: p2Y - 3,
    size: 9.5,
    font: fontBold,
    color: royalPurple,
  });

  page2.drawText("Account Name:", { x: 52, y: p2Y - 20, size: 8.8, font: fontBold, color: textColor });
  page2.drawText("BJS FERNANDO", { x: 135, y: p2Y - 20, size: 8.8, font: fontBold, color: textColor });

  page2.drawText("Account Number:", { x: 52, y: p2Y - 35, size: 8.8, font: fontBold, color: textColor });
  page2.drawText("209020108826", { x: 135, y: p2Y - 35, size: 8.8, font: fontBold, color: textColor });

  page2.drawText("Bank:", { x: 52, y: p2Y - 50, size: 8.8, font: fontRegular, color: textColor });
  page2.drawText("Hatton National Bank (HNB)", { x: 135, y: p2Y - 50, size: 8.8, font: fontRegular, color: textColor });

  page2.drawText("Branch:", { x: 52, y: p2Y - 65, size: 8.8, font: fontRegular, color: textColor });
  page2.drawText("Seeduwa Branch", { x: 135, y: p2Y - 65, size: 8.8, font: fontRegular, color: textColor });

  // Signatures Section - adjusted position and signature size to never overlap the Bank Transfer Card
  const sigY = p2Y - 118;

  // Left: Seranex Authorized Signature
  page2.drawLine({
    start: { x: 40, y: sigY },
    end: { x: 260, y: sigY },
    thickness: 1,
    color: darkBlack,
  });

  // Embed Purple Signature (scaled down cleanly so it sits neatly above the line without touching bank info box)
  const sigPath = path.resolve(process.cwd(), "assets", "chithila_signature_seranex.png");
  if (fs.existsSync(sigPath)) {
    try {
      const sigBytes = fs.readFileSync(sigPath);
      const sigImg = await doc.embedPng(sigBytes);
      page2.drawImage(sigImg, {
        x: 45,
        y: sigY + 2,
        width: 78,
        height: 32,
      });
    } catch {
      // Fallback
    }
  }

  page2.drawText("Seranex Authorized Signature", {
    x: 40,
    y: sigY - 14,
    size: 9.2,
    font: fontBold,
    color: darkBlack,
  });

  page2.drawText("Chithila Manul", {
    x: 40,
    y: sigY - 26,
    size: 8.5,
    font: fontRegular,
    color: textColor,
  });

  page2.drawText("Founder, Seranex", {
    x: 40,
    y: sigY - 37,
    size: 8,
    font: fontRegular,
    color: mutedText,
  });

  // Right: Client Acceptance Block
  page2.drawLine({
    start: { x: 335, y: sigY },
    end: { x: 555, y: sigY },
    thickness: 1,
    color: darkBlack,
  });

  page2.drawText(`Client Acceptance (${data.clientName})`, {
    x: 335,
    y: sigY - 14,
    size: 9.2,
    font: fontBold,
    color: darkBlack,
  });

  page2.drawText(`Date: _____ / _____ / ${new Date().getFullYear()}`, {
    x: 335,
    y: sigY - 28,
    size: 8.5,
    font: fontRegular,
    color: mutedText,
  });

  // Page 2 Bottom Bar & Footer
  page2.drawRectangle({
    x: 0,
    y: 35,
    width: p2Width,
    height: 4,
    color: royalPurple,
  });

  page2.drawLine({
    start: { x: 40, y: 35 },
    end: { x: 555, y: 35 },
    thickness: 0.5,
    color: lightBorder,
  });

  page2.drawText("www.seranex.org", {
    x: 40,
    y: 20,
    size: 8.5,
    font: fontRegular,
    color: mutedText,
  });

  page2.drawText("Page 2", {
    x: 525,
    y: 20,
    size: 8.5,
    font: fontRegular,
    color: mutedText,
  });

  const pdfBytes = await doc.save();
  const pdfBuffer = Buffer.from(pdfBytes);
  const pdfBase64 = pdfBuffer.toString("base64");
  const fileName = `Proposal_${refNumber}_${data.clientName.replace(/\s+/g, "_")}.pdf`;

  return {
    pdfBase64,
    pdfBuffer,
    fileName,
    refNumber,
    totalLkr: calculatedTotal,
  };
}
