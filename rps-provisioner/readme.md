# 🤖 RPS Auto-Provisioner

This repository contains the Expo / React Native codebase for the **RPS Modem Auto-Provisioner** app. 
This internal tool is designed for field technicians and warehouse staff to instantly register new ISP modems into the inventory, automatically connect to their default Wi-Fi, and inject PPPoE credentials directly into the router's admin panel—all without manual typing.

---

## 🧠 Codebase Architecture & Walkthrough

### 1. The Configuration (app.json)
The `app.json` file configures the strict native Android capabilities required for this tool to function:
- **Hardware Permissions:** Requests `ACCESS_FINE_LOCATION` and `CAMERA`. Location is strictly required by modern Android OS to allow programmatic Wi-Fi connections.
- **Native Plugins:** Integrates `react-native-wifi-reborn` to allow the app to forcefully hop onto the modem's SSID, and `expo-camera` for the hardware scanner.
- **Cleartext Traffic:** Uses `expo-build-properties` to enable `usesCleartextTraffic`. This is crucial because the app must communicate with the raw, unencrypted router gateway (`http://192.168.254.254`).

### 2. The Core Engine (App.tsx)
The entire provisioning workflow is handled by a robust state machine inside `App.tsx`:

* **Phase 1: Optical Character Recognition (OCR):** Uses `@react-native-ml-kit/text-recognition` to parse the camera feed, intelligently extracting the SSID, Wi-Fi Password, MAC Address, and PON S/N directly from the router's hardware sticker.
* **Phase 2: Instant Registration:** Sends the extracted hardware data directly to the Client Registration API. The system creates the subscription and assigns the hardware in one atomic operation, eliminating the need for a pre-encoded modem inventory.
* **Phase 3: The Wi-Fi Hop:** Uses `WifiManager` to disconnect from the current network and bind directly to the newly scanned modem's default Wi-Fi network.
* **Phase 4: The Ghost Injector (WebView):** Opens a hidden browser pointing to the router's admin page. It injects a highly specialized JavaScript script (`getInjectionScript()`) that bypasses the router's Vue.js virtual DOM using native input events, logs in, configures the WAN for PPPoE, enables remote web access, securely randomizes the LAN IP/Subnet to prevent IP conflicts, and triggers a router reboot.

---

## 🚀 Deployment & Compilation Guide

Because this app relies heavily on custom native modules (Wi-Fi manipulation and ML Kit), it **cannot** be run in the standard "Expo Go" development app. It must be compiled into a standalone `.apk`.

### Step 1: Pre-Build Setup
Ensure you have Node.js, Java JDK 17, and Android Studio installed on your machine.

    npm install
    npm install -g eas-cli

### Step 2: Native Android Compilation
We compile the APK locally on your machine to bypass Expo's cloud queues.

**Using EAS Local Builder:**

    eas build -p android --profile preview --local

**Using Native Gradle (Alternative Windows Workaround):**
If EAS Local fails due to platform restrictions, you can eject the Android folder and compile natively:

    npx expo prebuild --platform android --clean
    cd android
    .\gradlew assembleRelease

### Step 3: Distribution
Once the build completes, an `app-release.apk` file will be generated. Transfer this file directly to your warehouse staff's Android devices and install it.

---

## 🌟 About the Creator

<div align="center">
  <h3><b>Lorenzo Pallanan</b> <br> <i>(A.k.a <b>Arta</b>)</i></h3>
  <p><i>"Bridging the gap between software engineering and network infrastructure."</i></p>
</div>

Greetings! I am the lead architect and full-stack developer behind the **RPS Management System**. 

My journey in technology has always been driven by a deep fascination with how things connect—both in code and in the physical world. Managing an Internet Service Provider (ISP) comes with a unique, highly demanding set of challenges: from tracking real-time bandwidth telemetry and managing PPPoE secrets, to automating physical billing and diagnosing line cuts. I built this ecosystem from the ground up to solve those exact problems.

With a deep-rooted passion for **Network Automation, High-Performance Systems, and UI/UX Design**, I designed RPS to be more than just a management tool. It is a comprehensive, multi-platform ecosystem that empowers field technicians, linemen, and HQ administrators to operate in perfect sync, no matter where they are.

**🛠️ Core Technologies & Specialties:**
* **Mobile & Desktop Environments:** React Native, Expo, Electron, and Progressive Web Apps (PWAs).
* **Backend & Real-Time APIs:** Node.js, Express, WebSockets (Socket.io), and PostgreSQL.
* **Networking & ISP Architecture:** MikroTik RouterOS API, Automated Hardware Provisioning (XPON/GPON), and Live Traffic Telemetry.
* **Cloud & Security Infrastructure:** Automated Let's Encrypt SSL Deployments, IIS Reverse Proxying, and Push Notification Systems (APNs & FCM).

**My Philosophy:** 
> *"Code should be as clean, fast, and reliable as the fiber optic networks it manages."*

Let's keep pushing the boundaries of what's possible! 🚀✨

---
*Built with ❤️ by Arta*