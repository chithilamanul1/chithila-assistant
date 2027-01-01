# Sera SMS Logger (Android Companion App)

Automatically forwards **HNB** (Chithila), **RDB** (Dad), **Dialog**, and **Hutch** SMS messages to your Sera AI backend:
`https://assistant.seranex.lk/api/sms/ingest`

## What it logs
- **HNB & RDB Bank SMS:** Credits (incomes), debits (expenses), merchant/details, and updated bank balance — and immediately sends a WhatsApp confirmation message.
- **Dialog & Hutch Data Packages:** Saves package name & expiry date to Memory and automatically creates a **1-day-before-expiry WhatsApp reminder**.

## Setup
1. Open `android-sms-logger/` in **Android Studio** (or drop the 3 files into a blank Kotlin Empty Activity project with `minSdk 26`).
2. Build & install the APK on your phone and Dad's phone.
3. Open **Sera SMS Logger**:
   - Allow SMS permission.
   - Choose **Chithila (HNB + Dialog/Hutch)** on your phone, or **Dad (RDB + Dialog/Hutch)** on Dad's phone.
   - Optionally enter `SMS_INGEST_SECRET` matching your Dokploy env var.
   - Tap **Save & Activate**.
