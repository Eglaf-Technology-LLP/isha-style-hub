import FirebaseCore
import UIKit

@main
class AppDelegate: UIResponder, UIApplicationDelegate {
  func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    // Push notifications (React Native Firebase): reads
    // GoogleService-Info.plist. Has to run before React Native starts.
    FirebaseApp.configure()
    return true
  }
}
