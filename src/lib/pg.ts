import { Pool } from "pg";

interface GlobalPgState {
  _chithilaPgPool?: Pool | null;
  _chithilaMigrationPromise?: Promise<void> | null;
  _chithilaPgUnavailable?: boolean;
}

const globalForPg = globalThis as unknown as GlobalPgState;

export function markPgUnavailable(err?: unknown): void {
  globalForPg._chithilaPgUnavailable = true;
  if (globalForPg._chithilaPgPool) {
    try {
      void globalForPg._chithilaPgPool.end().catch(() => {});
    } catch {}
    globalForPg._chithilaPgPool = null;
  }
}

export function getPostgresUrl(): string {
  return (
    process.env.DATABASE_URL?.trim() ||
    "postgresql://postgres:bydomvaelrj6wpls@test-ai-db-jhtsdn:5432/postgres"
  );
}

export function isPostgresConfigured(): boolean {
  if (globalForPg._chithilaPgUnavailable) return false;
  return Boolean(getPostgresUrl());
}

export function getPgPool(): Pool | null {
  if (globalForPg._chithilaPgUnavailable || !isPostgresConfigured()) return null;
  if (globalForPg._chithilaPgPool) return globalForPg._chithilaPgPool;

  try {
    const pool = new Pool({
      connectionString: getPostgresUrl(),
      max: 10,
      connectionTimeoutMillis: 4000,
    });

    pool.on("error", (err) => {
      const msg = (err as Error)?.message || String(err);
      if (msg.includes("ENOTFOUND") || msg.includes("ECONNREFUSED")) {
        markPgUnavailable(err);
      }
      console.warn("[Postgres Background Error]:", msg);
    });

    globalForPg._chithilaPgPool = pool;

    if (!globalForPg._chithilaMigrationPromise) {
      void migratePgConstraints(pool).catch((err) => {
        console.warn("[Postgres Migration Note]:", (err as Error)?.message || err);
      });
    }
  } catch (err) {
    console.warn("[Postgres Init Error]:", (err as Error)?.message || err);
    markPgUnavailable(err);
    return null;
  }

  return globalForPg._chithilaPgPool || null;
}

