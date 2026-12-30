import fs from "fs";
import path from "path";
import { query } from "../client";

export async function runMigrations(): Promise<void> {
  const migrationPath = path.join(__dirname, "001_initial_schema.sql");
  if (!fs.existsSync(migrationPath)) {
    console.warn(`[Migration] File not found: ${migrationPath}`);
    return;
  }

  const sql = fs.readFileSync(migrationPath, "utf-8");
  try {
    await query(sql);
    console.log("[Migration] Database schema migrated successfully.");
  } catch (err) {
    console.error("[Migration] Error running database migrations:", err);
    throw err;
  }
}
