import { z } from "zod";
import { AgentTool } from "./plugin.interface";
import {
  generateSeranexProposalPdf,
  BuildModule,
  ProjectStep,
  PriceItem,
} from "../../services/pdf";
import { evolutionService } from "../../services/evolution";
import { openRouterService } from "../../services/openrouter";

function parsePriceString(pricesStr: string): PriceItem[] {
  const items: PriceItem[] = [];
  // Split by |, newline, or semicolon
  const parts = pricesStr.split(/[|\n;]+/).map((p) => p.trim()).filter(Boolean);

  for (const part of parts) {
    // Match something like "Dev: 27,000" or "Discount: -27000" or "Hosting: 10000"
    const match = part.match(/^([^:=]+)[:=]\s*([-\d,.\s]+)$/);
    if (match) {
      const service = match[1].trim();
      const rawNum = match[2].replace(/,/g, "").trim();
      const amount = parseFloat(rawNum);
      if (!isNaN(amount)) {
        items.push({
          service,
          amount_lkr: amount,
        });
        continue;
      }
    }

    // Fallback: look for amount at the end
    const fallbackMatch = part.match(/^(.*?)\s*([-\d,]+)\s*(?:lkr|rs\.?)?$/i);
    if (fallbackMatch) {
      const service = fallbackMatch[1].trim();
      const rawNum = fallbackMatch[2].replace(/,/g, "").trim();
      const amount = parseFloat(rawNum);
      if (!isNaN(amount) && service) {
        items.push({
          service,
          amount_lkr: amount,
        });
      }
    }
  }

  return items;
}

