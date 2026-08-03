# 📱 RPS Mobile Control Center

This repository contains the Expo / React Native codebase for the RPS Management Mobile App. 
The app is deployed using a **Dual-Architecture Strategy**:
- **iOS:** Progressive Web App (PWA) hosted via IIS on a Custom Domain (Bypasses Apple App Store & Developer Fees).
- **Android:** Standalone `.apk` file (Built locally via EAS or Native Gradle).

---




===========================================================================================================
## 💻 1. Setting up a New PC (Prerequisites)
===========================================================================================================

If you are moving this project to a new computer, you **must** install the following tools to compile the app successfully:

1. **Node.js & npm:** Install the latest LTS version from nodejs.org.
2. **EAS CLI:** Install Expo's build tool globally by running:
   ```bash
   npm install -g eas-cli
   ```
3. **Java Development Kit (JDK 17):** 
   - Android Gradle strictly requires **Java 17**. Do not use Java 25 or newer, or the build will fail with `Unsupported class file major version 69`.
   - Download Eclipse Temurin JDK 17.
   - *Crucial:* During installation, ensure you select **"Set JAVA_HOME variable"**.
4. **Android Studio:** 
   - Download and install Android Studio.
   - Run it once to ensure the Android SDKs are downloaded to `C:\Users\<YourUser>\AppData\Local\Android\Sdk`.

---


===========================================================================================================
## 🔐 2. Project Configuration
===========================================================================================================

Before building, ensure the following security and routing configurations are in place:

1. **Firebase Push Notifications (Android):**
   Ensure the `google-services.json` file (downloaded from your Firebase Console) is placed in the root of the `isp-mobile` directory. `app.json` looks for this file to compile Firebase Cloud Messaging.
2. **Smart API Routing:**
   Because we now utilize a certified custom domain, both the Android APK and iOS PWA securely communicate over strict HTTPS. 
   *(If the domain changes, update `API_URL` in your `.env` or config file).*
3. **Inventory-less Flow:**
   The app no longer fetches "Available Modems." Technicians must scan or manually enter the MAC Address and Serial Number during the registration phase.

---




===========================================================================================================
## 🍏 3. Deploying the iOS PWA (IIS & Custom Domain)
===========================================================================================================

Because Apple's App Store imposes strict limitations, high developer fees, and long review times, we bypass it entirely by deploying the iOS version as a **Progressive Web App (PWA)**. Instead of GitHub Pages, we deploy the PWA to an **IIS Server** using a purchased, certified custom domain. This prevents SSL certificate conflicts and provides a highly professional URL for the field staff.

### ⚙️ Step 1: API Configuration & Smart Routing
Before deploying, ensure your app is configured to use HTTPS when running on the web. We use React Native's `Platform.OS` to dynamically switch APIs to avoid mixed-content errors:
```typescript
// Example from your API config
const API_URL = 'https://www.rps-mgmtools.online:16908';
```
### ⚙️ Step 1: Export the Web Build
Expo compiles the React Native code into standard HTML, JS, and CSS.
Run: `npx expo export --platform web`
*This will generate a fresh `dist` folder containing your web app.*

### 🏗️ Step 2: Export the Web Build
Expo makes it incredibly easy to compile React Native code into standard HTML, JS, and CSS. Run the following command in your terminal:
```powershell
npx expo export --platform web
```
*This will generate a fresh `dist` folder in your project root containing your compiled web app.*
### 🌐 Step 2: IIS Setup & web.config (Crucial!)
Because Expo Router is a Single Page Application (SPA), IIS will throw a 404 error if you refresh the page unless you set up a URL Rewrite rule.

