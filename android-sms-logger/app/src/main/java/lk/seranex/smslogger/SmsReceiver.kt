package lk.seranex.smslogger

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.provider.Telephony
import org.json.JSONObject
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL

class SmsReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Telephony.Sms.Intents.SMS_RECEIVED_ACTION) return

        val messages = Telephony.Sms.Intents.getMessagesFromIntent(intent)
        if (messages.isEmpty()) return

        val sender = messages[0].originatingAddress ?: ""
        val body = messages.joinToString("") { it.messageBody ?: "" }
        val upperSender = sender.uppercase()
        val upperBody = body.uppercase()

        // Only forward HNB, RDB, Dialog, and Hutch SMS
        val relevant = upperSender.contains("HNB") ||
            upperSender.contains("RDB") ||
            upperSender.contains("DIALOG") ||
            upperSender.contains("HUTCH") ||
            upperBody.contains("HNB") ||
            upperBody.contains("RDB") ||
            upperBody.contains("DIALOG") ||
            upperBody.contains("HUTCH")

        if (!relevant) return

        val prefs = context.getSharedPreferences("sera_sms_logger", Context.MODE_PRIVATE)
        val serverUrl = prefs.getString("server_url", "https://assistant.seranex.lk/api/sms/ingest") ?: return
        val secret = prefs.getString("secret", "") ?: ""
        val profile = prefs.getString("profile", BuildConfig.DEFAULT_PROFILE) ?: BuildConfig.DEFAULT_PROFILE

        Thread {
            try {
                val conn = (URL(serverUrl).openConnection() as HttpURLConnection).apply {
                    requestMethod = "POST"
                    setRequestProperty("Content-Type", "application/json")
                    if (secret.isNotBlank()) {
                        setRequestProperty("x-sms-secret", secret)
                    }
                    connectTimeout = 10000
                    readTimeout = 10000
                    doOutput = true
                }
                val payload = JSONObject().apply {
                    put("sender", sender)
                    put("body", body)
                    put("profile", profile)
                }
                OutputStreamWriter(conn.outputStream).use { it.write(payload.toString()) }
                conn.responseCode
                conn.disconnect()
            } catch (_: Exception) {
                // Keep receiver silent on network drops
            }
        }.start()
    }
}
