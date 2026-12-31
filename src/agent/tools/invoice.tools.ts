import { z } from "zod";
import { AgentTool } from "./plugin.interface";
import {
  generateAirForcePassPdf,
  generateChithilaInvoicePdf,
  generateSeranexInvoicePdf,
} from "../../services/pdf";
import { evolutionService } from "../../services/evolution";
import {
  syncChithilaInvoiceToPortal,
  syncAirForcePassToPortal,
} from "../../services/portal-sync";
import { getNextTransportRefSuggestion, formatTransportRef } from "../../lib/db";

export const generateChithilaInvoiceTool: AgentTool = {
  name: "generate_chithila_invoice",
  description:
    "Generates an official Chithila Transport Service commercial PDF invoice on official letterhead (Reg: WI-0557) and dispatches the PDF directly to WhatsApp.",
  adminOnly: false,
  schema: z.object({
    customer_name: z.string().describe("Customer or company being billed (e.g., Dilshan Silva, MAS Holdings)"),
    vehicle_type: z.string().describe("Type of vehicle (e.g., 'Container 40 ft', 'Container 20 ft', 'Full body Truck 16.5 ft', 'Full body Truck 14.5 ft', 'Dimo Batta')"),
    vehicle_no: z.string().describe("Vehicle registration number (e.g., WP PP-8993, LY-4560)"),
    starting_point: z.string().describe("Starting pickup location (e.g., Katunayake BIA Cargo, Colombo Port)"),
    destination: z.string().describe("Dropoff destination (e.g., Biyagama FTZ, Seeduwa, Kandy)"),
    total_lkr: z.number().positive().describe("Total invoice amount in Sri Lankan Rupees (LKR)"),
    customer_phone: z.string().optional().describe("Customer contact phone number"),
    driver_name: z.string().optional().describe("Driver assigned to trip"),
    cleaner: z.string().optional().describe("Cleaner or assistant name"),
    remarks: z.string().optional().describe("Special remarks or trip notes"),
    ref_no: z.string().optional().describe("Transport Ref No according to the system (e.g., 'H.F.Z - 019' or '19'). If omitted, next system sequence is used."),
    date: z.string().optional().describe("Invoice date in YYYY-MM-DD (defaults to today)"),
  }),
  execute: async (args, context) => {
    try {
      let finalRefNo = args.ref_no?.trim();
      if (!finalRefNo) {
        const suggestion = await getNextTransportRefSuggestion().catch(() => ({ seq: 19, refNo: "H.F.Z - 019" }));
        finalRefNo = suggestion.refNo;
      } else {
        const m = finalRefNo.match(/\b(\d{1,4})\b/);
        if (m) {
          finalRefNo = formatTransportRef(parseInt(m[1], 10));
        }
      }

      const result = await generateChithilaInvoicePdf({
        customerName: args.customer_name,
        customerPhone: args.customer_phone,
        refNo: finalRefNo,
        vehicleType: args.vehicle_type,
        vehicleNo: args.vehicle_no,
        startingPoint: args.starting_point,
        destination: args.destination,
        totalLkr: args.total_lkr,
        driverName: args.driver_name,
        cleaner: args.cleaner,
        remarks: args.remarks,
        date: args.date,
      });

      const recipient = context.user.phone_number || context.user.wa_jid;
      const sendRes = await evolutionService.sendMedia({
        number: recipient,
        media: result.pdfBase64,
        mediatype: "document",
        mimetype: "application/pdf",
        fileName: result.fileName,
        caption: `📄 Invoice ${result.invoiceNo} | Ref: ${result.refNo} for ${args.customer_name} (LKR ${result.totalLkr.toLocaleString('en-LK')}) - Chithila Transport Service`,
      });

      // Sync to Chithila PO Portal Dashboard & Trip Hires
      const portalSync = await syncChithilaInvoiceToPortal({
        invoiceNo: result.invoiceNo,
        refNo: result.refNo,
        customerName: args.customer_name,
        customerPhone: args.customer_phone,
        vehicleType: args.vehicle_type,
        vehicleNo: args.vehicle_no,
        startingPoint: args.starting_point,
        destination: args.destination,
        totalLkr: result.totalLkr,
        driverName: args.driver_name,
        cleaner: args.cleaner,
        remarks: args.remarks,
        date: args.date,
        fileName: result.fileName,
      });

      return {
        success: true,
        result: {
          invoice_no: result.invoiceNo,
          customer: args.customer_name,
          total_lkr: result.totalLkr,
          file_name: result.fileName,
          whatsapp_delivery: sendRes.ok ? "sent" : `failed: ${sendRes.error}`,
          po_portal_dashboard: portalSync.synced ? `synced (PO ${portalSync.poNumber})` : "saved locally",
          message: `Commercial invoice ${result.invoiceNo} for ${args.customer_name} has been generated, sent to your WhatsApp as a PDF, and recorded on the Chithila PO Portal dashboard.`,
        },
      };
    } catch (err: any) {
      return {
        success: false,
        error: `Failed to generate Chithila invoice: ${err.message}`,
      };
    }
  },
};

