import dotenv from "dotenv";
import { z } from "zod";
import { DEFAULT_MONTHLY_QUOTA, DEFAULT_TIMEZONE } from "./constants";

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().default(3000),
  HOST: z.string().default("0.0.0.0"),

  DATABASE_URL: z.string().default("postgresql://postgres:postgres@localhost:5432/seraa_assistant"),
  REDIS_URL: z.string().default("redis://localhost:6379"),

  EVOLUTION_API_URL: z.string().default("http://localhost:8080"),
  EVOLUTION_API_KEY: z.string().default("seraa_evolution_secret_key_2026"),
  EVOLUTION_INSTANCE_NAME: z.string().default("seraa-assistant"),
  EVOLUTION_WEBHOOK_URL: z.string().optional(),

  OPENROUTER_API_KEY: z.string().default("mock-openrouter-key"),
  OPENROUTER_BASE_URL: z.string().default("https://openrouter.ai/api/v1"),
  OPENROUTER_DEFAULT_MODEL: z.string().default("google/gemini-3.8-flash"),
  OPENROUTER_FALLBACK_MODEL: z.string().default("deepseek/deepseek-v4.1-flash-1214"),
  OPENROUTER_VISION_MODEL: z.string().default("google/gemini-3.8-flash"),
  OPENROUTER_EMBEDDING_MODEL: z.string().default("qwen/qwen3-embedding-8b"),

  ADMIN_WA_JIDS: z.string().default(""),
  IGNORE_FROM_ME: z.enum(["true", "false"]).default("true").transform((v) => v === "true"),
  IGNORE_GROUPS: z.enum(["true", "false"]).default("true").transform((v) => v === "true"),
  DEFAULT_TIMEZONE: z.string().default(DEFAULT_TIMEZONE),
  MONTHLY_USER_QUOTA: z.coerce.number().default(DEFAULT_MONTHLY_QUOTA),
  RATE_LIMIT_DELAY_MS: z.coerce.number().default(1200),
});

const parsed = envSchema.parse(process.env);

function parseAdminJids(raw: string): Set<string> {
  const set = new Set<string>();
  if (!raw) return set;
  const items = raw.split(/[,;\s]+/).map((s) => s.trim()).filter(Boolean);
  for (const item of items) {
    const cleaned = item.toLowerCase();
    set.add(cleaned);
    if (!cleaned.includes("@")) {
      set.add(`${cleaned}@s.whatsapp.net`);
    } else if (cleaned.endsWith("@s.whatsapp.net")) {
      set.add(cleaned.replace("@s.whatsapp.net", ""));
    }
  }
  return set;
}

export const config = {
  ...parsed,
  adminJidsSet: parseAdminJids(parsed.ADMIN_WA_JIDS),
  isAdminJid(jidOrPhone: string): boolean {
    if (!jidOrPhone) return false;
    const clean = jidOrPhone.trim().toLowerCase();
    const phoneOnly = clean.replace(/@.*$/, "").replace(/\D/g, "");
    return (
      config.adminJidsSet.has(clean) ||
      config.adminJidsSet.has(`${clean}@s.whatsapp.net`) ||
      config.adminJidsSet.has(phoneOnly) ||
      config.adminJidsSet.has(`${phoneOnly}@s.whatsapp.net`)
    );
  },
};

export type AppConfig = typeof config;
