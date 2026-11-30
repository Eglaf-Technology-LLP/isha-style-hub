package com.allboutiqs.marketplace

import android.Manifest
import android.app.Notification
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import com.google.firebase.messaging.RemoteMessage
import io.invertase.firebase.messaging.ReactNativeFirebaseMessagingService

// Push notifications while the app is open.
//
// With the app in the background or closed, Firebase shows a push itself
// (channel order_updates, the white AB icon and maroon from firebase.json /
// AndroidManifest). With the app open it shows nothing and calls
// onMessageReceived instead, so this shows the same banner on the same
// channel. Tapping it opens the app with the push's own extras
// (google.message_id, notification_id, link_url), as Firebase's banner does,
// so React Native Firebase reports it as opened and the app opens the order
// and marks the notice read (src/navigation.tsx pushUrl).
//
// React Native Firebase's receiver still hands every push to JS (onMessage:
// the bell and orders refresh). The rest of its service (new token, etc.)
// is inherited unchanged; AndroidManifest.xml swaps its service for this one.
class PushMessagingService : ReactNativeFirebaseMessagingService() {

  override fun onMessageReceived(remoteMessage: RemoteMessage) {
    super.onMessageReceived(remoteMessage)
    // Data-only messages have no banner (send-push always sends one).
    val n = remoteMessage.notification ?: return
    if (Build.VERSION.SDK_INT >= 33 &&
      checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) !=
        PackageManager.PERMISSION_GRANTED
    ) {
      return
    }
    val launch = packageManager.getLaunchIntentForPackage(packageName) ?: return
    launch.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP)
    // React Native Firebase finds the push it stored by google.message_id
    // (its onNewIntent / getInitialNotification); the data rides along too.
    launch.putExtra("google.message_id", remoteMessage.messageId)
    for ((key, value) in remoteMessage.data) launch.putExtra(key, value)
    val id = (remoteMessage.messageId ?: System.currentTimeMillis().toString()).hashCode()
    val tap =
      PendingIntent.getActivity(
        this,
        id,
        launch,
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
      )
    val notification =
      builder(n.channelId ?: CHANNEL_ID)
        .setSmallIcon(R.drawable.ic_notification)
        .setColor(getColor(R.color.maroon))
        .setContentTitle(n.title)
        .setContentText(n.body)
        .setStyle(Notification.BigTextStyle().bigText(n.body))
        .setAutoCancel(true)
        .setContentIntent(tap)
        .build()
    try {
      getSystemService(NotificationManager::class.java).notify(id, notification)
    } catch (e: SecurityException) {
      // Notifications turned off for the app: nothing to show.
    }
  }

  // Android 8+ takes the channel (heads-up, sound: IMPORTANCE_HIGH, created
  // in MainApplication.kt); older versions take the priority and defaults.
  @Suppress("DEPRECATION")
  private fun builder(channel: String): Notification.Builder =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      Notification.Builder(this, channel)
    } else {
      Notification.Builder(this)
        .setPriority(Notification.PRIORITY_HIGH)
        .setDefaults(Notification.DEFAULT_ALL)
    }

  companion object {
    private const val CHANNEL_ID = "order_updates"
  }
}
