import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import * as fs from "fs";
import * as path from "path";

export interface SeranexInvoiceItem {
  description: string;
  quantity: number;
  unitPrice: number;
  amount: number;
}

export interface SeranexInvoiceData {
  invoiceNo?: string;
  date?: string; // YYYY-MM-DD
  dueDate?: string;
  clientName: string;
  clientCompany?: string;
  clientEmail?: string;
  currency?: "LKR" | "USD";
  items?: SeranexInvoiceItem[];
  subtotal?: number;
  discountOrTax?: number;
  total?: number;
  notes?: string;
}

export interface SeranexInvoiceResult {
  pdfBase64: string;
  pdfBuffer: Buffer;
  fileName: string;
  invoiceNo: string;
  total: number;
  currency: string;
}

export async function generateSeranexInvoicePdf(data: SeranexInvoiceData): Promise<SeranexInvoiceResult> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595.28, 841.89]); // A4 in points
  const fontRegular = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);

  const primaryDark = rgb(0.08, 0.09, 0.14); // #141724
  const accentIndigo = rgb(0.31, 0.27, 0.90); // #4f46e5
  const textColor = rgb(0.2, 0.2, 0.25);
  const mutedText = rgb(0.45, 0.45, 0.52);
  const borderGrey = rgb(0.88, 0.89, 0.92);
  const bgLight = rgb(0.97, 0.98, 1.0);

  const currency = data.currency || "LKR";
  const formattedDate = data.date || new Date().toISOString().split("T")[0];
  const invoiceNumber = data.invoiceNo || `SRX-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;

  const items: SeranexInvoiceItem[] = (data.items && data.items.length > 0)
    ? data.items
    : [{
        description: "AI WhatsApp Assistant Platform Development & Cloud Integration",
        quantity: 1,
        unitPrice: data.total || 75000,
        amount: data.total || 75000,
      }];

  const calculatedSubtotal = data.subtotal ?? items.reduce((sum, item) => sum + item.amount, 0);
  const calculatedTotal = data.total ?? calculatedSubtotal - (data.discountOrTax || 0);

  // 1. Header with Seranex Logo & Branding
  const logoPath = path.resolve(process.cwd(), "assets", "seranex_logo.png");
  if (fs.existsSync(logoPath)) {
    try {
      const logoBytes = fs.readFileSync(logoPath);
      const logoImage = await doc.embedPng(logoBytes);
      page.drawImage(logoImage, {
        x: 45,
        y: 745,
        width: 70,
        height: 60,
      });
    } catch {
      // Graceful fallback
    }
  }

  page.drawText("SERANEX DIGITAL", {
    x: 125,
    y: 785,
    size: 18,
    font: fontBold,
    color: primaryDark,
  });

  page.drawText("AI Engineering & Digital Solutions", {
    x: 125,
    y: 770,
    size: 9.5,
    font: fontBold,
    color: accentIndigo,
  });

  page.drawText("Email: contact@seranex.org | info@seranex.org", {
    x: 125,
    y: 757,
    size: 8.5,
    font: fontRegular,
    color: mutedText,
  });

  page.drawText("Web: https://seranex.org | Phone: +94 72 838 2638", {
    x: 125,
    y: 744,
    size: 8.5,
    font: fontRegular,
    color: mutedText,
  });

  // Top Right INVOICE Tag
  page.drawRectangle({
    x: 430,
    y: 765,
    width: 120,
    height: 32,
    color: accentIndigo,
  });

  page.drawText("INVOICE", {
    x: 460,
    y: 776,
    size: 14,
    font: fontBold,
    color: rgb(1, 1, 1),
  });

  // Divider
  page.drawLine({
    start: { x: 45, y: 730 },
    end: { x: 550, y: 730 },
    thickness: 1.2,
    color: borderGrey,
  });

  // 2. Invoice Meta & Billed To
  const metaY = 705;
  // Left: Client Info
  page.drawText("INVOICE TO:", {
    x: 45,
    y: metaY,
    size: 9,
    font: fontBold,
    color: accentIndigo,
  });

  page.drawText(data.clientName, {
    x: 45,
    y: metaY - 16,
    size: 12,
    font: fontBold,
    color: primaryDark,
  });

  let clientY = metaY - 30;
  if (data.clientCompany) {
    page.drawText(data.clientCompany, {
      x: 45,
      y: clientY,
      size: 9.5,
      font: fontRegular,
      color: textColor,
    });
    clientY -= 14;
  }

  if (data.clientEmail) {
    page.drawText(data.clientEmail, {
      x: 45,
      y: clientY,
      size: 9,
      font: fontRegular,
      color: mutedText,
    });
  }

  // Right: Invoice Meta Box
  page.drawRectangle({
    x: 370,
    y: metaY - 45,
    width: 180,
    height: 60,
    color: bgLight,
    borderColor: borderGrey,
    borderWidth: 0.8,
  });

  page.drawText(`Invoice No:`, { x: 380, y: metaY - 10, size: 9, font: fontRegular, color: mutedText });
  page.drawText(invoiceNumber, { x: 450, y: metaY - 10, size: 9, font: fontBold, color: primaryDark });

  page.drawText(`Date:`, { x: 380, y: metaY - 24, size: 9, font: fontRegular, color: mutedText });
  page.drawText(formattedDate, { x: 450, y: metaY - 24, size: 9, font: fontRegular, color: textColor });

  page.drawText(`Due Date:`, { x: 380, y: metaY - 38, size: 9, font: fontRegular, color: mutedText });
  page.drawText(data.dueDate || formattedDate, { x: 450, y: metaY - 38, size: 9, font: fontRegular, color: textColor });

  // 3. Itemized Table
  let tableY = 620;
  // Header
  page.drawRectangle({
    x: 45,
    y: tableY - 18,
    width: 505,
    height: 24,
    color: primaryDark,
  });

  page.drawText("#", { x: 55, y: tableY - 11, size: 9, font: fontBold, color: rgb(1, 1, 1) });
  page.drawText("ITEM DESCRIPTION", { x: 80, y: tableY - 11, size: 9, font: fontBold, color: rgb(1, 1, 1) });
  page.drawText("QTY", { x: 350, y: tableY - 11, size: 9, font: fontBold, color: rgb(1, 1, 1) });
  page.drawText(`UNIT PRICE (${currency})`, { x: 395, y: tableY - 11, size: 8.5, font: fontBold, color: rgb(1, 1, 1) });
  page.drawText(`TOTAL (${currency})`, { x: 485, y: tableY - 11, size: 8.5, font: fontBold, color: rgb(1, 1, 1) });

  tableY -= 24;

  // Rows
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const isAlt = i % 2 === 1;

    page.drawRectangle({
      x: 45,
      y: tableY - 22,
      width: 505,
      height: 24,
      color: isAlt ? rgb(0.98, 0.98, 1.0) : rgb(1, 1, 1),
      borderColor: borderGrey,
      borderWidth: 0.5,
    });

    page.drawText(`${i + 1}`, { x: 55, y: tableY - 14, size: 9, font: fontRegular, color: textColor });
    page.drawText(item.description.slice(0, 50), { x: 80, y: tableY - 14, size: 8.8, font: fontRegular, color: textColor });
    page.drawText(`${item.quantity}`, { x: 355, y: tableY - 14, size: 9, font: fontRegular, color: textColor });
    page.drawText(item.unitPrice.toLocaleString("en-LK", { minimumFractionDigits: 2 }), { x: 400, y: tableY - 14, size: 8.8, font: fontRegular, color: textColor });
    page.drawText(item.amount.toLocaleString("en-LK", { minimumFractionDigits: 2 }), { x: 485, y: tableY - 14, size: 9, font: fontBold, color: primaryDark });

    tableY -= 24;
  }

  // 4. Totals Summary
  tableY -= 15;
  page.drawRectangle({
    x: 340,
    y: tableY - 35,
    width: 210,
    height: 40,
    color: bgLight,
    borderColor: accentIndigo,
    borderWidth: 1,
  });

  page.drawText(`TOTAL DUE (${currency}):`, {
    x: 350,
    y: tableY - 21,
    size: 10,
    font: fontBold,
    color: primaryDark,
  });

  page.drawText(`${currency} ${calculatedTotal.toLocaleString("en-LK", { minimumFractionDigits: 2 })}`, {
    x: 460,
    y: tableY - 21,
    size: 11,
    font: fontBold,
    color: accentIndigo,
  });

  // 5. Payment Details Box (Left Side)
  const bankY = tableY;
  page.drawRectangle({
    x: 45,
    y: bankY - 75,
    width: 270,
    height: 80,
    color: bgLight,
    borderColor: borderGrey,
    borderWidth: 0.8,
  });

  page.drawText("BANK PAYMENT DETAILS:", {
    x: 55,
    y: bankY - 12,
    size: 8.5,
    font: fontBold,
    color: accentIndigo,
  });

  page.drawText("Bank: Commercial Bank of Ceylon PLC", { x: 55, y: bankY - 28, size: 8.5, font: fontRegular, color: textColor });
  page.drawText("Account Name: Seranex Digital", { x: 55, y: bankY - 42, size: 8.5, font: fontBold, color: textColor });
  page.drawText("Account No: 8009283826", { x: 55, y: bankY - 56, size: 8.5, font: fontBold, color: primaryDark });
  page.drawText("Branch: Seeduwa / Katunayake Branch", { x: 55, y: bankY - 70, size: 8.5, font: fontRegular, color: textColor });

  // 6. Notes
  const notesY = bankY - 105;
  page.drawText("Notes & Payment Terms:", {
    x: 45,
    y: notesY,
    size: 9,
    font: fontBold,
    color: primaryDark,
  });

  page.drawText(
    data.notes || "Payment is due within 14 days of issue. Please quote the invoice number when making a bank transfer.",
    {
      x: 45,
      y: notesY - 14,
      size: 8.5,
      font: fontRegular,
      color: mutedText,
    }
  );

  // 7. Footer
  page.drawLine({
    start: { x: 45, y: 50 },
    end: { x: 550, y: 50 },
    thickness: 0.5,
    color: borderGrey,
  });

  page.drawText("Thank you for your business! * Seranex Digital Technologies * https://seranex.org", {
    x: 130,
    y: 38,
    size: 8,
    font: fontRegular,
    color: mutedText,
  });

  const pdfBytes = await doc.save();
  const pdfBuffer = Buffer.from(pdfBytes);
  const pdfBase64 = pdfBuffer.toString("base64");
  const fileName = `Invoice_${invoiceNumber}_${data.clientName.replace(/\s+/g, "_")}.pdf`;

  return {
    pdfBase64,
    pdfBuffer,
    fileName,
    invoiceNo: invoiceNumber,
    total: calculatedTotal,
    currency,
  };
}

export interface SeranexReceiptData {
  receiptNo?: string;
  date?: string; // YYYY-MM-DD
  clientName: string;
  clientCompany?: string;
  clientEmail?: string;
  currency?: "LKR" | "USD";
  serviceDescription?: string;
  paymentMethod?: string;
  total?: number;
  notes?: string;
}

export interface SeranexReceiptResult {
  pdfBase64: string;
  pdfBuffer: Buffer;
  fileName: string;
  receiptNo: string;
  total: number;
  currency: string;
}

export async function generateSeranexReceiptPdf(data: SeranexReceiptData): Promise<SeranexReceiptResult> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595.28, 841.89]); // A4 in points
  const fontRegular = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);

  const primaryDark = rgb(0.08, 0.09, 0.14); // #141724
  const emeraldGreen = rgb(0.05, 0.58, 0.35); // #0d9488
  const textColor = rgb(0.2, 0.2, 0.25);
  const mutedText = rgb(0.45, 0.45, 0.52);
  const borderGrey = rgb(0.88, 0.89, 0.92);
  const bgLight = rgb(0.96, 0.99, 0.97);

  const currency = data.currency || "LKR";
  const formattedDate = data.date || new Date().toISOString().split("T")[0];
  const receiptNumber = data.receiptNo || `SRX-REC-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
  const totalAmount = data.total || 50000;
  const serviceDesc = data.serviceDescription || "Digital Platform Development & Technology Services";

  // 1. Header with Seranex Logo & Branding
  const logoPath = path.resolve(process.cwd(), "assets", "seranex_logo.png");
  if (fs.existsSync(logoPath)) {
    try {
      const logoBytes = fs.readFileSync(logoPath);
      const logoImage = await doc.embedPng(logoBytes);
      page.drawImage(logoImage, {
        x: 45,
        y: 745,
        width: 70,
        height: 60,
      });
    } catch {
      // Graceful fallback
    }
  }

  page.drawText("SERANEX DIGITAL", {
    x: 125,
    y: 785,
    size: 18,
    font: fontBold,
    color: primaryDark,
  });

  page.drawText("Official Payment Receipt & Acknowledgment", {
    x: 125,
    y: 770,
    size: 9.5,
    font: fontBold,
    color: emeraldGreen,
  });

  page.drawText("Email: contact@seranex.org | info@seranex.org", {
    x: 125,
    y: 757,
    size: 8.5,
    font: fontRegular,
    color: mutedText,
  });

  page.drawText("Web: https://seranex.org | Phone: +94 72 838 2638", {
    x: 125,
    y: 744,
    size: 8.5,
    font: fontRegular,
    color: mutedText,
  });

  // Top Right OFFICIAL RECEIPT Tag
  page.drawRectangle({
    x: 390,
    y: 765,
    width: 160,
    height: 32,
    color: emeraldGreen,
  });

  page.drawText("OFFICIAL RECEIPT", {
    x: 405,
    y: 776,
    size: 12.5,
    font: fontBold,
    color: rgb(1, 1, 1),
  });

  // Divider
  page.drawLine({
    start: { x: 45, y: 730 },
    end: { x: 550, y: 730 },
    thickness: 1.2,
    color: borderGrey,
  });

  // 2. Receipt Meta & Client Info
  const metaY = 705;
  // Left: Client Info
  page.drawText("RECEIVED FROM:", {
    x: 45,
    y: metaY,
    size: 9,
    font: fontBold,
    color: emeraldGreen,
  });

  page.drawText(data.clientName, {
    x: 45,
    y: metaY - 16,
    size: 12,
    font: fontBold,
    color: primaryDark,
  });

  let clientY = metaY - 30;
  if (data.clientCompany) {
    page.drawText(data.clientCompany, {
      x: 45,
      y: clientY,
      size: 9.5,
      font: fontRegular,
      color: textColor,
    });
    clientY -= 14;
  }

  if (data.clientEmail) {
    page.drawText(data.clientEmail, {
      x: 45,
      y: clientY,
      size: 9,
      font: fontRegular,
      color: mutedText,
    });
  }

  // Right: Receipt Meta Box
  page.drawRectangle({
    x: 370,
    y: metaY - 45,
    width: 180,
    height: 60,
    color: bgLight,
    borderColor: emeraldGreen,
    borderWidth: 0.8,
  });

  page.drawText(`Receipt No:`, { x: 380, y: metaY - 10, size: 9, font: fontRegular, color: mutedText });
  page.drawText(receiptNumber, { x: 450, y: metaY - 10, size: 9, font: fontBold, color: primaryDark });

  page.drawText(`Date:`, { x: 380, y: metaY - 24, size: 9, font: fontRegular, color: mutedText });
  page.drawText(formattedDate, { x: 450, y: metaY - 24, size: 9, font: fontRegular, color: textColor });

  page.drawText(`Payment Status:`, { x: 380, y: metaY - 38, size: 8.5, font: fontRegular, color: mutedText });
  page.drawText("PAID IN FULL", { x: 450, y: metaY - 38, size: 8.5, font: fontBold, color: emeraldGreen });

  // 3. Payment Paid Banner
  const bannerY = 625;
  page.drawRectangle({
    x: 45,
    y: bannerY,
    width: 505,
    height: 30,
    color: emeraldGreen,
  });

  page.drawText("PAID IN FULL — THANK YOU FOR YOUR PAYMENT", {
    x: 130,
    y: bannerY + 10,
    size: 10,
    font: fontBold,
    color: rgb(1, 1, 1),
  });

  // 4. Itemized Table
  let tableY = 600;
  page.drawRectangle({
    x: 45,
    y: tableY - 18,
    width: 505,
    height: 24,
    color: primaryDark,
  });

  page.drawText("#", { x: 55, y: tableY - 11, size: 9, font: fontBold, color: rgb(1, 1, 1) });
  page.drawText("PAYMENT FOR / SERVICE DESCRIPTION", { x: 80, y: tableY - 11, size: 9, font: fontBold, color: rgb(1, 1, 1) });
  page.drawText(`AMOUNT RECEIVED (${currency})`, { x: 385, y: tableY - 11, size: 8.5, font: fontBold, color: rgb(1, 1, 1) });

  tableY -= 24;

  // Single Item Row
  page.drawRectangle({
    x: 45,
    y: tableY - 22,
    width: 505,
    height: 28,
    color: rgb(1, 1, 1),
    borderColor: borderGrey,
    borderWidth: 0.5,
  });

  page.drawText("1", { x: 55, y: tableY - 12, size: 9, font: fontRegular, color: textColor });
  page.drawText(serviceDesc.slice(0, 60), { x: 80, y: tableY - 12, size: 9, font: fontRegular, color: textColor });
  page.drawText(totalAmount.toLocaleString("en-LK", { minimumFractionDigits: 2 }), { x: 405, y: tableY - 12, size: 9.5, font: fontBold, color: primaryDark });

  tableY -= 28;

  // 5. Total Received Box
  tableY -= 15;
  page.drawRectangle({
    x: 310,
    y: tableY - 35,
    width: 240,
    height: 40,
    color: bgLight,
    borderColor: emeraldGreen,
    borderWidth: 1.2,
  });

  page.drawText(`TOTAL RECEIVED (${currency}):`, {
    x: 320,
    y: tableY - 21,
    size: 9.5,
    font: fontBold,
    color: primaryDark,
  });

  page.drawText(`${currency} ${totalAmount.toLocaleString("en-LK", { minimumFractionDigits: 2 })}`, {
    x: 455,
    y: tableY - 21,
    size: 11,
    font: fontBold,
    color: emeraldGreen,
  });

  // 6. Payment Method & Authorization (Left Side)
  const bankY = tableY;
  page.drawRectangle({
    x: 45,
    y: bankY - 75,
    width: 250,
    height: 80,
    color: bgLight,
    borderColor: borderGrey,
    borderWidth: 0.8,
  });

  page.drawText("SETTLEMENT DETAILS:", {
    x: 55,
    y: bankY - 12,
    size: 8.5,
    font: fontBold,
    color: emeraldGreen,
  });

  page.drawText(`Payment Method: ${data.paymentMethod || "Bank Transfer / Online"}`, { x: 55, y: bankY - 28, size: 8.5, font: fontRegular, color: textColor });
  page.drawText("Status: Confirmed & Reconciled", { x: 55, y: bankY - 42, size: 8.5, font: fontBold, color: emeraldGreen });
  page.drawText("Authorized Signatory: Seranex Digital", { x: 55, y: bankY - 56, size: 8.5, font: fontRegular, color: textColor });
  page.drawText("Account: Commercial Bank Katunayake", { x: 55, y: bankY - 70, size: 8.5, font: fontRegular, color: mutedText });

  // 7. Signature & Stamp Box
  page.drawRectangle({
    x: 370,
    y: bankY - 75,
    width: 180,
    height: 80,
    color: rgb(1, 1, 1),
    borderColor: borderGrey,
    borderWidth: 0.8,
  });

  page.drawText("Seranex Authorization", { x: 395, y: bankY - 20, size: 8.5, font: fontBold, color: primaryDark });
  page.drawText("Chithila Manul", { x: 415, y: bankY - 42, size: 9, font: fontBold, color: emeraldGreen });
  page.drawText("Founder & Director", { x: 410, y: bankY - 56, size: 8, font: fontRegular, color: mutedText });

  // 8. Footer
  page.drawLine({
    start: { x: 45, y: 50 },
    end: { x: 550, y: 50 },
    thickness: 0.5,
    color: borderGrey,
  });

  page.drawText("Thank you for your payment! * Seranex Digital Technologies * https://seranex.org", {
    x: 130,
    y: 38,
    size: 8,
    font: fontRegular,
    color: mutedText,
  });

  const pdfBytes = await doc.save();
  const pdfBuffer = Buffer.from(pdfBytes);
  const pdfBase64 = pdfBuffer.toString("base64");
  const fileName = `Receipt_${receiptNumber}_${data.clientName.replace(/\s+/g, "_")}.pdf`;

  return {
    pdfBase64,
    pdfBuffer,
    fileName,
    receiptNo: receiptNumber,
    total: totalAmount,
    currency,
  };
}