export const generateSeranexInvoiceTool: AgentTool = {
  name: "generate_seranex_invoice",
  description:
    "Generates a sleek, modern digital agency PDF invoice for Seranex Digital / Technologies and sends the PDF directly to WhatsApp.",
  adminOnly: false,
  schema: z.object({
    client_name: z.string().describe("Client or organization being invoiced (e.g., Dilshan, Acme Corp)"),
    total: z.number().positive().describe("Total invoice amount (e.g., 75000)"),
    client_company: z.string().optional().describe("Client company name"),
    client_email: z.string().optional().describe("Client email address"),
    currency: z.enum(["LKR", "USD"]).optional().default("LKR").describe("Currency code (default LKR)"),
    items: z
      .array(
        z.object({
          description: z.string(),
          quantity: z.number(),
          unit_price: z.number(),
          amount: z.number(),
        })
      )
      .optional()
      .describe("Line items breakdown"),
    due_date: z.string().optional().describe("Due date in YYYY-MM-DD"),
    notes: z.string().optional().describe("Additional notes or payment terms"),
  }),
  execute: async (args, context) => {
    try {
      const result = await generateSeranexInvoicePdf({
        clientName: args.client_name,
        clientCompany: args.client_company,
        clientEmail: args.client_email,
        total: args.total,
        currency: args.currency,
        items: args.items?.map(
          (it: { description: string; quantity: number; unit_price: number; amount: number }) => ({
            description: it.description,
            quantity: it.quantity,
            unitPrice: it.unit_price,
            amount: it.amount,
          })
        ),
        dueDate: args.due_date,
        notes: args.notes,
      });

      const recipient = context.user.phone_number || context.user.wa_jid;
      const sendRes = await evolutionService.sendMedia({
        number: recipient,
        media: result.pdfBase64,
        mediatype: "document",
        mimetype: "application/pdf",
        fileName: result.fileName,
        caption: `📄 Invoice ${result.invoiceNo} for ${args.client_name} (${result.currency} ${result.total.toLocaleString('en-LK')}) - Seranex Digital`,
      });

      return {
        success: true,
        result: {
          invoice_no: result.invoiceNo,
          client: args.client_name,
          total: result.total,
          currency: result.currency,
          file_name: result.fileName,
          whatsapp_delivery: sendRes.ok ? "sent" : `failed: ${sendRes.error}`,
          message: `Seranex Digital invoice ${result.invoiceNo} for ${args.client_name} has been generated and sent to your WhatsApp as a PDF.`,
        },
      };
    } catch (err: any) {
      return {
        success: false,
        error: `Failed to generate Seranex invoice: ${err.message}`,
      };
    }
  },
};

export const generateAirForcePassTool: AgentTool = {
  name: "generate_airforce_pass",
  description:
    "Generates an official Chithila Transport Sri Lanka Air Force Cargo Village 1-Day Driver & Vehicle Permission Pass PDF letterhead, delivers it to WhatsApp, and optionally emails it to passofficebia@gmail.com.",
  adminOnly: false,
  schema: z.object({
    driver_name: z.string().describe("Full name of the driver (e.g., B. M. D. K. Bandara)"),
    id_card_number: z.string().describe("Driver's National Identity Card (NIC) number (e.g., 870920326V)"),
    vehicle_number: z.string().describe("Vehicle registration plate (e.g., WP PP-8993 or PP 8993)"),
    driver_phone: z.string().optional().describe("Driver contact telephone number (e.g., 0776562266)"),
    shipment_date: z.string().optional().describe("Shipment or pass date in YYYY-MM-DD (defaults to today)"),
    send_email: z.boolean().optional().describe("Whether to email the pass directly to BIA pass office (passofficebia@gmail.com)"),
  }),
  execute: async (args, context) => {
    try {
      const result = await generateAirForcePassPdf({
        driverName: args.driver_name,
        idCardNumber: args.id_card_number,
        vehicleNumber: args.vehicle_number,
        driverPhone: args.driver_phone,
        date: args.shipment_date,
        sendEmail: args.send_email ?? false,
      });

      const recipient = context.user.phone_number || context.user.wa_jid;
      const sendRes = await evolutionService.sendMedia({
        number: recipient,
        media: result.pdfBase64,
        mediatype: "document",
        mimetype: "application/pdf",
        fileName: result.fileName,
        caption: `🛡️ Air Force Cargo Village Day Pass - Driver: ${args.driver_name} | Vehicle: ${args.vehicle_number} | NIC: ${args.id_card_number}`,
      });

      // Sync pass to Chithila PO Portal Air Force Passes list
      const shortDigits = args.vehicle_number.replace(/[^a-zA-Z0-9]/g, "").slice(-4) || "0000";
      const dateCompact = (args.shipment_date || new Date().toISOString().split("T")[0]).replace(/-/g, "");
      const passRef = `AF-${dateCompact}-${shortDigits}`;

      const passSync = await syncAirForcePassToPortal({
        passRef,
        driverName: args.driver_name,
        driverIdCard: args.id_card_number,
        vehicleNumber: args.vehicle_number,
        driverPhone: args.driver_phone,
        visitDate: args.shipment_date || new Date().toISOString().split("T")[0],
        fileName: result.fileName,
        emailSent: result.emailSent,
      });

      return {
        success: true,
        result: {
          file_name: result.fileName,
          driver_name: args.driver_name,
          id_card: args.id_card_number,
          vehicle_no: args.vehicle_number,
          whatsapp_delivery: sendRes.ok ? "sent" : `failed: ${sendRes.error}`,
          email_status: result.emailDetails || (args.send_email ? "attempted" : "not requested"),
          po_portal_sync: passSync.synced ? `synced (${passSync.passRef})` : "saved locally",
          message: `Sri Lanka Air Force Cargo Village Day Pass for ${args.driver_name} (${args.vehicle_number}) has been generated, sent to your WhatsApp${result.emailSent ? " and emailed to passofficebia@gmail.com" : ""}, and recorded on Chithila PO Portal.`,
        },
      };
    } catch (err: any) {
      return {
        success: false,
        error: `Failed to generate Air Force pass: ${err.message}`,
      };
    }
  },
};
