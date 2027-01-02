package lk.seranex.smslogger

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.pm.PackageManager
import android.os.Bundle
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.RadioButton
import android.widget.RadioGroup
import android.widget.TextView
import android.widget.Toast
import org.json.JSONObject

class MainActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        if (checkSelfPermission(Manifest.permission.RECEIVE_SMS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(arrayOf(Manifest.permission.RECEIVE_SMS, Manifest.permission.READ_SMS), 101)
        }

        val prefs = getSharedPreferences("sera_sms_logger", Context.MODE_PRIVATE)
        val layout = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(48, 64, 48, 48)
        }

        val title = TextView(this).apply {
            text = "Sera SMS Logger"
            textSize = 22f
        }
        val statusText = TextView(this).apply {
            val lastSent = prefs.getString("last_sent_at", "Never") ?: "Never"
            val queued = SmsReceiver.getQueueCount(this@MainActivity)
            text = "Last sent: $lastSent\nPending offline queue: $queued"
            setPadding(0, 12, 0, 24)
        }
        val urlInput = EditText(this).apply {
            hint = "Webhook URL"
            setText(prefs.getString("server_url", "https://assistant.seranex.lk/api/sms/ingest"))
        }
        val secretInput = EditText(this).apply {
            hint = "SMS_INGEST_SECRET (optional)"
            setText(prefs.getString("secret", ""))
        }

        val group = RadioGroup(this)
        val chithilaBtn = RadioButton(this).apply {
            text = "Chithila (HNB + Dialog/Hutch)"
            id = 1
        }
        val dadBtn = RadioButton(this).apply {
            text = "Dad (RDB + Dialog/Hutch)"
            id = 2
        }
        group.addView(chithilaBtn)
        group.addView(dadBtn)
        if (prefs.getString("profile", BuildConfig.DEFAULT_PROFILE) == "DAD") {
            dadBtn.isChecked = true
        } else {
            chithilaBtn.isChecked = true
        }

        val saveBtn = Button(this).apply {
            text = "Save & Activate"
            setOnClickListener {
                val profile = if (dadBtn.isChecked) "DAD" else "CHITHILA"
                prefs.edit()
                    .putString("server_url", urlInput.text.toString().trim())
                    .putString("secret", secretInput.text.toString().trim())
                    .putString("profile", profile)
                    .apply()
                Toast.makeText(this@MainActivity, "Saved ($profile)!", Toast.LENGTH_SHORT).show()
            }
        }

        val testBtn = Button(this).apply {
            text = "Send Test SMS"
            setOnClickListener {
                val profile = if (dadBtn.isChecked) "DAD" else "CHITHILA"
                val bank = if (profile == "DAD") "RDB" else "HNB"
                val payload = JSONObject().apply {
                    put("sender", bank)
                    put("body", "$bank: Test debit LKR 100.00 at TEST SHOP. Avail Bal: LKR 10,000.00")
                    put("profile", profile)
                }
                Toast.makeText(this@MainActivity, "Sending test...", Toast.LENGTH_SHORT).show()
                Thread {
                    val ok = SmsReceiver.postPayload(this@MainActivity, payload)
                    val flushed = if (ok) SmsReceiver.flushOfflineQueue(this@MainActivity) else 0
                    runOnUiThread {
                        val lastSent = prefs.getString("last_sent_at", "Never") ?: "Never"
                        val queued = SmsReceiver.getQueueCount(this@MainActivity)
                        statusText.text = "Last sent: $lastSent\nPending offline queue: $queued"
                        Toast.makeText(
                            this@MainActivity,
                            if (ok) "Test sent! (Flushed $flushed queued)" else "Failed — check URL/internet",
                            Toast.LENGTH_LONG
                        ).show()
                    }
                }.start()
            }
        }

        layout.addView(title)
        layout.addView(statusText)
        layout.addView(urlInput)
        layout.addView(secretInput)
        layout.addView(group)
        layout.addView(saveBtn)
        layout.addView(testBtn)
        setContentView(layout)

        // Auto-flush offline queue on app open
        Thread {
            val flushed = SmsReceiver.flushOfflineQueue(this@MainActivity)
            if (flushed > 0) {
                runOnUiThread {
                    val lastSent = prefs.getString("last_sent_at", "Never") ?: "Never"
                    val queued = SmsReceiver.getQueueCount(this@MainActivity)
                    statusText.text = "Last sent: $lastSent\nPending offline queue: $queued"
                }
            }
        }.start()
    }
}
