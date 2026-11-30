// Fonts bundled into the Android and iOS apps (run `npx react-native-asset`
// after adding one).
module.exports = {
  assets: ['./assets/fonts/'],
  // Push notifications are Android-only for now. iOS waits for the APNs key,
  // the Podfile (static frameworks) and FirebaseApp.configure() in
  // AppDelegate; until then the Firebase pods stay out of the iOS build so
  // it builds exactly as before. Remove these two entries in the iOS step
  // (and PUSH_PLATFORMS in src/lib/push.ts).
  dependencies: {
    '@react-native-firebase/app': { platforms: { ios: null } },
    '@react-native-firebase/messaging': { platforms: { ios: null } },
  },
};