export const generateSeranexProposalTool: AgentTool = {
  name: "generate_seranex_proposal",
  description:
    "Generates an official Seranex Digital Agency 2-page proposal PDF (with purple ribbon logo, Chithila Manul signature, structured build modules A-D, project steps 1-4, price breakdown with discount, annual renewal callout, and HNB Seeduwa payment card) and dispatches the PDF directly to WhatsApp.",
  adminOnly: false,
  schema: z.object({
    client_name: z.string().describe("Client or business name (e.g. 'Welcome Ceylon Tours')"),
    project_brief: z.string().describe("Project brief or description (e.g. 'Modern website for foreign tourists to view tour packages, vehicle fleet, and book via WhatsApp/Gmail')"),
    prices: z
      .union([
        z.string().describe("Price string e.g. 'Dev: 27,000 | Discount: -27,000 | Hosting: 10,000 | Domain (.lk): 5,000 | SEO: 2,500'"),
        z.array(
          z.object({
            service: z.string(),
            description: z.string().optional(),
            amount_lkr: z.number(),
          })
        ),
      ])
      .describe("Price items breakdown or quick-fill string"),
    renewal_price: z.string().optional().describe("Renewal price note or amount (e.g. '17,500/yr' or '17500')"),
    document_type: z.string().optional().default("WEBSITE PROPOSAL").describe("Document title (e.g. 'WEBSITE PROPOSAL', 'PROJECT PROPOSAL', 'INVOICE', 'RECEIPT')"),
    ref_number: z.string().optional().describe("Custom reference number (defaults to auto SRX-<initials>-P1)"),
    project_goal: z.string().optional().describe("Synthesized project goal paragraph"),
    what_we_will_build: z
      .array(
        z.object({
          code: z.string().describe("Module code e.g. A, B, C, D"),
          title: z.string().describe("Module title e.g. 'Custom & Unique Mobile-Friendly Design'"),
          description: z.string().optional(),
          bullets: z.array(z.string()).optional(),
        })
      )
      .optional()
      .describe("Structured modules list"),
    project_steps: z
      .array(
        z.object({
          step: z.number().describe("Step number (1, 2, 3, 4)"),
          text: z.string().describe("Description of the phase"),
        })
      )
      .optional()
      .describe("4-step timeline"),
  }),
  execute: async (args, context) => {
    try {
      // 1. Parse Price Items
      let priceItems: PriceItem[] = [];
      if (Array.isArray(args.prices)) {
        priceItems = args.prices;
      } else if (typeof args.prices === "string") {
        priceItems = parsePriceString(args.prices);
      }

      // If parsing produced nothing, provide a sensible default item
      if (priceItems.length === 0) {
        priceItems = [
          { service: "Custom Website Design & Development", amount_lkr: 25000 },
        ];
      }

      // 2. Programmatically verify and calculate total
      const calculatedTotal = priceItems.reduce((sum, it) => sum + it.amount_lkr, 0);

      // 3. Prepare or AI-synthesize what_we_will_build & project_steps if omitted
      let projectGoal = args.project_goal;
      let whatWeWillBuild = args.what_we_will_build;
      let projectSteps = args.project_steps;

      if (!projectGoal || !whatWeWillBuild || whatWeWillBuild.length === 0 || !projectSteps || projectSteps.length === 0) {
        try {
          const synthesisPrompt = `
You are the Lead Technical Architect at Seranex Digital (seranex.org).
Generate the structured content for a formal Seranex proposal:
Client Name: ${args.client_name}
Project Brief: ${args.project_brief}

Return ONLY valid JSON matching this schema:
{
  "project_goal": "A concise, compelling 2-3 sentence goal explaining what will be built for ${args.client_name} to drive conversions and growth.",
  "what_we_will_build": [
    {
      "code": "A",
      "title": "Custom & Unique Mobile-Friendly Design",
      "description": "Tailormade visual layout crafted uniquely for ${args.client_name}.",
      "bullets": ["Unique design concept matched to branding", "100% responsive for smartphones and tablets"]
    },
    {
      "code": "B",
      "title": "Instant Booking & Direct Communication",
      "description": "Frictionless contact integration for high conversion rates.",
      "bullets": ["WhatsApp instant messaging button", "Gmail inquiry form delivering directly to your inbox"]
    },
    {
      "code": "C",
      "title": "High-Speed Hosting & SSL Security",
      "description": "Blazing fast cloud server with continuous uptime.",
      "bullets": ["Free SSL padlock security encryption", "Fast page loading speed for international visitors"]
    },
    {
      "code": "D",
      "title": "Basic SEO & Google Setup",
      "description": "Essential search engine optimization to make your business discoverable.",
      "bullets": ["Google indexing & sitemap submission", "Optimized meta titles and descriptions"]
    }
  ],
  "project_steps": [
    { "step": 1, "text": "Design the custom website layout and agree on visual elements." },
    { "step": 2, "text": "Build the website pages and integrate direct communication channels." },
    { "step": 3, "text": "Perform Basic SEO setup, site testing, and speed optimization." },
    { "step": 4, "text": "Launch the website online for clients worldwide to see." }
  ]
}
`.trim();

          const completion = await openRouterService.createChatCompletion({
            messages: [{ role: "user", content: synthesisPrompt }],
            temperature: 0.2,
            maxTokens: 1200,
          });

          const rawText = completion.message.content || "";
          const jsonMatch = rawText.match(/\{[\s\S]*\}/);
          if (jsonMatch) {
            const parsed = JSON.parse(jsonMatch[0]);
            if (!projectGoal) projectGoal = parsed.project_goal;
            if (!whatWeWillBuild || whatWeWillBuild.length === 0) whatWeWillBuild = parsed.what_we_will_build;
            if (!projectSteps || projectSteps.length === 0) projectSteps = parsed.project_steps;
          }
        } catch (llmErr) {
          console.warn("[SeranexProposalTool] LLM synthesis fallback used:", llmErr);
        }
      }

      // Fallback defaults if still missing
      if (!projectGoal) {
        projectGoal = `The main goal for ${args.client_name} is to build a modern, high-converting, and uniquely designed digital platform tailored to showcase your services, attract international and local clients, and facilitate seamless direct bookings.`;
      }

      if (!whatWeWillBuild || whatWeWillBuild.length === 0) {
        whatWeWillBuild = [
          {
            code: "A",
            title: "Custom & Unique Mobile-Friendly Design",
            description: `A tailormade visual layout crafted uniquely for ${args.client_name}.`,
            bullets: [
              "Tailormade branding and UI layout",
              "100% responsive on all smartphone, tablet, and desktop screens",
            ],
          },
          {
            code: "B",
            title: "Instant Booking & Communication",
            description: "Direct conversion channels to capture inquiries effortlessly.",
            bullets: [
              "One-click WhatsApp direct chat integration",
              "Inquiry forms routed straight to your company email",
            ],
          },
          {
            code: "C",
            title: "High-Speed Hosting & SSL Security",
            description: "Reliable cloud infrastructure with complete data encryption.",
            bullets: [
              "Global CDN and high-speed cloud hosting for 1 year",
              "Complimentary SSL certificate (https://) for trusted browsing",
            ],
          },
          {
            code: "D",
            title: "Basic SEO & Search Engine Indexing",
            description: "Built-in visibility on Google and major search engines.",
            bullets: [
              "Google Search Console verification and sitemap submission",
              "Optimized meta descriptions, page titles, and OpenGraph tags",
            ],
          },
        ];
      }

      if (!projectSteps || projectSteps.length === 0) {
        projectSteps = [
          { step: 1, text: "Design the custom website layout and agree on visual elements." },
          { step: 2, text: "Build the website pages and integrate direct communication channels." },
          { step: 3, text: "Perform Basic SEO setup, site testing, and speed optimization." },
          { step: 4, text: "Launch the website online for clients worldwide to see." },
        ];
      }

      // 4. Annual Renewal Note
      let annualRenewalNote: string | undefined;
      if (args.renewal_price) {
        const cleanPrice = args.renewal_price.replace(/[^0-9.,]/g, "").trim();
        annualRenewalNote = `Starting from the 2nd year, the annual fee for maintaining the website, domain name, hosting, and SSL security will be LKR ${cleanPrice || calculatedTotal.toLocaleString("en-LK")} per year.`;
      }

      // 5. Generate PDF
      const pdfResult = await generateSeranexProposalPdf({
        clientName: args.client_name,
        refNumber: args.ref_number,
        documentTitle: args.document_type || "WEBSITE PROPOSAL",
        projectGoal,
        whatWeWillBuild,
        projectSteps,
        priceBreakdown: priceItems,
        totalLkr: calculatedTotal,
        annualRenewalNote,
      });

      // 6. Send PDF to WhatsApp
      const recipient = context.user.phone_number || context.user.wa_jid;
      const sendRes = await evolutionService.sendMedia({
        number: recipient,
        media: pdfResult.pdfBase64,
        mediatype: "document",
        mimetype: "application/pdf",
        fileName: pdfResult.fileName,
        caption: `📄 *Seranex Proposal (${pdfResult.refNumber})* for *${args.client_name}*\n💰 *Total:* LKR ${pdfResult.totalLkr.toLocaleString("en-LK", { minimumFractionDigits: 2 })}\n\nPrepared on official Seranex Digital letterhead with purple branding & authorized signature.`,
      });

      return {
        success: true,
        result: {
          ref_number: pdfResult.refNumber,
          client_name: args.client_name,
          total_lkr: pdfResult.totalLkr,
          file_name: pdfResult.fileName,
          whatsapp_delivery: sendRes.ok ? "sent" : `failed: ${sendRes.error}`,
          message: `Official 2-page Seranex Proposal (${pdfResult.refNumber}) for ${args.client_name} has been generated and dispatched to your WhatsApp.`,
        },
      };
    } catch (err: any) {
      return {
        success: false,
        error: `Failed to generate Seranex proposal: ${err.message}`,
      };
    }
  },
};
