package expo.modules.guidance

import android.content.Intent
import android.content.ClipData
import android.net.Uri
import androidx.core.content.FileProvider
import java.io.File
import android.os.Build
import android.os.SystemClock
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class GuidanceModule : Module() {
  private var liveFeedback: GuidanceFeedback? = null
  override fun definition() = ModuleDefinition {
    Name("RunPenGuidance")
    AsyncFunction("start") { token: String ->
      val context = appContext.reactContext ?: error("앱 실행 환경을 확인할 수 없어요.")
      check(appContext.currentActivity != null) { "앱 화면에서 모의 주행을 시작해 주세요." }
      val intent = Intent(context, GuidanceService::class.java).putExtra("token", token)
      if (Build.VERSION.SDK_INT >= 26) context.startForegroundService(intent) else context.startService(intent)
      Unit
    }
    AsyncFunction("shareKakaoImage") { uri: String ->
      val context = appContext.reactContext ?: error("앱 실행 환경을 확인할 수 없어요.")
      val activity = appContext.currentActivity ?: error("앱 화면에서 공유해 주세요.")
      val parsed = Uri.parse(uri)
      check(parsed.scheme == "file") { "공유할 이미지를 확인해 주세요." }
      val file = File(parsed.path ?: error("이미지를 확인할 수 없어요.")).canonicalFile
      check(file.path.startsWith(context.cacheDir.canonicalPath + File.separator) && file.extension == "png" && file.isFile) { "공유할 이미지를 확인해 주세요." }
      val content = FileProvider.getUriForFile(context, context.packageName + ".SharingFileProvider", file)
      val intent = Intent(Intent.ACTION_SEND).apply {
        type = "image/png"
        setPackage("com.kakao.talk")
        putExtra(Intent.EXTRA_STREAM, content)
        clipData = ClipData.newRawUri("RunPen", content)
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
      }
      activity.startActivity(intent)
      Unit
    }.runOnQueue(Queues.MAIN)
    Function("stop") {
      appContext.reactContext?.stopService(Intent(appContext.reactContext, GuidanceService::class.java))
    }
    AsyncFunction("nextTick") { token: String, promise: Promise ->
      val service = GuidanceService.instance
      if (service == null) promise.resolve(false) else service.nextTick(token, promise)
    }.runOnQueue(Queues.MAIN)
    Function("clock") { SystemClock.elapsedRealtime().toDouble() }
    Function("commands") { GuidanceService.drainCommands() }
    Function("status") { GuidanceService.status() }
    Function("publish") { text: String, diagnostic: String -> GuidanceService.instance?.publish(text, diagnostic) }
    Function("feedback") { id: String, text: String, vibrate: Boolean -> GuidanceService.instance?.feedback(id, text, vibrate) }
    Function("silence") { GuidanceService.instance?.silence() }
    Function("selectVoice") { value: String ->
      liveFeedback?.selectVoice(value); GuidanceService.instance?.selectVoice(value)
    }
    Function("prepareLive") {
      if (liveFeedback == null) liveFeedback = GuidanceFeedback(appContext.reactContext ?: error("앱 실행 환경을 확인할 수 없어요."))
    }
    Function("feedbackLive") { id: String, text: String, vibrate: Boolean -> liveFeedback?.feedback(id, text, vibrate) }
    Function("finishLive") { liveFeedback?.finish() }
    Function("silenceLive") { liveFeedback?.silence() }
    // A redelivered Expo service can outlive its TaskManager registration.
    // Run after unregister, even when no task exists, to cancel that orphan.
    AsyncFunction("stopLiveLocationService") {
      val context = appContext.reactContext ?: error("앱 실행 환경을 확인할 수 없어요.")
      context.stopService(Intent().setClassName(context.packageName, "expo.modules.location.services.LocationTaskService"))
      Unit
    }.runOnQueue(Queues.MAIN)
    Function("liveStatus") { liveFeedback?.status() ?: mapOf("voiceReady" to false, "voiceError" to "", "utterances" to 0, "spoken" to 0, "vibrations" to 0) }
    OnDestroy { liveFeedback?.shutdown(); liveFeedback = null }
  }
}
