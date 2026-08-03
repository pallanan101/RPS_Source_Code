# 🌐 RPS Client Portal (Web App)

This repository contains the React + Vite codebase for the **RPS Web Portal**. 
This lightweight, dual-purpose web application serves as both the **Client Portal** and the **Field Staff Portal**.

- **For Clients:** Allows subscribers to securely log in, view their current speed plan, monitor live router status, check their billing history, and request live support.
- **For Field Staff:** Provides linemen and installers with a web-based dashboard to track installation commissions, chat with the HQ team, handle support tickets, and perform 1-click client registration by adopting "Ghost" PPPoE sessions detected on the network.

---

## 🧠 Codebase Architecture

* **Frontend Framework:** React 19 optimized with Vite for ultra-fast Hot Module Replacement (HMR) and minimal bundle sizes.
* **Styling:** Tailwind CSS v4 for rapid, responsive UI design that works flawlessly on both desktop browsers and mobile devices.
* **Real-Time Integration:** `socket.io-client` connects securely to the RPS Backend to provide live updates without refreshing the page.
* **Authentication:** Stateless JWT (`jwt-decode`) architecture communicating strictly over HTTPS with the core backend API.

---

## 🚀 Deployment Guide (IIS Server)

Because this is a static Single Page Application (SPA), it does not require Node.js to run in production. It is designed to be hosted directly on Internet Information Services (IIS) and accessed via your router's DDNS on a custom port (e.g., `http://hje0arksc4x.sn.mynetname.net:10564`).

### Step 1: Compile the Production Build
On your local machine, navigate to the `isp-portal-web` directory and run:

    npm install
    npm run build

*This will generate a `dist` folder containing your minified, production-ready static files.*

### Step 2: IIS Configuration & URL Rewrite
1. Copy the entire contents of the `dist` folder to your IIS physical path (e.g., `C:\inetpub\wwwroot\isp-portal`).
2. **Crucial:** Because React Router handles navigation internally, IIS will throw a `404 Not Found` error if a user directly visits a sub-page (like `/billing`) or refreshes their browser. 
3. Create a `web.config` file inside your IIS folder with the following exact URL Rewrite rule:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<configuration>
  <system.webServer>
    <rewrite>
      <rules>
        <rule name="React Router SPA" stopProcessing="true">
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

### Step 3: IIS Port Binding & Port Forwarding
1. In IIS Manager, right-click your site and select **Bindings**.
2. Add a new `http` binding on Port **10564**. Leave the "Host name" field completely blank so it accepts traffic from your DDNS.
3. **Windows Firewall:** Open Windows Defender Firewall and create a new Inbound Rule to allow TCP Port **10564**.
4. **Router NAT:** In your MikroTik router, add a `dst-nat` port forwarding rule to forward port 10564 to your Windows Server's local IP!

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
