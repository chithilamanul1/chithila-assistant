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

        layout.addView(title)
        layout.addView(urlInput)
        layout.addView(secretInput)
        layout.addView(group)
        layout.addView(saveBtn)
        setContentView(layout)
    }
}
