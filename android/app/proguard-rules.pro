# Preserve line numbers, annotations, and metadata for R8 mapping.txt & reflection
-keepattributes SourceFile,LineNumberTable,*Annotation*,Signature,InnerClasses,EnclosingMethod,JavascriptInterface
-renamesourcefileattribute SourceFile

# WebView JavascriptInterface bridges (Capacitor MessageHandler + Clickapp HostBridge & JsBridge)
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
-keep class com.yesolve.click.MainActivity$HostBridge { *; }
-keep class com.yesolve.click.OmniClickAccessibilityService$JsBridge { *; }

# Clickapp Android components & custom Capacitor plugins
-keep class com.yesolve.click.MainActivity { *; }
-keep class com.yesolve.click.OmniClickAccessibilityService { *; }
-keep class com.yesolve.click.FilePickerActivity { *; }
-keep class com.yesolve.click.FileSaveActivity { *; }
-keep class com.yesolve.click.StartupAdPlugin { *; }
-keep class com.yesolve.click.SafeAreaPlugin { *; }

# Capacitor core, annotations, plugins, and Cordova compatibility
-keep @com.getcapacitor.annotation.CapacitorPlugin class * { *; }
-keep class * extends com.getcapacitor.Plugin { *; }
-keep class com.getcapacitor.annotation.** { *; }
-keep class com.getcapacitor.PluginMethod { *; }
-keep class com.getcapacitor.MessageHandler { *; }
-keep class com.getcapacitor.BridgeActivity { *; }
-keep class com.getcapacitor.** { *; }
-keep class com.capacitorjs.plugins.** { *; }
-keep class org.apache.cordova.** { *; }

# AndroidX WebKit (WebViewAssetLoader used by OmniClickAccessibilityService)
-keep class androidx.webkit.** { *; }

# Google Mobile Ads (AdMob)
-keep class com.google.android.gms.ads.** { *; }
-keep class com.google.ads.** { *; }

# AndroidX Room / WorkManager / Startup (R8 fullMode reflection keep rules for AdMob & WorkManager)
-keep class * extends androidx.room.RoomDatabase { <init>(); *; }
-keep class androidx.room.** { *; }
-keep class androidx.work.** { *; }
-keep class * implements androidx.startup.Initializer { <init>(); *; }
-keep @androidx.annotation.Keep class * { *; }
