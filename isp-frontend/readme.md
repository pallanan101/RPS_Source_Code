# 🖥️ RPS Network Operations Center (NOC)

This repository contains the React + Electron codebase for the RPS Management System's **Headquarters Desktop Application**. 

---

## 🛡️ Why a Desktop App (.exe) and not a Web App?
While the field staff uses a web-based mobile app, the HQ Admin Dashboard is strictly built as a standalone Windows `.exe` using Electron. This is a deliberate architectural decision:

1. **Ultimate Security:** The admin portal is never hosted on the public internet. This completely eliminates web-based brute-force attacks, DDoS, and zero-day browser vulnerabilities on the management interface.
2. **Direct Hardware Access:** A desktop app can communicate directly with local MikroTik routers and on-premise servers via local IPs without requiring dangerous port-forwarding or NAT rules.
3. **Unrestricted Performance:** Rendering live traffic telemetry, heavy data tables, and thousands of PPPoE secrets requires deep system resources that web browsers often throttle.
4. **Native Integration:** Allows for persistent background processes, local backup generation, and seamless multi-monitor NOC setups.

---

===========================================================================================================
## 💻 1. Setting up a New PC (Prerequisites)
===========================================================================================================

If you are moving this project to a new computer, you must install the following tools:

1. **Node.js & npm:** Install the latest LTS version from nodejs.org.
2. **Git:** To clone and manage the repository.

**Installation:**
```powershell
# Navigate to the frontend folder and install dependencies
cd isp-frontend
npm install

# Ensure Electron and builder tools are installed
npm install electron electron-builder cross-env --save-dev
```

---



===========================================================================================================
## 🛠️ 2. Development Mode
===========================================================================================================

To run the app locally with hot-reloading for development:

Run: `npm run electron-dev`

*Note: Ensure your `isp-backend` is running locally so the frontend has an API to connect to.*

---




===========================================================================================================
## 🚀 3. Building the Windows `.exe` (Deployment)
===========================================================================================================

When you are ready to deploy the final application to the HQ computers, follow these steps to compile the standalone executable:

### Step 1: Prepare the API URL
Before building, ensure your API endpoints are pointing to the production backend server (or your secure local server IP) in your configuration files.

### Step 2: Package the Electron App
Run the combined build script. This automatically compiles the optimized React files via Vite and uses Electron Builder to package them into a standalone Windows executable.
Run: `npm run package`

### Step 3: Distribute
Once the build finishes, your finished executable will be located in the `release/` directory. Copy this `.exe` via USB or local network to the headquarters admin computers and run it to install the NOC dashboard!

---


===========================================================================================================
## 🌐 4. Alternative: Internal Web Deployment (Optional)
===========================================================================================================

While compiling as an `.exe` is the recommended standard, you can also host the dashboard on a local web server (like IIS or Nginx) strictly for **Internal Network / VPN access**.

1. Run the standard React build: `npm run build`
2. Take the generated `build/` (or `dist/`) folder and host it on your local intranet web server.
3. *Crucial Security Note:* Do **not** expose this internal web server to the public internet. If remote access is required by an administrator, they must connect to the HQ via a secure VPN (e.g., WireGuard or MikroTik IPsec) before accessing the local dashboard URL.

---





===========================================================================================================
## � About the Creator
===========================================================================================================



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