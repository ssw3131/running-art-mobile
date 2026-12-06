package expo.modules.runpenmap

import android.app.Application
import android.content.Context
import android.util.Log
import expo.modules.core.interfaces.ApplicationLifecycleListener
import expo.modules.core.interfaces.Package
import org.maplibre.android.MapLibre
import org.maplibre.android.module.http.HttpRequestUtil

class MapTransportPackage : Package {
    override fun createApplicationLifecycleListeners(context: Context?) = listOf<ApplicationLifecycleListener>(MapTransportLifecycle)
}

internal object MapTransportLifecycle : ApplicationLifecycleListener {
    @Volatile var installed = false
        private set

    override fun onCreate(application: Application) {
        // MapLibre builds its HTTP user agent from the application context at class initialization.
        // Initialize on Android's main thread before React can create a map or restore consent.
        try {
            MapLibre.getInstance(application)
            HttpRequestUtil.setOkHttpClient(MapTransport.calls)
            installed = true
        } catch (error: RuntimeException) {
            Log.w("RunPenMap", "Online map transport unavailable", error)
        } catch (error: LinkageError) {
            Log.w("RunPenMap", "Online map SDK unavailable", error)
        }
    }
}