export async function migratePgConstraints(pgPool: Pool): Promise<void> {
  if (globalForPg._chithilaMigrationPromise) {
    return globalForPg._chithilaMigrationPromise;
  }
  globalForPg._chithilaMigrationPromise = (async () => {
    // Test connectivity first so we don't spam errors when Postgres is not in Docker network
    try {
      await pgPool.query("SELECT 1");
    } catch (testErr) {
      markPgUnavailable(testErr);
      console.log(
        `[Postgres] Database server unreachable (${(testErr as Error)?.message || testErr}). Operating in resilient High-Speed Local JSON File Store mode.`
      );
      return;
    }

    const statements = [
      // Base tables for brand-new / fresh PostgreSQL databases
      `CREATE TABLE IF NOT EXISTS company_settings (
        id TEXT PRIMARY KEY DEFAULT 'default',
        company_name TEXT NOT NULL DEFAULT 'Chithila Transport (Pvt) Ltd',
        signatory_name TEXT DEFAULT '',
        signatory_title TEXT DEFAULT '',
        phone_primary TEXT NOT NULL DEFAULT '0775220563',
        phone_secondary TEXT DEFAULT '',
        company_email TEXT DEFAULT 'chithilatransport@gmail.com',
        titan_email TEXT DEFAULT '',
        website_url TEXT DEFAULT '',
        office_address TEXT DEFAULT '183/1, Biyagama Road, Kelaniya',
        logo_url TEXT DEFAULT '',
        accent_color TEXT DEFAULT '#2563eb',
        include_doc_list_in_email BOOLEAN DEFAULT TRUE,
        ai_enabled BOOLEAN DEFAULT TRUE,
        openrouter_model TEXT DEFAULT '',
        whatsapp_notify_numbers TEXT DEFAULT '0775220563',
        invoice_cheque_payee TEXT DEFAULT 'V.H.L. Gunasekara',
        next_transport_ref_seq INTEGER DEFAULT 19,
        book_001_018_imported BOOLEAN DEFAULT FALSE,
        evolution_api_url TEXT DEFAULT 'https://evo.chithilatransport.lk',
        evolution_api_key TEXT DEFAULT 'chithila_secret_key_2026',
        evolution_instance_name TEXT DEFAULT 'chithila-portal',
        evolution_enabled BOOLEAN DEFAULT TRUE,
        weekly_backup_enabled BOOLEAN DEFAULT TRUE,
        weekly_backup_email TEXT DEFAULT '',
        aks_gps_enabled BOOLEAN DEFAULT FALSE,
        aks_gps_api_url TEXT DEFAULT '',
        aks_gps_api_key TEXT DEFAULT '',
        aks_gps_account TEXT DEFAULT '',
        aks_gps_device_mappings TEXT DEFAULT '[]',
        gps_simulation_enabled BOOLEAN DEFAULT TRUE,
        google_maps_api_key TEXT DEFAULT 'AIzaSyBkdTDIPoj0FFmir_Aw3Vm16ZMbzZ5vwXw',
        discord_webhook_url TEXT DEFAULT '',
        discord_notifications_enabled BOOLEAN DEFAULT TRUE,
        device_failure_alerts_enabled BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,
      `INSERT INTO company_settings (id) VALUES ('default') ON CONFLICT (id) DO NOTHING`,

      `CREATE TABLE IF NOT EXISTS users (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        username TEXT UNIQUE,
        wa_jid TEXT UNIQUE,
        phone_number TEXT,
        phone TEXT,
        role TEXT NOT NULL DEFAULT 'user',
        display_name TEXT,
        full_name TEXT DEFAULT '',
        name TEXT DEFAULT '',
        pin_hash TEXT DEFAULT '',
        pin TEXT DEFAULT '',
        assigned_vehicle TEXT,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        timezone TEXT NOT NULL DEFAULT 'Asia/Colombo',
        active_workspace TEXT NOT NULL DEFAULT 'personal',
        monthly_quota_limit INT NOT NULL DEFAULT 150,
        monthly_quota_used INT NOT NULL DEFAULT 0,
        quota_reset_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '30 days'),
        id_card TEXT DEFAULT NULL,
        nic_number TEXT DEFAULT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS wa_jid TEXT`,
      `CREATE UNIQUE INDEX IF NOT EXISTS idx_users_wa_jid ON users (wa_jid) WHERE wa_jid IS NOT NULL`,
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS phone_number TEXT`,
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS display_name TEXT`,
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS timezone TEXT DEFAULT 'Asia/Colombo'`,
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS active_workspace TEXT DEFAULT 'personal'`,
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS monthly_quota_limit INT DEFAULT 150`,
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS monthly_quota_used INT DEFAULT 0`,
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS quota_reset_at TIMESTAMPTZ DEFAULT (NOW() + INTERVAL '30 days')`,
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS username TEXT`,
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS full_name TEXT DEFAULT ''`,
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS name TEXT DEFAULT ''`,
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS pin_hash TEXT DEFAULT ''`,
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS pin TEXT DEFAULT ''`,
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS phone TEXT`,
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS assigned_vehicle TEXT`,
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT TRUE`,
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS id_card TEXT DEFAULT NULL`,
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS nic_number TEXT DEFAULT NULL`,

      `CREATE TABLE IF NOT EXISTS processed_events (
        message_id TEXT PRIMARY KEY,
        event_type TEXT NOT NULL,
        sender_jid TEXT NOT NULL,
        processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,

      `CREATE TABLE IF NOT EXISTS expenses (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID REFERENCES users(id) ON DELETE CASCADE,
        workspace TEXT NOT NULL DEFAULT 'finance',
        amount_lkr NUMERIC(12, 2) NOT NULL,
        merchant TEXT,
        category TEXT NOT NULL DEFAULT 'General',
        expense_date DATE NOT NULL DEFAULT CURRENT_DATE,
        raw_text TEXT,
        receipt_url TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,

      `CREATE TABLE IF NOT EXISTS conversation_threads (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID REFERENCES users(id) ON DELETE CASCADE,
        workspace TEXT NOT NULL DEFAULT 'personal',
        last_message_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        needs_human BOOLEAN NOT NULL DEFAULT FALSE,
        metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,

      `CREATE TABLE IF NOT EXISTS messages (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        thread_id UUID REFERENCES conversation_threads(id) ON DELETE CASCADE,
        role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system', 'tool')),
        content TEXT NOT NULL,
        tool_calls JSONB,
        tool_call_id TEXT,
        tokens_used INT DEFAULT 0,
        cost_estimate_usd NUMERIC(10, 6) DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,

      `CREATE TABLE IF NOT EXISTS po_requests (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        po_number TEXT NOT NULL UNIQUE,
        vendor TEXT,
        ref_no TEXT,
        cusdec_no TEXT,
        cusdec_close_on TEXT,
        vehicle_no TEXT,
        container_no TEXT,
        vehicle_size TEXT,
        seal_no TEXT,
        mail_provider TEXT DEFAULT 'manual',
        gmail_message_id TEXT,
        gmail_thread_id TEXT,
        rfc_message_id TEXT,
        email_subject TEXT,
        from_email TEXT,
        to_emails JSONB DEFAULT '[]'::jsonb,
        cc_emails JSONB DEFAULT '[]'::jsonb,
        email_received_at TIMESTAMPTZ,
        reminder_count INTEGER DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'PENDING',
        notes TEXT,
        invoice_number TEXT,
        invoice_amount NUMERIC(12,2),
        payment_status TEXT NOT NULL DEFAULT 'UNBILLED',
        paid_at TIMESTAMPTZ,
        transport_ref_no TEXT,
        invoice_data JSONB,
        deleted_at TIMESTAMPTZ DEFAULT NULL,
        received_amount NUMERIC(12,2) DEFAULT NULL,
        deduction_notes TEXT DEFAULT NULL,
        payment_slip_no TEXT DEFAULT NULL,
        client_name TEXT DEFAULT NULL,
        client_profile_id TEXT DEFAULT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,

      `CREATE TABLE IF NOT EXISTS po_documents (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        po_request_id UUID REFERENCES po_requests(id) ON DELETE CASCADE,
        doc_type TEXT NOT NULL,
        custom_label TEXT,
        file_name TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        file_size INTEGER NOT NULL DEFAULT 0,
        storage_path TEXT NOT NULL DEFAULT '',
        file_url TEXT NOT NULL DEFAULT '',
        source TEXT DEFAULT 'PORTAL',
        uploaded_by_id TEXT,
        uploaded_by_name TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,

      `CREATE TABLE IF NOT EXISTS driver_daily_uploads (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        trip_date TEXT NOT NULL,
        driver_id TEXT,
        driver_name TEXT,
        vehicle_no TEXT NOT NULL,
        doc_type TEXT NOT NULL,
        custom_label TEXT,
        file_name TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        file_size INTEGER NOT NULL DEFAULT 0,
        storage_path TEXT NOT NULL DEFAULT '',
        file_url TEXT NOT NULL DEFAULT '',
        notes TEXT,
        status TEXT NOT NULL DEFAULT 'PENDING',
        trip_started_at TIMESTAMPTZ DEFAULT NULL,
        trip_finished_at TIMESTAMPTZ DEFAULT NULL,
        waiting_hours NUMERIC(6,2) DEFAULT NULL,
        batta_amount NUMERIC(12,2) DEFAULT NULL,
        advance_amount NUMERIC(12,2) DEFAULT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,

      `CREATE TABLE IF NOT EXISTS submission_logs (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        po_request_id UUID,
        po_number TEXT NOT NULL,
        mail_provider TEXT NOT NULL,
        zip_filename TEXT,
        file_count INTEGER NOT NULL DEFAULT 0,
        file_names JSONB DEFAULT '[]'::jsonb,
        to_recipients JSONB DEFAULT '[]'::jsonb,
        cc_recipients JSONB DEFAULT '[]'::jsonb,
        sent_message_id TEXT,
        status TEXT NOT NULL DEFAULT 'SENT',
        error_message TEXT,
        created_by TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,

      `CREATE TABLE IF NOT EXISTS whatsapp_messages (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        sender_phone TEXT NOT NULL,
        sender_name TEXT,
        message_text TEXT,
        media_count INTEGER DEFAULT 0,
        matched_po_id UUID,
        matched_po_number TEXT,
        ai_confidence NUMERIC(5,2),
        ai_summary TEXT,
        status TEXT NOT NULL DEFAULT 'RECEIVED',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,

      `CREATE TABLE IF NOT EXISTS gmail_tokens (
        email TEXT PRIMARY KEY,
        access_token TEXT NOT NULL,
        refresh_token TEXT,
        scope TEXT,
        token_type TEXT DEFAULT 'Bearer',
        expiry_date BIGINT,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,

      // Company settings columns (critical for settings persistence)
      `ALTER TABLE company_settings ADD COLUMN IF NOT EXISTS whatsapp_notify_numbers TEXT NOT NULL DEFAULT '0775220563'`,
      `ALTER TABLE company_settings ADD COLUMN IF NOT EXISTS invoice_cheque_payee TEXT NOT NULL DEFAULT 'V.H.L. Gunasekara'`,
      `ALTER TABLE company_settings ADD COLUMN IF NOT EXISTS next_transport_ref_seq INTEGER NOT NULL DEFAULT 19`,
      `ALTER TABLE company_settings ADD COLUMN IF NOT EXISTS book_001_018_imported BOOLEAN NOT NULL DEFAULT FALSE`,
      `ALTER TABLE company_settings ADD COLUMN IF NOT EXISTS evolution_api_url TEXT DEFAULT ''`,
      `ALTER TABLE company_settings ADD COLUMN IF NOT EXISTS evolution_api_key TEXT DEFAULT ''`,
      `ALTER TABLE company_settings ADD COLUMN IF NOT EXISTS evolution_instance_name TEXT DEFAULT 'chithila'`,
      `ALTER TABLE company_settings ADD COLUMN IF NOT EXISTS evolution_enabled BOOLEAN DEFAULT FALSE`,
      `ALTER TABLE company_settings ADD COLUMN IF NOT EXISTS weekly_backup_enabled BOOLEAN DEFAULT TRUE`,
      `ALTER TABLE company_settings ADD COLUMN IF NOT EXISTS weekly_backup_email TEXT DEFAULT ''`,
      `ALTER TABLE company_settings ADD COLUMN IF NOT EXISTS aks_gps_enabled BOOLEAN DEFAULT FALSE`,
      `ALTER TABLE company_settings ADD COLUMN IF NOT EXISTS aks_gps_api_url TEXT DEFAULT ''`,
      `ALTER TABLE company_settings ADD COLUMN IF NOT EXISTS aks_gps_api_key TEXT DEFAULT ''`,
      `ALTER TABLE company_settings ADD COLUMN IF NOT EXISTS aks_gps_account TEXT DEFAULT ''`,
      `ALTER TABLE company_settings ADD COLUMN IF NOT EXISTS aks_gps_device_mappings TEXT DEFAULT '[]'`,
      `ALTER TABLE company_settings ADD COLUMN IF NOT EXISTS gps_simulation_enabled BOOLEAN DEFAULT TRUE`,
      `ALTER TABLE company_settings ADD COLUMN IF NOT EXISTS google_maps_api_key TEXT DEFAULT 'AIzaSyBkdTDIPoj0FFmir_Aw3Vm16ZMbzZ5vwXw'`,
      `ALTER TABLE company_settings ADD COLUMN IF NOT EXISTS discord_webhook_url TEXT DEFAULT ''`,
      `ALTER TABLE company_settings ADD COLUMN IF NOT EXISTS discord_notifications_enabled BOOLEAN DEFAULT TRUE`,
      `ALTER TABLE company_settings ADD COLUMN IF NOT EXISTS device_failure_alerts_enabled BOOLEAN DEFAULT TRUE`,
      `UPDATE company_settings SET next_transport_ref_seq = 19 WHERE next_transport_ref_seq < 19`,
      `UPDATE company_settings SET evolution_enabled = TRUE, evolution_instance_name = 'chithila-portal', evolution_api_url = COALESCE(NULLIF(evolution_api_url, ''), 'https://evo.chithilatransport.lk'), evolution_api_key = COALESCE(NULLIF(evolution_api_key, ''), 'chithila_secret_key_2026') WHERE evolution_enabled IS NOT TRUE OR evolution_instance_name = 'chithila' OR evolution_instance_name = '' OR evolution_instance_name IS NULL OR evolution_api_url = '' OR evolution_api_url IS NULL`,

      // PO requests columns
      `ALTER TABLE po_requests ADD COLUMN IF NOT EXISTS invoice_number TEXT`,
      `ALTER TABLE po_requests ADD COLUMN IF NOT EXISTS invoice_amount NUMERIC(12,2)`,
      `ALTER TABLE po_requests ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'UNBILLED'`,
      `ALTER TABLE po_requests ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ`,
      `ALTER TABLE po_requests ADD COLUMN IF NOT EXISTS transport_ref_no TEXT`,
      `ALTER TABLE po_requests ADD COLUMN IF NOT EXISTS invoice_data JSONB`,
      `ALTER TABLE po_requests ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ DEFAULT NULL`,
      `ALTER TABLE po_requests ADD COLUMN IF NOT EXISTS received_amount NUMERIC(12,2) DEFAULT NULL`,
      `ALTER TABLE po_requests ADD COLUMN IF NOT EXISTS deduction_notes TEXT DEFAULT NULL`,
      `ALTER TABLE po_requests ADD COLUMN IF NOT EXISTS payment_slip_no TEXT DEFAULT NULL`,
      `ALTER TABLE po_requests ADD COLUMN IF NOT EXISTS client_name TEXT DEFAULT NULL`,
      `ALTER TABLE po_requests ADD COLUMN IF NOT EXISTS client_profile_id TEXT DEFAULT NULL`,

      `ALTER TABLE users ADD COLUMN IF NOT EXISTS id_card TEXT DEFAULT NULL`,
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS nic_number TEXT DEFAULT NULL`,

      // Trip hires table and columns
      `CREATE TABLE IF NOT EXISTS trip_hires (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        transport_ref_no TEXT NOT NULL,
        cusdec_no TEXT NOT NULL DEFAULT '',
        trip_date TEXT NOT NULL,
        vehicle_no TEXT NOT NULL DEFAULT '',
        container_no TEXT NOT NULL DEFAULT '',
        shipper TEXT NOT NULL DEFAULT 'H.F.Z.',
        transport_from TEXT NOT NULL DEFAULT '',
        transport_to TEXT NOT NULL DEFAULT '',
        start_date TEXT NOT NULL DEFAULT '',
        start_time TEXT NOT NULL DEFAULT '',
        end_date TEXT NOT NULL DEFAULT '',
        end_time TEXT NOT NULL DEFAULT '',
        total_km TEXT NOT NULL DEFAULT '',
        transport_charge NUMERIC(12,2),
        stuffing_charges NUMERIC(12,2),
        express_way_charges NUMERIC(12,2),
        boi_charges NUMERIC(12,2),
        cargo_charges NUMERIC(12,2),
        other_charge_label TEXT NOT NULL DEFAULT '',
        other_charge_amount NUMERIC(12,2),
        deduction NUMERIC(12,2),
        notes TEXT,
        staged_docs JSONB NOT NULL DEFAULT '[]'::jsonb,
        matched_po_id UUID,
        matched_po_number TEXT,
        auto_invoice_doc_id TEXT,
        status TEXT NOT NULL DEFAULT 'WAITING_FOR_PO',
        created_by TEXT NOT NULL DEFAULT 'Admin',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,
      `ALTER TABLE trip_hires ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ DEFAULT NULL`,
      `ALTER TABLE trip_hires ADD COLUMN IF NOT EXISTS driver_name TEXT DEFAULT NULL`,
      `ALTER TABLE trip_hires ADD COLUMN IF NOT EXISTS driver_id TEXT DEFAULT NULL`,
      `ALTER TABLE trip_hires ADD COLUMN IF NOT EXISTS batta_amount NUMERIC(12,2) DEFAULT NULL`,
      `ALTER TABLE trip_hires ADD COLUMN IF NOT EXISTS advance_amount NUMERIC(12,2) DEFAULT NULL`,
      `ALTER TABLE trip_hires ADD COLUMN IF NOT EXISTS waiting_hours NUMERIC(6,2) DEFAULT NULL`,
      `ALTER TABLE trip_hires ADD COLUMN IF NOT EXISTS waiting_charge NUMERIC(12,2) DEFAULT NULL`,
      `ALTER TABLE trip_hires ADD COLUMN IF NOT EXISTS payment_status TEXT DEFAULT 'UNBILLED'`,
      `ALTER TABLE trip_hires ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ DEFAULT NULL`,
      `ALTER TABLE trip_hires ADD COLUMN IF NOT EXISTS payment_slip_no TEXT DEFAULT NULL`,
      `ALTER TABLE trip_hires ADD COLUMN IF NOT EXISTS received_amount NUMERIC(12,2) DEFAULT NULL`,
      `ALTER TABLE trip_hires ADD COLUMN IF NOT EXISTS deduction_notes TEXT DEFAULT NULL`,
      `ALTER TABLE trip_hires ADD COLUMN IF NOT EXISTS client_name TEXT DEFAULT NULL`,
      `ALTER TABLE trip_hires ADD COLUMN IF NOT EXISTS client_profile_id TEXT DEFAULT NULL`,

      // Stored files table
      `CREATE TABLE IF NOT EXISTS stored_files (
        storage_path TEXT PRIMARY KEY,
        content_type TEXT NOT NULL DEFAULT 'application/octet-stream',
        data BYTEA NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,

      // Client profiles table
      `CREATE TABLE IF NOT EXISTS client_profiles (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        bill_to TEXT NOT NULL,
        ref_prefix TEXT NOT NULL DEFAULT 'H.F.Z',
        default_from TEXT NOT NULL DEFAULT 'ADVANTIS FREE ZONE',
        default_to TEXT NOT NULL DEFAULT '',
        contact_email TEXT,
        phone TEXT,
        vat_reg_no TEXT,
        is_default BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,

      // Driver batta logs table
      `CREATE TABLE IF NOT EXISTS driver_batta_logs (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        driver_id TEXT,
        driver_name TEXT NOT NULL,
        trip_date TEXT NOT NULL,
        vehicle_no TEXT NOT NULL,
        route TEXT NOT NULL DEFAULT '',
        ref_no TEXT,
        batta_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
        advance_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
        notes TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,

      // Constraints and checks (run with graceful catch)
      `ALTER TABLE po_requests DROP CONSTRAINT IF EXISTS po_requests_mail_provider_check`,
      `ALTER TABLE po_requests ADD CONSTRAINT po_requests_mail_provider_check CHECK (mail_provider IN ('gmail', 'titan', 'demo', 'manual'))`,
      `ALTER TABLE po_requests DROP CONSTRAINT IF EXISTS po_requests_payment_status_check`,
      `ALTER TABLE po_requests ADD CONSTRAINT po_requests_payment_status_check CHECK (payment_status IN ('UNBILLED', 'INVOICED', 'PAID'))`,
      `ALTER TABLE po_documents DROP CONSTRAINT IF EXISTS po_documents_doc_type_check`,
      `ALTER TABLE po_documents ADD CONSTRAINT po_documents_doc_type_check CHECK (doc_type IN ('GATE_PASS', 'BOI_PASS', 'HIGHWAY_PASS', 'CUSDEC', 'POD', 'SEAL_PHOTO', 'INVOICE', 'TIME_SHEET', 'OTHER'))`,
      `ALTER TABLE driver_daily_uploads DROP CONSTRAINT IF EXISTS driver_daily_uploads_doc_type_check`,
      `ALTER TABLE driver_daily_uploads ADD CONSTRAINT driver_daily_uploads_doc_type_check CHECK (doc_type IN ('GATE_PASS', 'BOI_PASS', 'HIGHWAY_PASS', 'CUSDEC', 'POD', 'SEAL_PHOTO', 'INVOICE', 'TIME_SHEET', 'OTHER'))`,
      `ALTER TABLE driver_daily_uploads ADD COLUMN IF NOT EXISTS trip_started_at TIMESTAMPTZ DEFAULT NULL`,
      `ALTER TABLE driver_daily_uploads ADD COLUMN IF NOT EXISTS trip_finished_at TIMESTAMPTZ DEFAULT NULL`,
      `ALTER TABLE driver_daily_uploads ADD COLUMN IF NOT EXISTS waiting_hours NUMERIC(6,2) DEFAULT NULL`,
      `ALTER TABLE driver_daily_uploads ADD COLUMN IF NOT EXISTS batta_amount NUMERIC(12,2) DEFAULT NULL`,
      `ALTER TABLE driver_daily_uploads ADD COLUMN IF NOT EXISTS advance_amount NUMERIC(12,2) DEFAULT NULL`,

      // GPS Vehicle Positions table (Real-time fleet tracking & AKS GPS telemetry)
      `CREATE TABLE IF NOT EXISTS gps_vehicle_positions (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        vehicle_no TEXT NOT NULL UNIQUE,
        device_id TEXT NOT NULL DEFAULT '',
        driver_name TEXT DEFAULT '',
        latitude DOUBLE PRECISION NOT NULL,
        longitude DOUBLE PRECISION NOT NULL,
        speed NUMERIC(6,2) NOT NULL DEFAULT 0,
        heading NUMERIC(6,2) NOT NULL DEFAULT 0,
        altitude NUMERIC(8,2) DEFAULT 0,
        ignition BOOLEAN NOT NULL DEFAULT FALSE,
        battery NUMERIC(5,2) DEFAULT 100,
        satellites INTEGER DEFAULT 0,
        address TEXT DEFAULT '',
        status TEXT NOT NULL DEFAULT 'PARKED',
        odometer NUMERIC(12,2) DEFAULT 0,
        last_update TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        active_ref_no TEXT DEFAULT NULL,
        active_po_number TEXT DEFAULT NULL,
        metadata JSONB DEFAULT '{}'::jsonb
      )`,

      // GPS History Points (Route breadcrumbs playback for past trips)
      `CREATE TABLE IF NOT EXISTS gps_history_points (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        vehicle_no TEXT NOT NULL,
        latitude DOUBLE PRECISION NOT NULL,
        longitude DOUBLE PRECISION NOT NULL,
        speed NUMERIC(6,2) NOT NULL DEFAULT 0,
        heading NUMERIC(6,2) NOT NULL DEFAULT 0,
        ignition BOOLEAN NOT NULL DEFAULT FALSE,
        recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,
      `CREATE INDEX IF NOT EXISTS idx_gps_history_vehicle_time ON gps_history_points (vehicle_no, recorded_at DESC)`,

            // User-defined Geofences
      `CREATE TABLE IF NOT EXISTS gps_geofences (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        name TEXT NOT NULL,
        type TEXT NOT NULL DEFAULT 'FREE_ZONE',
        latitude DOUBLE PRECISION NOT NULL,
        longitude DOUBLE PRECISION NOT NULL,
        radius_meters INTEGER NOT NULL DEFAULT 1000,
        description TEXT DEFAULT '',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,

      // GPS Device Offline & Failure Alerts
      `CREATE TABLE IF NOT EXISTS gps_device_alerts (
        id TEXT PRIMARY KEY,
        vehicle_no TEXT NOT NULL,
        device_id TEXT NOT NULL,
        alert_type TEXT NOT NULL,
        message TEXT NOT NULL,
        severity TEXT NOT NULL DEFAULT 'WARNING',
        last_seen TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        resolved BOOLEAN NOT NULL DEFAULT FALSE
      )`,
      `CREATE INDEX IF NOT EXISTS idx_gps_device_alerts_active ON gps_device_alerts (resolved, created_at DESC)`,

        // General GPS Events (like Traccar events: Ignition, Geofence, Overspeed)
        `CREATE TABLE IF NOT EXISTS gps_events (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          vehicle_no TEXT NOT NULL,
          type TEXT NOT NULL,
          event_time TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          latitude DOUBLE PRECISION,
          longitude DOUBLE PRECISION,
          attributes JSONB DEFAULT '{}'::jsonb
        )`,
        `CREATE INDEX IF NOT EXISTS idx_gps_events_vehicle_time ON gps_events (vehicle_no, event_time DESC)`,

        // --- Sri Lanka Air Force Passes ---
        `CREATE TABLE IF NOT EXISTS airforce_passes (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          pass_ref TEXT UNIQUE NOT NULL,
          driver_name TEXT NOT NULL,
          driver_id_card TEXT NOT NULL,
          vehicle_number TEXT NOT NULL,
          driver_phone TEXT,
          visit_date DATE NOT NULL,
          status TEXT NOT NULL DEFAULT 'DRAFT',
          pdf_path TEXT,
          pdf_filename TEXT,
          email_to TEXT NOT NULL DEFAULT 'passofficebia@gmail.com',
          email_subject TEXT NOT NULL DEFAULT 'Day pass Approvel',
          emailed_at TIMESTAMPTZ,
          created_by TEXT NOT NULL DEFAULT 'Admin',
          approved_by TEXT,
          notes TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )`,
        `CREATE INDEX IF NOT EXISTS idx_airforce_passes_date ON airforce_passes (visit_date DESC)`,
        `CREATE INDEX IF NOT EXISTS idx_airforce_passes_vehicle ON airforce_passes (vehicle_number)`,

        // --- Sri Lanka Air Force Saved Driver Profiles (Memorae Driver Memory) ---
        `CREATE TABLE IF NOT EXISTS airforce_driver_profiles (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          driver_name TEXT NOT NULL,
          nickname TEXT NOT NULL,
          driver_id_card TEXT NOT NULL,
          driver_phone TEXT,
          default_vehicle TEXT,
          notes TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )`,
        `CREATE INDEX IF NOT EXISTS idx_airforce_driver_nickname ON airforce_driver_profiles (LOWER(nickname))`,
        `CREATE INDEX IF NOT EXISTS idx_airforce_driver_name ON airforce_driver_profiles (LOWER(driver_name))`,

        // --- Immutable Audit Logs (PDPA & Operations) ---
        `CREATE TABLE IF NOT EXISTS audit_logs (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          actor_id TEXT NOT NULL,
          actor_name TEXT NOT NULL,
          action TEXT NOT NULL,
          target_type TEXT NOT NULL,
          target_id TEXT NOT NULL,
          metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
          ip_address TEXT,
          channel TEXT NOT NULL DEFAULT 'WEB',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )`,
        `CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs (created_at DESC)`,

        // --- WhatsApp Inbound Message Logs & Deduplication ---
        `CREATE TABLE IF NOT EXISTS wa_messages (
          message_id VARCHAR(128) PRIMARY KEY,
          remote_jid VARCHAR(128) NOT NULL,
          sender_phone VARCHAR(32) NOT NULL,
          from_me BOOLEAN NOT NULL DEFAULT FALSE,
          message_type VARCHAR(32) NOT NULL DEFAULT 'text',
          body TEXT,
          media_url TEXT,
          raw_payload JSONB,
          processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )`,
        `CREATE INDEX IF NOT EXISTS idx_wa_messages_sender ON wa_messages (sender_phone, processed_at DESC)`,

        // --- WhatsApp Pending Actions (1 Confirm / 2 Edit / 3 Cancel) ---
        `CREATE TABLE IF NOT EXISTS pending_actions (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          phone TEXT NOT NULL,
          user_id TEXT,
          action_type TEXT NOT NULL,
          payload JSONB NOT NULL,
          step TEXT NOT NULL DEFAULT 'CONFIRM',
          status TEXT NOT NULL DEFAULT 'PENDING',
          expires_at TIMESTAMPTZ NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )`,
        `CREATE INDEX IF NOT EXISTS idx_pending_actions_phone ON pending_actions (phone, status)`,

        // --- Smart Reminders (Personal & Remind Others) ---
        `CREATE TABLE IF NOT EXISTS reminders (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          creator_id TEXT NOT NULL,
          creator_name TEXT NOT NULL DEFAULT 'User',
          target_user_id TEXT,
          target_phone TEXT,
          title TEXT NOT NULL,
          remind_at TIMESTAMPTZ NOT NULL,
          rrule TEXT,
          snoozed_until TIMESTAMPTZ,
          is_critical BOOLEAN NOT NULL DEFAULT FALSE,
          status TEXT NOT NULL DEFAULT 'PENDING',
          escalated_to_sms BOOLEAN NOT NULL DEFAULT FALSE,
          acknowledged_at TIMESTAMPTZ,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )`,
        `CREATE INDEX IF NOT EXISTS idx_reminders_due ON reminders (remind_at, status)`,

        // --- Memory Bubbles & Second Brain ---
        `CREATE TABLE IF NOT EXISTS memory_bubbles (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          owner_id TEXT NOT NULL,
          name TEXT NOT NULL,
          slug TEXT NOT NULL,
          color TEXT DEFAULT '#3b82f6',
          icon TEXT DEFAULT 'folder',
          is_shared BOOLEAN NOT NULL DEFAULT FALSE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )`,
        `CREATE TABLE IF NOT EXISTS bubble_members (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          bubble_id UUID NOT NULL REFERENCES memory_bubbles(id) ON DELETE CASCADE,
          user_id TEXT NOT NULL,
          permission TEXT NOT NULL DEFAULT 'VIEW',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          UNIQUE(bubble_id, user_id)
        )`,
        `CREATE TABLE IF NOT EXISTS memories (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          owner_id TEXT NOT NULL,
          bubble_id UUID REFERENCES memory_bubbles(id) ON DELETE SET NULL,
          source_type TEXT NOT NULL DEFAULT 'TEXT',
          content_text TEXT NOT NULL,
          summary TEXT,
          extracted_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
          source_url TEXT,
          media_path TEXT,
          is_archived BOOLEAN NOT NULL DEFAULT FALSE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )`,
        `CREATE INDEX IF NOT EXISTS idx_memories_owner ON memories (owner_id)`,

        // --- User Lists & Kanban Tasks ---
        `CREATE TABLE IF NOT EXISTS user_lists (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          owner_id TEXT NOT NULL,
          bubble_id UUID REFERENCES memory_bubbles(id) ON DELETE SET NULL,
          title TEXT NOT NULL,
          is_shared BOOLEAN NOT NULL DEFAULT FALSE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )`,
        `CREATE TABLE IF NOT EXISTS user_list_items (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          list_id UUID NOT NULL REFERENCES user_lists(id) ON DELETE CASCADE,
          item_text TEXT NOT NULL,
          is_checked BOOLEAN NOT NULL DEFAULT FALSE,
          position INTEGER NOT NULL DEFAULT 0,
          checked_by TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )`,
        `CREATE TABLE IF NOT EXISTS task_boards (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          owner_id TEXT NOT NULL,
          title TEXT NOT NULL,
          is_shared BOOLEAN NOT NULL DEFAULT FALSE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )`,
        `CREATE TABLE IF NOT EXISTS user_tasks (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          board_id UUID NOT NULL REFERENCES task_boards(id) ON DELETE CASCADE,
          owner_id TEXT NOT NULL,
          assignee_id TEXT,
          title TEXT NOT NULL,
          column_status TEXT NOT NULL DEFAULT 'QUEUE',
          due_date TIMESTAMPTZ,
          priority TEXT NOT NULL DEFAULT 'MEDIUM',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )`,

        // --- Home & Family Financial Manager ---
        `CREATE TABLE IF NOT EXISTS family_expenses (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          owner_id TEXT NOT NULL DEFAULT 'SYSTEM',
          member VARCHAR(32) NOT NULL DEFAULT 'ME',
          amount NUMERIC(12, 2) NOT NULL,
          category VARCHAR(120) NOT NULL DEFAULT 'General',
          description TEXT NOT NULL,
          expense_date DATE NOT NULL DEFAULT CURRENT_DATE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )`,
        `CREATE INDEX IF NOT EXISTS idx_family_expenses_member ON family_expenses (member)`,
        `CREATE INDEX IF NOT EXISTS idx_family_expenses_date ON family_expenses (expense_date)`,
        `CREATE INDEX IF NOT EXISTS idx_family_expenses_category ON family_expenses (category)`
      ];

      for (const stmt of statements) {
      try {
        await pgPool.query(stmt);
      } catch (stmtErr) {
        // Individual statement error shouldn't abort remaining migrations
        console.warn("PostgreSQL migration note for statement:", stmt.slice(0, 50), "->", stmtErr instanceof Error ? stmtErr.message : stmtErr);
      }
    }
  })();
  return globalForPg._chithilaMigrationPromise!;
}
