# Add project specific ProGuard rules here.
# By default, the flags in this file are appended to flags specified
# in /usr/local/Cellar/android-sdk/24.3.3/tools/proguard/proguard-android.txt
# You can edit the include path and order by changing the proguardFiles
# directive in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# Add any project specific keep options here:

# Razorpay (react-native-razorpay README)
-keepattributes *Annotation*
-dontwarn com.razorpay.**
-keep class com.razorpay.** {*;}
-optimizations !method/inlining/
-keepclasseswithmembers class * {
  public void onPayment*(...);
}
# Razorpay checkout runs in a WebView that calls back into Java (Razorpay Android docs)
-keepattributes JavascriptInterface
-keepclassmembers class * {
  @android.webkit.JavascriptInterface <methods>;
}

# react-native-html-to-pdf (Print / Save as PDF) counts the pages with
# PdfBox-Android, which can read JPEG 2000 pictures through an optional
# library (com.gemalto.jp2) that isn't included. Our own PDFs (invoices,
# credit notes) never have one, so R8 may leave it out (its
# missing_rules.txt). PdfBox's own keep rules come with its AAR.
-dontwarn com.gemalto.jp2.**
