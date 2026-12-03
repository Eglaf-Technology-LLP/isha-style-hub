// Firebase iOS SDK 12 stand-ins for three Firebase 13 functions that React
// Native Firebase 27's messaging calls (the opt-in "installation ID"
// registration, which this app doesn't use: it uses the FCM token).
//
// Why: Xcode on the build Mac is 26.0.1, and Firebase 12.12+ / 13 need Xcode
// 26.2 (Swift 6.2.3), so the Podfile pins Firebase 12.10.0. Firebase 12 has
// no isInstallationIdEnabled / registerWithCompletion: /
// unregisterWithCompletion:, so RNFBMessaging wouldn't compile, and its
// start-up constants would crash on the missing isInstallationIdEnabled.
//
// The Podfile force-includes this header into the RNFBMessaging pod only
// while Firebase 12 is pinned. It declares the three functions, and adds
// them to FIRMessaging at load if they're missing: installation ID off,
// register / unregister fail with an error. Firebase 13 has the real ones
// (class_addMethod never replaces a method).
//
// Remove this file and the Podfile lines that name it once Xcode is 26.2+.

#ifdef __OBJC__

#import <Foundation/Foundation.h>
#import <FirebaseMessaging/FirebaseMessaging.h>
#import <objc/runtime.h>

NS_ASSUME_NONNULL_BEGIN

@interface FIRMessaging (AllBoutiqsFirebase12Compat)
@property(nonatomic, readonly, getter=isInstallationIdEnabled) BOOL installationIdEnabled;
- (void)registerWithCompletion:(void (^)(NSError *_Nullable error))completion;
- (void)unregisterWithCompletion:(void (^)(NSError *_Nullable error))completion;
@end

// Firebase 13's two new FIRMessagingDelegate callbacks, which RNFBMessaging
// passes on to the app's previous delegate (only if it has them). ARC only
// looks for them in the protocol, so within RNFBMessaging the name
// FIRMessagingDelegate means Firebase 12's protocol plus these two.
// Firebase 12 never calls them.
@protocol AllBoutiqsFIRMessagingDelegate <FIRMessagingDelegate>
@optional
- (void)messaging:(FIRMessaging *)messaging
    didReceiveRegistration:(nullable NSString *)installationId;
- (void)messaging:(FIRMessaging *)messaging didUnregister:(NSString *)installationId;
@end
#define FIRMessagingDelegate AllBoutiqsFIRMessagingDelegate

NS_ASSUME_NONNULL_END

// One copy per RNFBMessaging source file (static); each is harmless after
// the first.
__attribute__((constructor)) static void AllBoutiqsAddFirebase12MessagingFallbacks(void) {
  Class cls = NSClassFromString(@"FIRMessaging");
  if (cls == Nil) {
    return;
  }
  class_addMethod(cls, @selector(isInstallationIdEnabled),
                  imp_implementationWithBlock(^BOOL(__unused id messaging) {
                    return NO;
                  }),
                  "B@:");
  id unavailable = ^(__unused id messaging, void (^_Nullable completion)(NSError *_Nullable)) {
    if (completion) {
      completion([NSError
          errorWithDomain:@"AllBoutiqsFirebase12Compat"
                     code:1
                 userInfo:@{
                   NSLocalizedDescriptionKey :
                       @"Installation ID registration needs Firebase iOS SDK 13 (Xcode 26.2+)."
                 }]);
    }
  };
  class_addMethod(cls, @selector(registerWithCompletion:),
                  imp_implementationWithBlock(unavailable), "v@:@?");
  class_addMethod(cls, @selector(unregisterWithCompletion:),
                  imp_implementationWithBlock(unavailable), "v@:@?");
}

#endif
