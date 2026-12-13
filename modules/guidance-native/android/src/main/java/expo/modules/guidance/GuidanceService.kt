package expo.modules.guidance

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Log
import com.facebook.react.HeadlessJsTaskService
import com.facebook.react.bridge.Arguments
import com.facebook.react.jstasks.HeadlessJsTaskConfig
import expo.modules.kotlin.Promise
import java.util.concurrent.ConcurrentLinkedQueue

class GuidanceService : HeadlessJsTaskService() {
  private val handler = Handler(Looper.getMainLooper())
  private lateinit var voice: GuidanceFeedback
  private var activeToken: String? = null
  private var pendingTick: Promise? = null
  private var notificationText = "모의 주행 준비 중 · 실제 GPS를 사용하지 않아요"
  private var lastDiagnostic = 0L
  private var lastState = ""
  private var lastPublish = 0L
  private val watchdog = object : Runnable {
    override fun run() {
      if (SystemClock.elapsedRealtime() - lastPublish > 15000) {
        Log.e(TAG, "heartbeat_timeout")
        commands.add("error")
        stopSelf()
      } else handler.postDelayed(this, 5000)
    }
  }

  override fun onCreate() {
    super.onCreate()
    instance = this
    commands.clear()
    val manager = getSystemService(NotificationManager::class.java)
    if (Build.VERSION.SDK_INT >= 26) manager.createNotificationChannel(NotificationChannel(CHANNEL, "RunPen 모의 주행", NotificationManager.IMPORTANCE_LOW))
    lastPublish = SystemClock.elapsedRealtime()
    if (Build.VERSION.SDK_INT >= 34) startForeground(ID, notification(), ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
    else startForeground(ID, notification())
    voice = GuidanceFeedback(this)
    handler.postDelayed(watchdog, 5000)
    Log.i(TAG, "service_created")
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val action = intent?.action
    val tokenPresent = intent?.hasExtra("token")
    Log.i(TAG, "service_command action=$action tokenPresent=$tokenPresent")
    // A start request can arrive after onCreate; satisfy its foreground requirement here too.
    if (Build.VERSION.SDK_INT >= 34) startForeground(ID, notification(), ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
    else startForeground(ID, notification())
    if (action == "pause" || action == "stop") {
      silence()
      commands.add(action)
      handler.postDelayed({ if (instance === this) stopSelf() }, 2500)
      return START_NOT_STICKY
    }
    val token = intent?.getStringExtra("token")
    if (token == null) { stopSelf(); return START_NOT_STICKY }
    if (activeToken == null) {
      activeToken = token
      val data = Arguments.createMap().apply { putString("token", token) }
      startTask(HeadlessJsTaskConfig("runpen-guidance-simulation", data, 0, true))
    }
    return START_NOT_STICKY
  }

  fun nextTick(token: String, promise: Promise) {
    // Invoked on the main queue, serialized with onDestroy so no wait is lost.
    if (instance !== this || token != activeToken) {
      promise.resolve(false)
      return
    }
    pendingTick?.resolve(false)
    pendingTick = promise
    handler.postDelayed({
      if (pendingTick === promise) {
        pendingTick = null
        promise.resolve(instance === this && token == activeToken)
      }
    }, 250)
  }

  fun feedback(id: String, text: String, vibrate: Boolean) { if (instance === this) voice.feedback(id, text, vibrate) }
  fun silence() { voice.silence() }
  fun selectVoice(value: String) { if (::voice.isInitialized) voice.selectVoice(value) }
  fun publish(text: String, diagnostic: String) {
    handler.post {
      if (instance !== this) return@post
      lastPublish = SystemClock.elapsedRealtime()
      if (notificationText != text) {
        notificationText = text
        getSystemService(NotificationManager::class.java).notify(ID, notification())
      }
      val state = diagnostic.substringBefore('|')
      if (state != lastState || lastPublish - lastDiagnostic >= 30000) {
        Log.i(TAG, "checkpoint $diagnostic")
        lastState = state; lastDiagnostic = lastPublish
      }
    }
  }
  private fun notification(): Notification {
    val open = packageManager.getLaunchIntentForPackage(packageName)!!.apply { flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP }
    val content = PendingIntent.getActivity(this, 410, open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    fun action(name: String, code: Int) = PendingIntent.getService(this, code, Intent(this, GuidanceService::class.java).setAction(name), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    val builder = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(this, CHANNEL) else @Suppress("DEPRECATION") Notification.Builder(this)
    return builder.setSmallIcon(android.R.drawable.ic_media_play).setContentTitle("RunPen · 모의 주행")
      .setContentText(notificationText).setContentIntent(content).setOngoing(true).setOnlyAlertOnce(true)
      .setVisibility(Notification.VISIBILITY_PUBLIC)
      .addAction(Notification.Action.Builder(null, "일시정지", action("pause", 411)).build())
      .addAction(Notification.Action.Builder(null, "시험 종료", action("stop", 412)).build()).build()
  }
  override fun onTaskRemoved(rootIntent: Intent?) { stopSelf(); super.onTaskRemoved(rootIntent) }
  override fun onDestroy() {
    handler.removeCallbacksAndMessages(null)
    pendingTick?.resolve(false); pendingTick = null
    voice.shutdown()
    if (instance === this) instance = null
    stopForeground(STOP_FOREGROUND_REMOVE)
    Log.i(TAG, "service_destroyed voice=${voice.status()}")
    super.onDestroy()
  }
  companion object {
    const val TAG = "RunPenGuidance"
    const val CHANNEL = "runpen-guidance-simulation"
    const val ID = 7410
    @Volatile var instance: GuidanceService? = null
    private val commands = ConcurrentLinkedQueue<String>()
    fun drainCommands(): List<String> { val result = mutableListOf<String>(); while (true) { result.add(commands.poll() ?: break) }; return result }
    fun status(): Map<String, Any> = instance?.let { it.voice.status() + mapOf("running" to true) }
      ?: mapOf("running" to false, "voiceReady" to false, "voiceError" to "", "utterances" to 0, "spoken" to 0, "vibrations" to 0)
  }
}
