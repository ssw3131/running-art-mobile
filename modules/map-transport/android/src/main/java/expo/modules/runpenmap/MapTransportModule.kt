package expo.modules.runpenmap

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.IOException
import okhttp3.Call
import okhttp3.Interceptor
import okhttp3.OkHttpClient
import org.maplibre.android.module.http.HttpRequestUtil

// MapLibre fetches sprites, glyphs and tiles itself, including for off-screen snapshots.
internal object MapTransport {
    private class Permit
    @Volatile private var active: Permit? = null
    private val checkPermit = Interceptor { chain ->
        val permit = chain.request().tag(Permit::class.java)
        if (permit == null || permit !== active) throw IOException("Map transfer disabled")
        chain.proceed(chain.request())
    }
    private val client = OkHttpClient.Builder()
        .addInterceptor(checkPermit) // Before opening a connection
        .addNetworkInterceptor(checkPermit) // Also check redirects and retries
        .build()
    val calls = Call.Factory { request ->
        client.newCall(request.newBuilder().tag(Permit::class.java, active).build())
    }
    @Synchronized fun setAllowed(allowed: Boolean) {
        active = null
        client.dispatcher.cancelAll()
        if (allowed) active = Permit()
    }
}

class MapTransportModule : Module() {
    override fun definition() = ModuleDefinition {
        Name("RunPenMapTransport")
        OnCreate {
            MapTransport.setAllowed(false)
            HttpRequestUtil.setOkHttpClient(MapTransport.calls)
        }
        Function("setAllowed") { allowed: Boolean -> MapTransport.setAllowed(allowed) }
        OnDestroy { MapTransport.setAllowed(false) }
    }
}
