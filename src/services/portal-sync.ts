import { query } from "../db/client";
import { getMongoDb } from "../lib/mongo";
import { advanceTransportRefIfUsed } from "../lib/db";

export interface ChithilaInvoiceSyncParams {
  invoiceNo: string;
  refNo?: string;
  customerName: string;
  customerPhone?: string;
  vehicleType: string;
  vehicleNo: string;
  startingPoint: string;
  destination: string;
  totalLkr: number;
  driverName?: string;
  cleaner?: string;
  remarks?: string;
  date?: string;
  fileName?: string;
}

export interface AirforcePassSyncParams {
  passRef: string;
  driverName: string;
  driverIdCard: string;
  vehicleNumber: string;
  driverPhone?: string;
  visitDate: string;
  fileName: string;
  emailSent?: boolean;
}

/**
 * Syncs generated Chithila Transport Invoice into Chithila PO Portal
 * so it immediately shows up on the Admin Dashboard & Hires view.
 */
export async function syncChithilaInvoiceToPortal(params: ChithilaInvoiceSyncParams): Promise<{
  synced: boolean;
  poNumber: string;
  error?: string;
}> {
  const poNumber = `CTS-${params.invoiceNo}`;
  const nowIso = new Date().toISOString();
  const tripDate = params.date || nowIso.split("T")[0];
  const transportRefNo = params.refNo || params.invoiceNo;
  const noteText = `Ref: ${transportRefNo} | Customer: ${params.customerName} | Route: ${params.startingPoint} -> ${params.destination} | Vehicle: ${params.vehicleType} (${params.vehicleNo})${params.driverName ? ` | Driver: ${params.driverName}` : ""}`;

  await advanceTransportRefIfUsed(transportRefNo).catch(() => undefined);

  let pgSuccess = false;
  let mongoSuccess = false;

  // 1. PostgreSQL Sync
  try {
    // Insert / update po_requests
    await query(
      `INSERT INTO po_requests (
        id, po_number, vendor, ref_no, vehicle_no, status, notes,
        invoice_number, invoice_amount, payment_status, transport_ref_no,
        invoice_data, created_at, updated_at
      )
      VALUES (
        gen_random_uuid(), $1, 'CHITHILA TRANSPORT', $2, $3, 'DOCS_STAGED', $4,
        $5, $6, 'INVOICED', $2,
        $7::jsonb, NOW(), NOW()
      )
      ON CONFLICT (po_number) DO UPDATE SET
        invoice_number = EXCLUDED.invoice_number,
        invoice_amount = EXCLUDED.invoice_amount,
        payment_status = 'INVOICED',
        notes = EXCLUDED.notes,
        updated_at = NOW()`,
      [
        poNumber,
        params.invoiceNo,
        params.vehicleNo.toUpperCase(),
        noteText,
        params.invoiceNo,
        params.totalLkr,
        JSON.stringify({
          invoice_no: params.invoiceNo,
          customer_name: params.customerName,
          customer_phone: params.customerPhone,
          vehicle_type: params.vehicleType,
          vehicle_no: params.vehicleNo,
          starting_point: params.startingPoint,
          destination: params.destination,
          total_lkr: params.totalLkr,
          driver_name: params.driverName,
          cleaner: params.cleaner,
          remarks: params.remarks,
          date: tripDate,
          file_name: params.fileName,
          source: "WHATSAPP_AI",
        }),
      ]
    );

    // Insert into trip_hires
    await query(
      `INSERT INTO trip_hires (
        id, transport_ref_no, trip_date, vehicle_no, shipper,
        transport_from, transport_to, transport_charge, status, notes,
        created_by, created_at, updated_at
      )
      VALUES (
        gen_random_uuid(), $1, $2, $3, $4,
        $5, $6, $7, 'INVOICE_GENERATED', $8,
        'WhatsApp AI Assistant', NOW(), NOW()
      )
      ON CONFLICT DO NOTHING`,
      [
        transportRefNo,
        tripDate,
        params.vehicleNo.toUpperCase(),
        params.customerName,
        params.startingPoint,
        params.destination,
        params.totalLkr,
        noteText,
      ]
    );

    pgSuccess = true;
  } catch (err: any) {
    console.warn("[PortalSync] PostgreSQL sync note:", err?.message);
  }

  // 2. MongoDB Sync (if configured)
  try {
    const mongo = await getMongoDb();
    if (mongo) {
      await mongo.collection("po_requests").updateOne(
        { po_number: poNumber },
        {
          $set: {
            po_number: poNumber,
            vendor: "CHITHILA TRANSPORT",
            ref_no: transportRefNo,
            vehicle_no: params.vehicleNo.toUpperCase(),
            status: "DOCS_STAGED",
            notes: noteText,
            invoice_number: params.invoiceNo,
            invoice_amount: params.totalLkr,
            payment_status: "INVOICED",
            transport_ref_no: transportRefNo,
            updated_at: nowIso,
          },
          $setOnInsert: {
            id: crypto.randomUUID(),
            created_at: nowIso,
          },
        },
        { upsert: true }
      );

      await mongo.collection("trip_hires").updateOne(
        { transport_ref_no: transportRefNo },
        {
          $set: {
            transport_ref_no: transportRefNo,
            trip_date: tripDate,
            vehicle_no: params.vehicleNo.toUpperCase(),
            shipper: params.customerName,
            transport_from: params.startingPoint,
            transport_to: params.destination,
            transport_charge: params.totalLkr,
            status: "INVOICE_GENERATED",
            notes: noteText,
            updated_at: nowIso,
          },
          $setOnInsert: {
            id: crypto.randomUUID(),
            created_by: "WhatsApp AI Assistant",
            created_at: nowIso,
          },
        },
        { upsert: true }
      );

      mongoSuccess = true;
    }
  } catch (err: any) {
    console.warn("[PortalSync] MongoDB sync note:", err?.message);
  }

  return {
    synced: pgSuccess || mongoSuccess,
    poNumber,
  };
}

