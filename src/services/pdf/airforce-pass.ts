import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import * as fs from "fs";
import * as path from "path";
import nodemailer from "nodemailer";

export interface AirForcePassData {
  driverName: string;
  idCardNumber: string; // NIC
  vehicleNumber: string;
  driverPhone?: string;
  date?: string; // YYYY-MM-DD
  sendEmail?: boolean;
}

export interface AirForcePassResult {
  pdfBase64: string;
  pdfBuffer: Buffer;
  fileName: string;
  emailSent?: boolean;
  emailDetails?: string;
}

export async function generateAirForcePassPdf(data: AirForcePassData): Promise<AirForcePassResult> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595.28, 841.89]); // Standard A4 (points)
  const fontRegular = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);

  const primaryColor = rgb(0.08, 0.18, 0.36); // #152e5c dark navy
  const textColor = rgb(0.15, 0.15, 0.15);
  const lightGrey = rgb(0.85, 0.85, 0.88);

  const formattedDate = data.date || new Date().toISOString().split("T")[0];

  // 1. Header: Logo + Company Contact Info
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
      // Fallback gracefully if image cannot be read
    }
  }

  // Header Text
  page.drawText("CHITHILA TRANSPORT SERVICE", {
    x: 135,
    y: 785,
    size: 16,
    font: fontBold,
    color: primaryColor,
  });

  page.drawText("No. 20 / A, Amuna Rd, Seeduwa.", {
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

  page.drawText("Email: chithilatransport01@gmail.com | laxamangunsekara05@gmail.com", {
    x: 135,
    y: 744,
    size: 8.5,
    font: fontRegular,
    color: rgb(0.3, 0.3, 0.3),
  });

  // Divider Line
  page.drawLine({
    start: { x: 45, y: 730 },
    end: { x: 550, y: 730 },
    thickness: 1.5,
    color: primaryColor,
  });

  // 2. Date
  page.drawText(`Date: ${formattedDate}`, {
    x: 460,
    y: 705,
    size: 10,
    font: fontBold,
    color: textColor,
  });

  // 3. Recipient Info
  let currentY = 680;
  const recipientLines = [
    "Commanding Officer,",
    "Sri Lanka Air Force,",
    "Bandaranayake International Air Port,",
    "Katunayake.",
  ];

  for (const line of recipientLines) {
    page.drawText(line, {
      x: 45,
      y: currentY,
      size: 10.5,
      font: fontRegular,
      color: textColor,
    });
    currentY -= 16;
  }

  // 4. Salutation & Subject
  currentY -= 10;
  page.drawText("Dear sir,", {
    x: 45,
    y: currentY,
    size: 11,
    font: fontRegular,
    color: textColor,
  });

  currentY -= 28;
  // Subject Box
  page.drawRectangle({
    x: 45,
    y: currentY - 6,
    width: 505,
    height: 24,
    color: rgb(0.94, 0.96, 0.99),
    borderColor: primaryColor,
    borderWidth: 0.8,
  });

  page.drawText("REQUEST FOR CARGO VILLAGE VEHICLE AND DRIVER ONE DAY PERMISSION APPROVAL", {
    x: 52,
    y: currentY + 1,
    size: 9.2,
    font: fontBold,
    color: primaryColor,
  });

  // 5. Details Table Box
  currentY -= 40;
  page.drawRectangle({
    x: 45,
    y: currentY - 145,
    width: 505,
    height: 165,
    borderColor: lightGrey,
    borderWidth: 1,
  });

  const details = [
    { label: "Driver Name", value: data.driverName },
    { label: "Driver I.D. (NIC)", value: data.idCardNumber },
    { label: "Vehicle No.", value: data.vehicleNumber },
    { label: "Driver Phone", value: data.driverPhone || "N/A" },
    { label: "Shipment Date", value: formattedDate },
  ];

  let rowY = currentY;
  for (let i = 0; i < details.length; i++) {
    const item = details[i];
    // Row background alternating
    if (i % 2 === 0) {
      page.drawRectangle({
        x: 46,
        y: rowY - 20,
        width: 503,
        height: 28,
        color: rgb(0.98, 0.98, 0.99),
      });
    }

    page.drawText(item.label, {
      x: 65,
      y: rowY - 11,
      size: 10.5,
      font: fontBold,
      color: textColor,
    });

    page.drawText(":", {
      x: 210,
      y: rowY - 11,
      size: 10.5,
      font: fontBold,
      color: textColor,
    });

    page.drawText(item.value, {
      x: 230,
      y: rowY - 11,
      size: 10.5,
      font: fontRegular,
      color: textColor,
    });

    rowY -= 32;
  }

  // 6. Closing & Signature
  currentY = rowY - 20;
  page.drawText("Thank you", {
    x: 45,
    y: currentY,
    size: 11,
    font: fontRegular,
    color: textColor,
  });

  currentY -= 18;
  page.drawText("Best regards,", {
    x: 45,
    y: currentY,
    size: 11,
    font: fontRegular,
    color: textColor,
  });

  // Embedded Signature
  const sigPath = path.resolve(process.cwd(), "assets", "chithila_signature.png");
  if (fs.existsSync(sigPath)) {
    try {
      const sigBytes = fs.readFileSync(sigPath);
      const sigImage = await doc.embedPng(sigBytes);
      page.drawImage(sigImage, {
        x: 45,
        y: currentY - 65,
        width: 140,
        height: 55,
      });
    } catch {
      // Graceful fallback
    }
  }

  currentY -= 80;
  page.drawLine({
    start: { x: 45, y: currentY },
    end: { x: 200, y: currentY },
    thickness: 1,
    color: rgb(0.4, 0.4, 0.4),
  });

  page.drawText("Authorized Signature", {
    x: 45,
    y: currentY - 14,
    size: 9.5,
    font: fontBold,
    color: primaryColor,
  });

  page.drawText("Chithila Transport Service", {
    x: 45,
    y: currentY - 26,
    size: 8.5,
    font: fontRegular,
    color: rgb(0.4, 0.4, 0.4),
  });

  // 7. Footer
  page.drawLine({
    start: { x: 45, y: 50 },
    end: { x: 550, y: 50 },
    thickness: 0.5,
    color: lightGrey,
  });

  page.drawText("Official BIA Cargo Village Day Pass Document  *  Chithila Transport Service", {
    x: 130,
    y: 38,
    size: 8,
    font: fontRegular,
    color: rgb(0.5, 0.5, 0.5),
  });

  const pdfBytes = await doc.save();
  const pdfBuffer = Buffer.from(pdfBytes);
  const pdfBase64 = pdfBuffer.toString("base64");
  const fileName = `AirForce_DayPass_${formattedDate}_${data.vehicleNumber.replace(/\s+/g, "_")}.pdf`;

  // 8. Optional Email Send to BIA Pass Office
  let emailSent = false;
  let emailDetails: string | undefined;

  if (data.sendEmail) {
    const smtpHost = process.env.SMTP_HOST;
    const smtpPort = process.env.SMTP_PORT ? parseInt(process.env.SMTP_PORT, 10) : 587;
    const smtpUser = process.env.SMTP_USER;
    const smtpPass = process.env.SMTP_PASS;
    const fromEmail = process.env.FROM_EMAIL || smtpUser;

    if (smtpHost && smtpUser && smtpPass) {
      try {
        const transporter = nodemailer.createTransport({
          host: smtpHost,
          port: smtpPort,
          secure: smtpPort === 465,
          auth: { user: smtpUser, pass: smtpPass },
        });

        await transporter.sendMail({
          from: fromEmail,
          to: "passofficebia@gmail.com",
          subject: "Day pass Approvel - Chithila Transport",
          text: [
            "Chithila Transport Day Pass Request",
            "",
            `Driver: ${data.driverName}`,
            `ID Card: ${data.idCardNumber}`,
            `Vehicle: ${data.vehicleNumber}`,
            `Phone: ${data.driverPhone || "N/A"}`,
            `Date: ${formattedDate}`,
            "",
            "Attached is the official day pass request on letterhead.",
          ].join("\n"),
          attachments: [
            {
              filename: fileName,
              content: pdfBuffer,
              contentType: "application/pdf",
            },
          ],
        });
        emailSent = true;
        emailDetails = "Emailed to passofficebia@gmail.com successfully";
      } catch (err: any) {
        emailSent = false;
        emailDetails = `Email failed: ${err.message}`;
      }
    } else {
      emailDetails = "SMTP credentials not configured, skipped email dispatch";
    }
  }

  return {
    pdfBase64,
    pdfBuffer,
    fileName,
    emailSent,
    emailDetails,
  };
}
