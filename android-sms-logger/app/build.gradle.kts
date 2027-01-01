plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "lk.seranex.smslogger"
    compileSdk = 36

    defaultConfig {
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = "1.0"
    }

    flavorDimensions += "owner"
    productFlavors {
        create("chithila") {
            dimension = "owner"
            applicationId = "lk.seranex.smslogger.chithila"
            resValue("string", "app_name", "Sera SMS (Chithila - HNB)")
            buildConfigField("String", "DEFAULT_PROFILE", "\"CHITHILA\"")
        }
        create("dad") {
            dimension = "owner"
            applicationId = "lk.seranex.smslogger.dad"
            resValue("string", "app_name", "Sera SMS (Dad - RDB)")
            buildConfigField("String", "DEFAULT_PROFILE", "\"DAD\"")
        }
    }

    buildFeatures {
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
}
