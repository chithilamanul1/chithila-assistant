package lk.seranex.smslogger

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.provider.Telephony
import org.json.JSONArray
import org.json.JSONObject
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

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
        val profile = prefs.getString("profile", BuildConfig.DEFAULT_PROFILE) ?: BuildConfig.DEFAULT_PROFILE

        val payload = JSONObject().apply {
            put("sender", sender)
            put("body", body)
            put("profile", profile)
        }

        Thread {
            if (!postPayload(context, payload)) {
                enqueueOffline(context, payload)
            } else {
                flushOfflineQueue(context)
            }
        }.start()
    }

    companion object {
        fun postPayload(context: Context, payload: JSONObject): Boolean {
            val prefs = context.getSharedPreferences("sera_sms_logger", Context.MODE_PRIVATE)
            val serverUrl = prefs.getString("server_url", "https://assistant.seranex.lk/api/sms/ingest") ?: return false
            val secret = prefs.getString("secret", "") ?: ""
            return try {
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
                OutputStreamWriter(conn.outputStream).use { it.write(payload.toString()) }
                val code = conn.responseCode
                conn.disconnect()
                if (code in 200..299) {
                    val ts = SimpleDateFormat("yyyy-MM-dd HH:mm:ss", Locale.US).format(Date())
                    prefs.edit().putString("last_sent_at", ts).apply()
                    true
                } else {
                    false
                }
            } catch (_: Exception) {
                false
            }
        }

        private fun enqueueOffline(context: Context, payload: JSONObject) {
            val prefs = context.getSharedPreferences("sera_sms_logger", Context.MODE_PRIVATE)
            val arr = try {
                JSONArray(prefs.getString("offline_queue", "[]"))
            } catch (_: Exception) {
                JSONArray()
            }
            if (arr.length() < 50) {
                arr.put(payload)
                prefs.edit().putString("offline_queue", arr.toString()).apply()
            }
        }

        fun getQueueCount(context: Context): Int {
            val prefs = context.getSharedPreferences("sera_sms_logger", Context.MODE_PRIVATE)
            return try {
                JSONArray(prefs.getString("offline_queue", "[]")).length()
            } catch (_: Exception) {
                0
            }
        }

        fun flushOfflineQueue(context: Context): Int {
            val prefs = context.getSharedPreferences("sera_sms_logger", Context.MODE_PRIVATE)
            val arr = try {
                JSONArray(prefs.getString("offline_queue", "[]"))
            } catch (_: Exception) {
                return 0
            }
            if (arr.length() == 0) return 0

            val remaining = JSONArray()
            var sentCount = 0
            for (i in 0 until arr.length()) {
                val item = arr.optJSONObject(i) ?: continue
                if (postPayload(context, item)) {
                    sentCount++
                } else {
                    remaining.put(item)
                }
            }
            prefs.edit().putString("offline_queue", remaining.toString()).apply()
            return sentCount
        }
    }
}