/**
 * Syncs generated Air Force 1-Day Pass into Chithila PO Portal passes table.
 */
export async function syncAirForcePassToPortal(params: AirforcePassSyncParams): Promise<{
  synced: boolean;
  passRef: string;
}> {
  const nowIso = new Date().toISOString();
  let pgSuccess = false;
  let mongoSuccess = false;

  try {
    await query(
      `INSERT INTO airforce_passes (
        id, pass_ref, driver_name, driver_id_card, vehicle_number, driver_phone,
        visit_date, status, pdf_filename, notes, created_by, created_at, updated_at
      )
      VALUES (
        gen_random_uuid(), $1, $2, $3, $4, $5,
        $6::date, 'PDF_READY', $7, 'Generated via WhatsApp AI Assistant', 'WhatsApp AI', NOW(), NOW()
      )
      ON CONFLICT (pass_ref) DO UPDATE SET
        driver_name = EXCLUDED.driver_name,
        driver_id_card = EXCLUDED.driver_id_card,
        vehicle_number = EXCLUDED.vehicle_number,
        driver_phone = EXCLUDED.driver_phone,
        pdf_filename = EXCLUDED.pdf_filename,
        updated_at = NOW()`,
      [
        params.passRef,
        params.driverName,
        params.driverIdCard,
        params.vehicleNumber,
        params.driverPhone || null,
        params.visitDate,
        params.fileName,
      ]
    );
    pgSuccess = true;
  } catch (err: any) {
    console.warn("[PortalSync] Air Force pass PG sync note:", err?.message);
  }

  try {
    const mongo = await getMongoDb();
    if (mongo) {
      await mongo.collection("airforce_passes").updateOne(
        { pass_ref: params.passRef },
        {
          $set: {
            pass_ref: params.passRef,
            driver_name: params.driverName,
            driver_id_card: params.driverIdCard,
            vehicle_number: params.vehicleNumber,
            driver_phone: params.driverPhone || null,
            visit_date: params.visitDate,
            status: "PDF_READY",
            pdf_filename: params.fileName,
            notes: "Generated via WhatsApp AI Assistant",
            updated_at: nowIso,
          },
          $setOnInsert: {
            id: crypto.randomUUID(),
            created_by: "WhatsApp AI Assistant",
            created_at: nowIso,
          },
        },
        { upsert: true }
      );
      mongoSuccess = true;
    }
  } catch (err: any) {
    console.warn("[PortalSync] Air Force pass Mongo sync note:", err?.message);
  }

  return {
    synced: pgSuccess || mongoSuccess,
    passRef: params.passRef,
  };
}
