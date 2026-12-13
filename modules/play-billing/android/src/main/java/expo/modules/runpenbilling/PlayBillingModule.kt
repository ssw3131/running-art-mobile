package expo.modules.runpenbilling

import android.os.Handler
import android.os.Looper
import com.android.billingclient.api.*
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class PlayBillingModule : Module() {
  private val main = Handler(Looper.getMainLooper())
  private var client: BillingClient? = null
  private var connecting = false
  private val requests = mutableListOf<Pair<Promise,(BillingClient) -> Unit>>()
  private var checkout: Promise? = null

  private fun reject(p: Promise, code: String) = p.reject(code, "Play Billing: " + code, null)
  private fun withClient(promise: Promise, action: (BillingClient) -> Unit) {
    main.post {
      val context = appContext.reactContext
      if ((!BuildConfig.INTERNAL_TEST && !BuildConfig.PRODUCTION) || context == null) {
        reject(promise, "billing_disabled")
        return@post
      }
      val billing = client ?: BillingClient.newBuilder(context)
        .setListener { result, purchases ->
          val tokens = purchases.orEmpty().map { it.purchaseToken }
          val pending = checkout
          checkout = null
          if (result.responseCode == BillingClient.BillingResponseCode.OK) {
            if (pending != null) pending.resolve(tokens)
            else sendEvent("purchasesUpdated", mapOf("tokens" to tokens))
          } else if (pending != null) {
            reject(pending, if (result.responseCode == BillingClient.BillingResponseCode.USER_CANCELED) "cancelled" else "store_unavailable")
          }
        }
        .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
        .build().also { client = it }
      if (billing.isReady) { action(billing); return@post }
      requests.add(promise to action)
      if (connecting) return@post
      connecting = true
      billing.startConnection(object : BillingClientStateListener {
        override fun onBillingServiceDisconnected() {
          main.post {
            connecting = false
            checkout?.let { reject(it, "store_unavailable") }
            checkout = null
            val waiting = requests.toList()
            requests.clear()
            waiting.forEach { reject(it.first, "store_unavailable") }
          }
        }
        override fun onBillingSetupFinished(result: BillingResult) {
          main.post {
            connecting = false
            val waiting = requests.toList()
            requests.clear()
            waiting.forEach { (p, run) ->
              if (result.responseCode == BillingClient.BillingResponseCode.OK) run(billing) else reject(p, "store_unavailable")
            }
          }
        }
      })
    }
  }

  override fun definition() = ModuleDefinition {
    Name("RunPenPlayBilling")
    Constant("production") { BuildConfig.PRODUCTION }
    Constant("internalTest") { BuildConfig.INTERNAL_TEST }
    Events("purchasesUpdated")
    AsyncFunction("owned") { account: String, promise: Promise ->
      withClient(promise) { billing ->
        val params = QueryPurchasesParams.newBuilder().setProductType(BillingClient.ProductType.INAPP).build()
        billing.queryPurchasesAsync(params) { result, owned ->
          if (result.responseCode == BillingClient.BillingResponseCode.OK) {
            promise.resolve(owned.filter { it.accountIdentifiers?.obfuscatedAccountId == account }.map { it.purchaseToken })
          }
          else reject(promise,"store_unavailable")
        }
      }
    }
    AsyncFunction("prices") { products: List<String>, promise: Promise ->
      withClient(promise) { billing ->
        val items = products.map { id ->
          QueryProductDetailsParams.Product.newBuilder()
            .setProductId(id).setProductType(BillingClient.ProductType.INAPP).build()
        }
        billing.queryProductDetailsAsync(QueryProductDetailsParams.newBuilder().setProductList(items).build()) { result, details ->
          if (result.responseCode != BillingClient.BillingResponseCode.OK) {
            reject(promise, "store_unavailable")
          } else {
            val prices = mutableMapOf<String, Int>()
            for (item in details.productDetailsList) {
              val offer = item.oneTimePurchaseOfferDetailsList?.singleOrNull { it.priceCurrencyCode == "KRW" } ?: continue
              val micros = offer.priceAmountMicros
              if (micros > 0 && micros % 1000000L == 0L && micros / 1000000L <= Int.MAX_VALUE) {
                prices[item.productId] = (micros / 1000000L).toInt()
              }
            }
            promise.resolve(prices)
          }
        }
      }
    }
    AsyncFunction("buy") { product: String, account: String, priceKrw: Int, promise: Promise ->
      withClient(promise) { billing ->
        val item = QueryProductDetailsParams.Product.newBuilder()
          .setProductId(product).setProductType(BillingClient.ProductType.INAPP).build()
        val params = QueryProductDetailsParams.newBuilder().setProductList(listOf(item)).build()
        billing.queryProductDetailsAsync(params) { result, details ->
          main.post {
            val selected = details.productDetailsList.singleOrNull { it.productId == product }
            val offer = selected?.oneTimePurchaseOfferDetailsList?.singleOrNull {
              it.priceCurrencyCode == "KRW" && it.priceAmountMicros == priceKrw.toLong() * 1000000
            }
            val activity = appContext.currentActivity
            if (result.responseCode != BillingClient.BillingResponseCode.OK || selected == null || offer == null || activity == null || checkout != null) {
              reject(promise, "product_unavailable")
              return@post
            }
            val detail = BillingFlowParams.ProductDetailsParams.newBuilder().setProductDetails(selected)
            offer.offerToken?.let { detail.setOfferToken(it) }
            val flow = BillingFlowParams.newBuilder().setObfuscatedAccountId(account)
              .setProductDetailsParamsList(listOf(detail.build())).build()
            checkout = promise
            val launched = billing.launchBillingFlow(activity,flow)
            if (launched.responseCode != BillingClient.BillingResponseCode.OK) {
              checkout = null
              reject(promise, "store_unavailable")
            }
          }
        }
      }
    }
    OnDestroy {
      main.post {
        requests.forEach { reject(it.first,"store_unavailable") }
        requests.clear()
        checkout?.let { reject(it,"store_unavailable") }
        checkout = null
        client?.endConnection()
        client = null
      }
    }
  }
}
