# ⚙️ RPS Core Backend & Telemetry Server

This repository contains the Node.js / Express backend for the RPS Management System. It acts as the central brain of the entire network architecture, bridging the gap between the PostgreSQL database, the live MikroTik routers, the Headquarters NOC Desktop App, and the Field Technician Mobile App.

---

## 🛡️ Core Architecture
1. **Strict HTTPS:** Runs exclusively on Port `16908` utilizing Let's Encrypt SSL. All frontends, mobile apps, and WebSockets connect over encrypted TLS.
2. **Live Telemetry:** Uses WebSockets (`Socket.io`) to stream real-time bandwidth consumption and active PPPoE interface states directly from the MikroTik API to the frontend dashboards.
3. **Automated Provisioning:** Translates API calls into native RouterOS commands to instantly create, modify, or terminate PPPoE secrets and bandwidth profiles without touching Winbox.

---

## 💻 1. Setting up a New Environment (Prerequisites)
If you are migrating the backend to a new Windows Server, ensure the following tools are installed:

1. **Node.js & npm:** Install the latest LTS version.
2. **PostgreSQL:** Install PostgreSQL (v14 or higher) and restore your latest RPS database backup.
3. **PM2:** Install the PM2 daemon globally for production process management:
   ```powershell
   npm install -g pm2
   ```

---

## 🔐 2. Environment Configuration
Before starting the server, you must configure the environment variables. 
Create a `.env` file in the root of the `isp-backend` directory:

```ini
# Database Configuration
DB_USER=postgres
DB_PASS=your_db_password
DB_HOST=localhost
DB_PORT=5432
DB_NAME=rps_database

# Security
JWT_SECRET=your_super_secret_jwt_key
```

---

## 🚀 3. Production Deployment (Windows Server)
We do not run the backend in a standard terminal, as it would crash when you close the window. Instead, we use **PM2** to daemonize the application and ensure it restarts automatically on crashes or reboots.

### Step 1: Start the Server with PM2
Navigate to your backend directory and start the process:
```powershell
cd isp-backend
npm install
pm2 start server.js --name "rps-backend"
pm2 save
pm2 startup
```

### Step 2: SSL Automation (Certify The Web)
To satisfy Apple's strict PWA requirements, the backend serves native HTTPS. 
1. Use **Certify The Web** to generate your Let's Encrypt certificates.
2. Set a Deployment Task to export the keys as Generic PEM files to `C:\ssl-certs\`.
   - **Private Key:** `private.pem`
   - **Full Chain:** `certificate.pem`

### Step 3: PM2 Automatic Restart Script
When SSL certificates renew every 60 days, PM2 needs to bounce the server to load the new keys. In Certify The Web, attach a **Run Script** task pointing to `C:\ssl-certs\restart.bat` with the following contents:

```bat
@echo off
:: Tell the SYSTEM account to look at the Administrator's PM2 daemon
set PM2_HOME=C:\Users\Administrator\.pm2
call "C:\Users\Administrator\AppData\Roaming\npm\pm2.cmd" restart rps-backend
```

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

I pour my heart into crafting beautiful, intuitive interfaces backed by bulletproof, fault-tolerant logic. Whether it's a mobile app guiding an installer through a new connection, or a desktop NOC dashboard alerting an admin of a router outage, my goal is to ensure that every button click feels instant and every data sync is flawless.

Let's keep pushing the boundaries of what's possible! 🚀✨

---
*Built with ❤️ by Arta*