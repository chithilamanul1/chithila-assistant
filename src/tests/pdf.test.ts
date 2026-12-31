import test from "node:test";
import assert from "node:assert/strict";
import {
  generateAirForcePassPdf,
  generateChithilaInvoicePdf,
  generateSeranexInvoicePdf,
} from "../services/pdf";

test("PDF Generation: Air Force Cargo Village Day Pass", async () => {
  const result = await generateAirForcePassPdf({
    driverName: "B. M. D. K. Bandara",
    idCardNumber: "870920326V",
    vehicleNumber: "WP PP-8993",
    driverPhone: "0776562266",
    date: "2026-12-30",
  });

  assert.ok(result.pdfBuffer.length > 1000, "PDF buffer must be non-empty");
  assert.ok(result.pdfBase64.length > 1000, "PDF base64 must be non-empty");
  assert.match(result.fileName, /AirForce_DayPass_2026-12-30_WP_PP-8993\.pdf/);
});

test("PDF Generation: Chithila Transport Commercial Invoice", async () => {
  const result = await generateChithilaInvoicePdf({
    customerName: "Dilshan Silva",
    customerPhone: "0771234567",
    vehicleType: "Container 40 ft",
    vehicleNo: "WP PP-8993",
    startingPoint: "Katunayake BIA Cargo",
    destination: "Biyagama FTZ",
    driverName: "B. M. D. K. Bandara",
    totalLkr: 48500,
    remarks: "Urgent clearance",
  });

  assert.ok(result.pdfBuffer.length > 1000, "PDF buffer must be non-empty");
  assert.equal(result.totalLkr, 48500);
  assert.ok(result.refNo, "Ref No must be present");
  assert.match(result.fileName, /CTS-/);
});

test("PDF Generation: Seranex Digital Technology Invoice", async () => {
  const result = await generateSeranexInvoicePdf({
    clientName: "Alpha Tech Lanka",
    clientEmail: "billing@alphatech.lk",
    currency: "LKR",
    total: 125000,
    items: [
      {
        description: "WhatsApp AI Dual-Mode Assistant Platform",
        quantity: 1,
        unitPrice: 100000,
        amount: 100000,
      },
      {
        description: "Dokploy Cloud Infrastructure Deployment",
        quantity: 1,
        unitPrice: 25000,
        amount: 25000,
      },
    ],
  });

  assert.ok(result.pdfBuffer.length > 1000, "PDF buffer must be non-empty");
  assert.equal(result.total, 125000);
  assert.equal(result.currency, "LKR");
  assert.match(result.fileName, /Invoice_SRX-/);
});

test("Agent Tool Execution: generate_chithila_invoice via Tool Registry", async () => {
  const { toolRegistry } = await import("../agent/registry");

  const mockContext = {
    user: {
      id: "u-test-admin",
      wa_jid: "94728382638@s.whatsapp.net",
      phone_number: "94728382638",
      role: "admin" as const,
      display_name: "Chithila",
      timezone: "Asia/Colombo",
      active_workspace: "personal",
      monthly_quota_limit: 999999,
      monthly_quota_used: 0,
      quota_reset_at: new Date(),
      created_at: new Date(),
      updated_at: new Date(),
    },
    thread: {
      id: "th-test",
      user_id: "u-test-admin",
      workspace: "personal",
      status: "active" as const,
      needs_human: false,
      metadata: {},
      last_message_at: new Date(),
      created_at: new Date(),
      updated_at: new Date(),
    },
    workspace: "personal",
    now: new Date(),
  };

  const res = await toolRegistry.executeTool(
    "generate_chithila_invoice",
    {
      customer_name: "MAS Active",
      vehicle_type: "Full body Truck 16.5 ft",
      vehicle_no: "WP LY-8899",
      starting_point: "BIA Cargo Village",
      destination: "Biyagama Export Zone",
      total_lkr: 55000,
      driver_name: "Saman Perera",
    },
    mockContext
  );

  assert.equal(res.success, true);
  assert.ok(res.result.invoice_no);
  assert.equal(res.result.total_lkr, 55000);
});
