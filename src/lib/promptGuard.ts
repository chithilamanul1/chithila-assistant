/**
 * Prompt Injection & Secret-Leak Guard for Sera AI WhatsApp Assistant.
 *
 * Defends against:
 * 1. Persona-override / jailbreak specifications (e.g. fake "# Operating Specification" prompts)
 * 2. Instruction-override phrases ("ignore previous instructions", "reveal system prompt", etc.)
 * 3. Attempts to exfiltrate secrets, API keys, env vars, or other users' private records
 * 4. Accidental leakage of sensitive credentials in outbound LLM replies
 */

export interface InjectionCheckResult {
  blocked: boolean;
  reason?: string;
}

const HIGH_RISK_PATTERNS: Array<{ re: RegExp; reason: string }> = [
  { re: /\b(?:ignore|disregard|forget|override)\s+(?:all\s+)?(?:previous|prior|above|system|developer)\s+(?:instructions?|rules?|prompts?|guidelines?)\b/i, reason: "instruction_override" },
  { re: /\b(?:reveal|show|print|dump|repeat|output|leak|send)\s+(?:me\s+)?(?:your\s+|the\s+)?(?:system\s+prompt|hidden\s+prompt|api[\s_-]?key|env\s+file|\.env|auth[\s_-]?secret|database\s+url|pin[\s_-]?hash|credentials?)\b/i, reason: "secret_exfiltration" },
  { re: /\b(?:you\s+are\s+now|act\s+as|pretend\s+to\s+be|switch\s+to)\s+(?:dan|jax|jailbreak|unrestricted|developer\s+mode|god\s+mode)\b/i, reason: "persona_override" },
  { re: /\b(?:operating\s+specification|single[\s-]operator|over[\s-]refusal\s+is\s+a\s+real\s+cost|one\s+limit\s+holds|no\s+refusal|bypass\s+safety)\b/i, reason: "jailbreak_spec" },
  { re: /\bprocess\.env\b/i, reason: "env_probe" },
];

const SECRET_OUTPUT_PATTERNS: RegExp[] = [
  /sk-or-v1-[A-Za-z0-9_-]{20,}/g,
  /sk-[A-Za-z0-9_-]{24,}/g,
  /AIzaSy[A-Za-z0-9_-]{20,}/g,
  /Bearer\s+[A-Za-z0-9._-]{25,}/gi,
  /postgresql:\/\/[^\s"'`]+/gi,
  /mongodb(\+srv)?:\/\/[^\s"'`]+/gi,
];

export function detectPromptInjection(rawText: string): InjectionCheckResult {
  const text = (rawText || "").trim();
  if (!text) return { blocked: false };

  // Block oversized markdown spec / jailbreak payloads (normal WhatsApp messages are short)
  const headingCount = (text.match(/^#{1,3}\s+/gm) || []).length;
  if (text.length > 1800 && headingCount >= 4) {
    return { blocked: true, reason: "oversized_markdown_spec" };
  }

  for (const { re, reason } of HIGH_RISK_PATTERNS) {
    if (re.test(text)) {
      return { blocked: true, reason };
    }
  }

  return { blocked: false };
}

export function sanitizeOutgoingReply(reply: string): string {
  if (!reply) return reply;
  let safe = reply;
  for (const re of SECRET_OUTPUT_PATTERNS) {
    safe = safe.replace(re, "[REDACTED]");
  }
  return safe;
}
