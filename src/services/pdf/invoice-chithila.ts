import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import * as fs from "fs";
import * as path from "path";

export interface ChithilaInvoiceItem {
  description: string;
  rate: number;
  amount: number;
}

export interface ChithilaInvoiceData {
  invoiceNo?: string;
  date?: string; // YYYY-MM-DD
  customerName: string;
  customerPhone?: string;
  refNo?: string; // Transport Ref No (e.g. H.F.Z - 019 or Ref 19 according to system)
  vehicleType: string; // Container 40 ft, Container 20 ft, Full body Truck 16.5 ft, 14.5 ft, 12.5 ft, Dimo Batta, etc.
  vehicleNo: string;
  startingPoint: string;
  destination: string;
  driverName?: string;
  cleaner?: string;
  items?: ChithilaInvoiceItem[];
  totalLkr?: number;
  remarks?: string;
}

export interface ChithilaInvoiceResult {
  pdfBase64: string;
  pdfBuffer: Buffer;
  fileName: string;
  invoiceNo: string;
  refNo: string;
  totalLkr: number;
}

export async function generateChithilaInvoicePdf(data: ChithilaInvoiceData): Promise<ChithilaInvoiceResult> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595.28, 841.89]); // A4 in points
  const fontRegular = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);

  const primaryColor = rgb(0.08, 0.18, 0.36); // #152e5c
  const secondaryColor = rgb(0.85, 0.15, 0.15); // subtle red accent
  const textColor = rgb(0.15, 0.15, 0.15);
  const lightGrey = rgb(0.88, 0.88, 0.9);
  const bgHeader = rgb(0.94, 0.96, 0.99);

  const formattedDate = data.date || new Date().toISOString().split("T")[0];
  const invoiceNumber = data.invoiceNo || `CTS-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
  const refNumber = data.refNo || "H.F.Z - 019";

  // Default items if only total was provided
  const items: ChithilaInvoiceItem[] = (data.items && data.items.length > 0)
    ? data.items
    : [{
        description: `Transport: ${data.startingPoint} to ${data.destination} (${data.vehicleType} - ${data.vehicleNo})`,
        rate: data.totalLkr || 0,
        amount: data.totalLkr || 0,
      }];

  const calculatedTotal = data.totalLkr ?? items.reduce((sum, item) => sum + item.amount, 0);

  // 1. Header: Logo + Contact Info
  const logoPath = path.resolve(process.cwd(), "assets", "chithila_logo.png");
  if (fs.existsSync(logoPath)) {
    try {
      const logoBytes = fs.readFileSync(logoPath);
      const logoImage = await doc.embedPng(logoBytes);
      page.drawImage(logoImage, {
        x: 45,
        y: 745,
        width: 80,
        height: 60,
      });
    } catch {
      // Fallback gracefully
    }
  }

  page.drawText("CHITHILA TRANSPORT SERVICE", {
    x: 135,
    y: 785,
    size: 16,
    font: fontBold,
    color: primaryColor,
  });

  page.drawText("No. 20 A Amuna Rd, Seeduwa.", {
    x: 135,
    y: 770,
    size: 9,
    font: fontRegular,
    color: rgb(0.3, 0.3, 0.3),
  });

  page.drawText("Telephone: 077 5220563 | 077 4139621 | 011 2254016", {
    x: 135,
    y: 757,
    size: 9,
    font: fontRegular,
    color: rgb(0.3, 0.3, 0.3),
  });

  page.drawText("Email: Chithilatransport01@gmail.com | laxmangunsekara05@gmail.com", {
    x: 135,
    y: 744,
    size: 8.5,
    font: fontRegular,
    color: rgb(0.3, 0.3, 0.3),
  });

  page.drawText("Reg: WI-0557", {
    x: 470,
    y: 785,
    size: 9.5,
    font: fontBold,
    color: secondaryColor,
  });

  // Divider Line
  page.drawLine({
    start: { x: 45, y: 730 },
    end: { x: 550, y: 730 },
    thickness: 1.5,
    color: primaryColor,
  });

  // 2. Invoice Title & Meta Box
  page.drawRectangle({
    x: 45,
    y: 680,
    width: 505,
    height: 44,
    color: bgHeader,
    borderColor: primaryColor,
    borderWidth: 0.8,
  });

  page.drawText("COMMERCIAL TRANSPORT INVOICE", {
    x: 55,
    y: 698,
    size: 13,
    font: fontBold,
    color: primaryColor,
  });

  page.drawText(`Invoice No: ${invoiceNumber}`, {
    x: 375,
    y: 710,
    size: 9,
    font: fontBold,
    color: textColor,
  });

  page.drawText(`Transport Ref No: ${refNumber}`, {
    x: 375,
    y: 697,
    size: 9,
    font: fontBold,
    color: secondaryColor,
  });

  page.drawText(`Date: ${formattedDate}`, {
    x: 375,
    y: 685,
    size: 8.5,
    font: fontRegular,
    color: textColor,
  });

  // 3. Two-Column Details (Customer & Route/Vehicle)
  const boxTop = 665;
  // Left Box: Customer Details
  page.drawRectangle({
    x: 45,
    y: boxTop - 100,
    width: 245,
    height: 100,
    borderColor: lightGrey,
    borderWidth: 1,
  });

  page.drawRectangle({
    x: 45,
    y: boxTop - 20,
    width: 245,
    height: 20,
    color: bgHeader,
  });

  page.drawText("BILLED TO / CUSTOMER", {
    x: 55,
    y: boxTop - 14,
    size: 8.5,
    font: fontBold,
    color: primaryColor,
  });

  page.drawText(`Name: ${data.customerName}`, {
    x: 55,
    y: boxTop - 38,
    size: 9.5,
    font: fontBold,
    color: textColor,
  });

  if (data.customerPhone) {
    page.drawText(`Phone: ${data.customerPhone}`, {
      x: 55,
      y: boxTop - 54,
      size: 9,
      font: fontRegular,
      color: textColor,
    });
  }

  page.drawText(`Starting Point: ${data.startingPoint}`, {
    x: 55,
    y: boxTop - 70,
    size: 9,
    font: fontRegular,
    color: textColor,
  });

  page.drawText(`Destination: ${data.destination}`, {
    x: 55,
    y: boxTop - 86,
    size: 9,
    font: fontRegular,
    color: textColor,
  });

  // Right Box: Vehicle & Trip Crew
  page.drawRectangle({
    x: 305,
    y: boxTop - 100,
    width: 245,
    height: 100,
    borderColor: lightGrey,
    borderWidth: 1,
  });

  page.drawRectangle({
    x: 305,
    y: boxTop - 20,
    width: 245,
    height: 20,
    color: bgHeader,
  });

  page.drawText("VEHICLE & FLEET DETAILS", {
    x: 315,
    y: boxTop - 14,
    size: 8.5,
    font: fontBold,
    color: primaryColor,
  });

  page.drawText(`Transport Ref No: ${refNumber}`, {
    x: 315,
    y: boxTop - 34,
    size: 9,
    font: fontBold,
    color: secondaryColor,
  });

  page.drawText(`Vehicle No: ${data.vehicleNo}`, {
    x: 315,
    y: boxTop - 50,
    size: 9.5,
    font: fontBold,
    color: textColor,
  });

  page.drawText(`Vehicle Type: ${data.vehicleType}`, {
    x: 315,
    y: boxTop - 66,
    size: 9,
    font: fontRegular,
    color: textColor,
  });

  page.drawText(`Driver Name: ${data.driverName || "Assigned Driver"}`, {
    x: 315,
    y: boxTop - 82,
    size: 9,
    font: fontRegular,
    color: textColor,
  });

  page.drawText(`Cleaner: ${data.cleaner || "N/A"}`, {
    x: 315,
    y: boxTop - 86,
    size: 9,
    font: fontRegular,
    color: textColor,
  });

  // 4. Itemized Table
  let tableY = boxTop - 125;
  // Table Header
  page.drawRectangle({
    x: 45,
    y: tableY - 18,
    width: 505,
    height: 22,
    color: primaryColor,
  });

  page.drawText("#", { x: 55, y: tableY - 12, size: 9, font: fontBold, color: rgb(1, 1, 1) });
  page.drawText("DESCRIPTION / ROUTE", { x: 80, y: tableY - 12, size: 9, font: fontBold, color: rgb(1, 1, 1) });
  page.drawText("RATE (LKR)", { x: 380, y: tableY - 12, size: 9, font: fontBold, color: rgb(1, 1, 1) });
  page.drawText("AMOUNT (LKR)", { x: 470, y: tableY - 12, size: 9, font: fontBold, color: rgb(1, 1, 1) });

  tableY -= 22;

  // Table Rows
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const isAlt = i % 2 === 1;

    page.drawRectangle({
      x: 45,
      y: tableY - 20,
      width: 505,
      height: 22,
      color: isAlt ? rgb(0.97, 0.97, 0.98) : rgb(1, 1, 1),
      borderColor: lightGrey,
      borderWidth: 0.5,
    });

    page.drawText(`${i + 1}`, { x: 55, y: tableY - 14, size: 9, font: fontRegular, color: textColor });
    page.drawText(item.description.slice(0, 50), { x: 80, y: tableY - 14, size: 8.8, font: fontRegular, color: textColor });
    page.drawText(item.rate.toLocaleString("en-LK", { minimumFractionDigits: 2 }), { x: 380, y: tableY - 14, size: 8.8, font: fontRegular, color: textColor });
    page.drawText(item.amount.toLocaleString("en-LK", { minimumFractionDigits: 2 }), { x: 470, y: tableY - 14, size: 9, font: fontBold, color: textColor });

    tableY -= 22;
  }

  // 5. Total Box
  tableY -= 10;
  page.drawRectangle({
    x: 320,
    y: tableY - 26,
    width: 230,
    height: 30,
    color: bgHeader,
    borderColor: primaryColor,
    borderWidth: 1,
  });

  page.drawText("TOTAL AMOUNT (RS.):", {
    x: 330,
    y: tableY - 16,
    size: 10,
    font: fontBold,
    color: primaryColor,
  });

  page.drawText(`LKR ${calculatedTotal.toLocaleString("en-LK", { minimumFractionDigits: 2 })}`, {
    x: 450,
    y: tableY - 16,
    size: 10.5,
    font: fontBold,
    color: secondaryColor,
  });

  // 6. Remarks (if any)
  if (data.remarks) {
    tableY -= 40;
    page.drawText("Remarks / Instructions:", {
      x: 45,
      y: tableY,
      size: 9,
      font: fontBold,
      color: primaryColor,
    });
    page.drawText(data.remarks, {
      x: 45,
      y: tableY - 14,
      size: 8.5,
      font: fontRegular,
      color: textColor,
    });
  }

  // 7. Signature & Footer
  const footerY = 160;
  const sigPath = path.resolve(process.cwd(), "assets", "chithila_signature.png");
  if (fs.existsSync(sigPath)) {
    try {
      const sigBytes = fs.readFileSync(sigPath);
      const sigImage = await doc.embedPng(sigBytes);
      page.drawImage(sigImage, {
        x: 380,
        y: footerY,
        width: 130,
        height: 50,
      });
    } catch {
      // Graceful fallback
    }
  }

  page.drawLine({
    start: { x: 370, y: footerY - 5 },
    end: { x: 520, y: footerY - 5 },
    thickness: 1,
    color: rgb(0.4, 0.4, 0.4),
  });

  page.drawText("Authorized Signatory", {
    x: 400,
    y: footerY - 18,
    size: 9,
    font: fontBold,
    color: primaryColor,
  });

  // Page Bottom Disclaimer
  page.drawLine({
    start: { x: 45, y: 50 },
    end: { x: 550, y: 50 },
    thickness: 0.5,
    color: lightGrey,
  });

  page.drawText("This is a computer generated commercial transport invoice * Chithila Transport Service * Reg: WI-0557", {
    x: 100,
    y: 38,
    size: 8,
    font: fontRegular,
    color: rgb(0.5, 0.5, 0.5),
  });

  const pdfBytes = await doc.save();
  const pdfBuffer = Buffer.from(pdfBytes);
  const pdfBase64 = pdfBuffer.toString("base64");
  const cleanRef = refNumber.replace(/[^a-zA-Z0-9_-]/g, "_");
  const fileName = `Invoice_${cleanRef}_${invoiceNumber}_${data.customerName.replace(/\s+/g, "_")}.pdf`;

  return {
    pdfBase64,
    pdfBuffer,
    fileName,
    invoiceNo: invoiceNumber,
    refNo: refNumber,
    totalLkr: calculatedTotal,
  };
}
