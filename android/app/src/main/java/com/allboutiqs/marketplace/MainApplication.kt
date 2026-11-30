package com.allboutiqs.marketplace

import android.app.Application
import android.app.NotificationChannel
import android.app.NotificationManager
import android.os.Build
import com.facebook.react.PackageList
import com.facebook.react.ReactApplication
import com.facebook.react.ReactHost
import com.facebook.react.ReactNativeApplicationEntryPoint.loadReactNative
import com.facebook.react.defaults.DefaultReactHost.getDefaultReactHost

class MainApplication : Application(), ReactApplication {

  override val reactHost: ReactHost by lazy {
    getDefaultReactHost(
      context = applicationContext,
      packageList =
        PackageList(this).packages.apply {
          // Packages that cannot be autolinked yet can be added manually here, for example:
          // add(MyReactNativePackage())
        },
    )
  }

  override fun onCreate() {
    super.onCreate()
    createNotificationChannels()
    loadReactNative(this)
  }

  // Push notifications arrive on this channel (firebase.json
  // messaging_android_notification_channel_id, and send-push sets it too).
  // Android 8+ lists it under App info > Notifications as "Order updates".
  private fun createNotificationChannels() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val channel =
      NotificationChannel(
        "order_updates",
        "Order updates",
        NotificationManager.IMPORTANCE_HIGH,
      ).apply {
        description = "Order placed, confirmed, shipped and delivered, and refunds"
      }
    getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
  }
}
