import test from "node:test";
import assert from "node:assert/strict";
import { generateSeranexProposalPdf } from "../services/pdf";
import { toolRegistry } from "../agent/registry";

test("PDF Generation: Seranex Digital 2-Page Proposal (Welcome Ceylon Tours)", async () => {
  const result = await generateSeranexProposalPdf({
    clientName: "Welcome Ceylon Tours",
    refNumber: "SRX-WCT-P1",
    documentTitle: "WEBSITE PROPOSAL",
    projectGoal:
      "The main goal for Welcome Ceylon Tours is to build a modern, high-converting, and uniquely designed website that showcases tour packages, vehicle fleet, and simplifies direct inquiries via WhatsApp and Gmail.",
    whatWeWillBuild: [
      {
        code: "A",
        title: "Custom & Unique Mobile-Friendly Design",
        description: "A tailormade visual layout crafted uniquely for Welcome Ceylon Tours.",
        bullets: [
          "Unique design concept matched to travel branding",
          "100% responsive for smartphones and tablets",
        ],
      },
      {
        code: "B",
        title: "Instant Booking & Communication",
        description: "Frictionless contact integration for high conversion rates.",
        bullets: [
          "One-click WhatsApp booking button",
          "Direct Gmail inquiry routing",
        ],
      },
      {
        code: "C",
        title: "High-Speed Hosting & SSL Security",
        bullets: [
          "Free SSL padlock security encryption",
          "Fast page loading speed for foreign visitors",
        ],
      },
      {
        code: "D",
        title: "Basic SEO & Google Setup",
        bullets: [
          "Google indexing & sitemap submission",
          "Optimized meta titles and descriptions",
        ],
      },
    ],
    projectSteps: [
      { step: 1, text: "Design the custom website layout and agree on visual elements." },
      { step: 2, text: "Build the website pages and integrate direct Gmail & WhatsApp booking features." },
      { step: 3, text: "Perform Basic SEO setup, site testing, and speed optimization." },
      { step: 4, text: "Launch the website online for clients worldwide to see." },
    ],
    priceBreakdown: [
      {
        service: "Custom Website Design & Development",
        description: "Unique UI design, responsive layout, SSL security, and Gmail/WhatsApp booking setup.",
        amount_lkr: 27000,
      },
      {
        service: "Special Discount Applied",
        description: "Promotional reduction for foreign tourist website launch.",
        amount_lkr: -27000,
      },
      {
        service: "1 Year Premium Hosting",
        description: "High-speed cloud server for 1 year.",
        amount_lkr: 10000,
      },
      {
        service: ".lk Domain Registration",
        description: "Official domain name for 1 year.",
        amount_lkr: 5000,
      },
      {
        service: "Basic SEO Package",
        description: "Google indexing setup, page titles, and meta descriptions optimization.",
        amount_lkr: 2500,
      },
    ],
    totalLkr: 17500,
    annualRenewalNote:
      "Starting from the 2nd year, the annual fee for maintaining the website, domain name, hosting, and SSL security will be LKR 17,500.00 per year.",
  });

  assert.ok(result.pdfBuffer.length > 5000, "PDF buffer must be non-empty");
  assert.ok(result.pdfBase64.length > 5000, "PDF base64 must be non-empty");
  assert.equal(result.totalLkr, 17500);
  assert.equal(result.refNumber, "SRX-WCT-P1");
  assert.match(result.fileName, /Proposal_SRX-WCT-P1_Welcome_Ceylon_Tours\.pdf/);
});

test("Agent Tool Execution: generate_seranex_proposal with Quick-Fill prices string", async () => {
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
    "generate_seranex_proposal",
    {
      client_name: "Welcome Ceylon Tours",
      project_brief: "Modern website for foreign tourists to view tour packages, vehicle fleet, and book via WhatsApp/Gmail",
      prices: "Dev: 27,000 | Discount: -27,000 | Hosting: 10,000 | Domain (.lk): 5,000 | SEO: 2,500",
      renewal_price: "17,500/yr",
      document_type: "WEBSITE PROPOSAL",
    },
    mockContext
  );

  assert.equal(res.success, true);
  assert.equal((res.result as any).client_name, "Welcome Ceylon Tours");
  assert.equal((res.result as any).total_lkr, 17500);
  assert.match((res.result as any).ref_number, /SRX-WCT-P1/);
});
