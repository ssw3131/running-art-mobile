package expo.modules.runpenmap

import java.io.IOException
import okhttp3.Request
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test

class MapTransportTest {
    @Test fun requestsOnlyReachServerInTheirOriginalConsentInterval() {
        MockWebServer().use { server ->
            server.enqueue(MockResponse().setBody("map"))
            val url = server.url("/tile")
            fun tile() = MapTransport.calls.newCall(Request.Builder().url(url).build())
            MapTransport.setAllowed(false)
            val before = tile()
            assertThrows(IOException::class.java) { tile().execute().close() }
            MapTransport.setAllowed(true)
            assertThrows(IOException::class.java) { before.execute().close() }
            assertEquals(0, server.requestCount)
            tile().execute().use { assertEquals(200, it.code) }
            val queued = tile()
            MapTransport.setAllowed(false)
            assertThrows(IOException::class.java) { tile().execute().close() }
            MapTransport.setAllowed(true)
            assertThrows(IOException::class.java) { queued.execute().close() }
            assertEquals(1, server.requestCount)
            MapTransport.setAllowed(false)
        }
    }
}