### 🛡️ Step 3: The GitHub Pages Bypass (Crucial!)
By default, GitHub Pages runs sites through **Jekyll**, a static site generator. Jekyll intentionally ignores any files or folders that start with an underscore (like Expo's core `_expo` folder). If you skip this step, your deployed app will just show a **Blank Screen**.
1. Copy all contents of your `dist` folder to your IIS site directory (e.g., `C:\inetpub\wwwroot\isp-mobile`).
2. Create a file named exactly `web.config` inside that folder and paste this exact code:

To disable Jekyll and serve the raw files:
1. Open your newly generated `dist` folder.
2. Create a completely empty file named exactly: **`.nojekyll`**
```xml
<?xml version="1.0" encoding="UTF-8"?>
<configuration>
  <system.webServer>
    <rewrite>
      <rules>
        <rule name="Expo Router SPA" stopProcessing="true">
          <match url=".*" />
          <conditions logicalGrouping="MatchAll">
            <add input="{REQUEST_FILENAME}" matchType="IsFile" negate="true" />
            <add input="{REQUEST_FILENAME}" matchType="IsDirectory" negate="true" />
          </conditions>
          <action type="Rewrite" url="/" />
        </rule>
      </rules>
    </rewrite>
  </system.webServer>
</configuration>
```

###  Step 4: Certify The Domain
1. Point your purchased domain (e.g., `www.rps-mgmtools.online`) to your server's public IP.
2. Open **Certify The Web**, select your IIS site, and click **Request Certificate**. It will automatically bind the SSL and secure the app.

### 📲 Step 5: Installing on iOS
1. Have your field staff open your new secure domain in **Safari**.
2. Tap the **Share** icon at the bottom of the screen.
3. Scroll down and tap **"Add to Home Screen"**.
4. The app will now appear on their iOS home screen as a standalone, full-screen native app!

---




===========================================================================================================
## 🤖 4. Building the Android APK (Local Build)
===========================================================================================================

We compile the APK locally on your machine to completely bypass Expo's cloud queues and credit limits.

### Step 1: Trigger the Local Build

**For macOS / Linux / Windows (with Docker):**
```bash
eas build -p android --profile preview --local
```
*Note: If Expo asks to use Docker, you can select **Yes** if Docker Desktop is installed, or **No** to use your local Android Studio / Java 17 setup.*

**For Windows (Native / No Docker Workaround):**
Since Expo's local builder officially requires macOS or Linux, Windows users without Docker will get an *Unsupported platform* error. You can bypass this completely by ejecting the raw Android code and compiling it natively with Gradle:

1. **Generate the native Android folder:**
   Run: `npx expo prebuild --platform android`
2. **Navigate and Compile:**
   Run: `cd android`
   Then run: `.\gradlew assembleRelease`
3. **Locate your APK:**
   Your finished, standalone app will be waiting at: 
   `android\app\build\outputs\apk\release\app-release.apk`

### Troubleshooting Android Builds
- **"SDK location not found" error:** 
  If Gradle cannot find the Android SDK, create a file named `local.properties` inside the generated `android/` folder and add this line:
  `sdk.dir=C\:\\Users\\<YourUsername>\\AppData\\Local\\Android\\Sdk`
- **Java Version Conflicts:**
  If Windows refuses to use Java 17, you can force Gradle to use Android Studio's perfectly configured Java by running this before your build:
  ```powershell
  $env:JAVA_HOME="C:\Program Files\Android\Android Studio\jbr"
  ```

### Step 2: Distribute
When the compilation finishes, it will drop an `app-release.apk` (or similar) into your root directory. Transfer this directly to your field techs' Android phones to install.

---



===========================================================================================================
## 🔔 5. Push Notifications Architecture
===========================================================================================================

- **Android:** Handled natively by `expo-notifications` reading the `google-services.json` file.
- **iOS (Web):** Handled by the `public/sw.js` (Service Worker) file. 
  - *Apple Rule:* The notification prompt is triggered by tapping the **"🔔 Enable Alerts"** button on the dashboard to satisfy Apple's strict "user gesture" requirement.




  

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

I pour my heart into crafting beautiful, intuitive interfaces backed by bulletproof, fault-tolerant logic. Whether it's a mobile app guiding an installer through a new connection, or a desktop NOC dashboard alerting an admin of a router outage, my goal is to ensure that every button click feels instant and every data sync is flawless.

Let's keep pushing the boundaries of what's possible! 🚀✨

---
*Built with ❤️ by Arta*
