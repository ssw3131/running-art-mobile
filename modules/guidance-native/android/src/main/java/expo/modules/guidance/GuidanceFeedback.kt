package expo.modules.guidance

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaPlayer
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.VibrationEffect
import android.os.Vibrator
import android.util.Log

// Both GPS and the simulation service use the same bundled, offline recordings.
class GuidanceFeedback(private val context: Context) {
  private val handler = Handler(Looper.getMainLooper())
  private val audio = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
  private var player: MediaPlayer? = null
  private var closed = false
  private var completing = false
  @Volatile private var voiceGender = "female"
  private var focusRequest: AudioFocusRequest? = null
  @Volatile private var error = ""
  @Volatile private var spoken = 0
  @Volatile private var utterances = 0
  @Volatile private var vibrations = 0
  private val attributes = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build()
  private val focusListener = AudioManager.OnAudioFocusChangeListener { change ->
    if (change == AudioManager.AUDIOFOCUS_LOSS || change == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) handler.post { stopPlayer() }
  }

  private fun clip(text: String): Int? {
    val pair = when (text) {
      "잠시 후 좌회전하세요." -> R.raw.runpen_voice_left to R.raw.runpen_voice_male_left
      "잠시 후 우회전하세요." -> R.raw.runpen_voice_right to R.raw.runpen_voice_male_right
      "잠시 후 뒤로 돌아가세요." -> R.raw.runpen_voice_uturn to R.raw.runpen_voice_male_uturn
      "다음 안내까지 직진하세요." -> R.raw.runpen_voice_straight_short to R.raw.runpen_voice_male_straight_short
      "200미터 직진하세요." -> R.raw.runpen_voice_straight_200 to R.raw.runpen_voice_male_straight_200
      "200미터 더 직진하세요." -> R.raw.runpen_voice_straight_more to R.raw.runpen_voice_male_straight_more
      "코스를 벗어났어요. 화면에서 돌아가는 경로를 확인해 주세요." -> R.raw.runpen_voice_off_route to R.raw.runpen_voice_male_off_route
      "코스로 돌아왔어요. 남은 코스를 이어가세요." -> R.raw.runpen_voice_returned to R.raw.runpen_voice_male_returned
      "코스를 완주했어요. 축하합니다!" -> R.raw.runpen_voice_arrival to R.raw.runpen_voice_male_arrival
      else -> return null
    }
    return if (voiceGender == "male") pair.second else pair.first
  }
  fun selectVoice(value: String) { handler.post {
    val next = if (value == "male") "male" else "female"
    if (voiceGender != next) { stopPlayer(); voiceGender = next; error = "" }
  } }
  @Suppress("DEPRECATION")
  private fun requestFocus(): Boolean {
    return if (Build.VERSION.SDK_INT >= 26) {
      val request = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK).setAudioAttributes(attributes).setOnAudioFocusChangeListener(focusListener, handler).build()
      focusRequest = request
      audio.requestAudioFocus(request) == AudioManager.AUDIOFOCUS_REQUEST_GRANTED
    } else audio.requestAudioFocus(focusListener, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK) == AudioManager.AUDIOFOCUS_REQUEST_GRANTED
  }
  @Suppress("DEPRECATION")
  private fun stopPlayer() {
    player?.release(); player = null; completing = false
    if (Build.VERSION.SDK_INT >= 26) focusRequest?.let { audio.abandonAudioFocusRequest(it) }
    else audio.abandonAudioFocus(focusListener)
    focusRequest = null
  }
  private fun play(id: String, text: String) {
    stopPlayer()
    val resource = clip(text)
    if (resource == null) { error = "녹음 안내를 찾지 못했어요. 화면 안내를 확인해 주세요."; Log.w(TAG, "recording_missing id=$id"); return }
    if (!requestFocus()) { error = "다른 오디오가 재생 중이에요. 화면 안내를 확인해 주세요."; stopPlayer(); return }
    try {
      val next = MediaPlayer()
      player = next
      completing = text == "코스를 완주했어요. 축하합니다!"
      next.setAudioAttributes(attributes)
      context.resources.openRawResourceFd(resource).use { source -> next.setDataSource(source.fileDescriptor, source.startOffset, source.length) }
      next.setOnPreparedListener {
        if (!closed && player === it) { utterances++; error = ""; it.start(); Log.i(TAG, "recording_start id=$id voice=$voiceGender") }
      }
      next.setOnCompletionListener { if (player === it) { spoken++; Log.i(TAG, "recording_done id=$id"); stopPlayer() } }
      next.setOnErrorListener { mp, _, _ -> if (player === mp) { error = "음성을 재생하지 못했어요. 화면 안내를 확인해 주세요."; stopPlayer() }; true }
      next.prepareAsync()
    } catch (e: Exception) { error = "음성을 재생하지 못했어요. 화면 안내를 확인해 주세요."; stopPlayer(); Log.e(TAG, "recording_error id=$id", e) }
  }
  fun feedback(id: String, text: String, vibrate: Boolean) {
    handler.post {
      if (closed) return@post
      if (text.isNotBlank()) play(id, text)
      if (vibrate) {
        val vibrator = context.getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
        if (Build.VERSION.SDK_INT >= 26) vibrator.vibrate(VibrationEffect.createWaveform(longArrayOf(0, 180, 120, 180), -1))
        else @Suppress("DEPRECATION") vibrator.vibrate(longArrayOf(0, 180, 120, 180), -1)
        vibrations++; Log.i(TAG, "vibration id=$id supported=${vibrator.hasVibrator()}")
      }
    }
  }
  fun silence() { handler.post { stopPlayer(); (context.getSystemService(Context.VIBRATOR_SERVICE) as Vibrator).cancel() } }
  fun finish() { handler.post { if (!completing) stopPlayer() } }
  fun shutdown() { handler.post { closed = true; stopPlayer(); (context.getSystemService(Context.VIBRATOR_SERVICE) as Vibrator).cancel() } }
  fun status(): Map<String, Any> = mapOf("voiceReady" to !closed, "voiceGender" to voiceGender, "voiceError" to error, "utterances" to utterances, "spoken" to spoken, "vibrations" to vibrations)
  companion object { const val TAG = "RunPenGpsGuidance" }
}
