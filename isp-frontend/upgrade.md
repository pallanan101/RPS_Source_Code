# ISP Frontend - Upgrade Record

This document tracks all modifications and upgrades made to the **isp-frontend** application. 
It is structured so that it can be provided directly to an AI assistant as a prompt.

## Instructions for the AI Assistant
When reading this file, treat it as a master checklist and record of changes for the frontend. 
1. Review the **Pending Changes** to understand what needs to be done next.
2. Once a task is completed, move it to the **Completed Changes** section.
3. Keep the descriptions clear, concise, and focused on UI/UX, state management, or API integration changes.

## Pending Changes

### 🔗 API Integration Updates (Backend Contract Changes)
*The backend database was heavily refactored. Use this reference when updating frontend Axios/Fetch calls:*
- ❌ **REMOVED**: `GET /api/clients/available-modems` (No more inventory dropdowns)
- ❌ **REMOVED**: `PUT /api/clients/change-modem/:subId` (Replaced by `update-pppoe`)
- ❌ **REMOVED**: `PUT /api/clients/modems/:username/repair`
- ❌ **REMOVED**: `DELETE /api/clients/modems/:username`
- ❌ **REMOVED**: `POST /api/network/encode-modem`
- ❌ **REMOVED**: `GET /api/network/modem-sync` (Replaced by `client-sync`)
- 🔄 **UPDATED**: `POST /api/clients/register` (Now accepts `pppoe_username`, `pppoe_password`, `router_model`, `router_web_user`, `router_web_pass`, `modem_mac_address`, `modem_serial`, `portal_username`, and `portal_password` directly. Automatic generation is now handled frontend-side).
- 🆕 **NEW**: `PUT /api/clients/update-pppoe/:subId` (Replaces `/change-modem`, updates PPPoE and physical router credentials directly on the subscription)
- 🆕 **NEW**: `GET /api/network/client-sync` (Replaces `/modem-sync`, audits active subscriptions directly against the router)
- 🆕 **NEW**: `POST /api/clients/sync-rogue` (Repurposed for 1-click ghost client registration)


### 🚀 UI/UX Refinements
- [x] Add a "Last Seen" timestamp to the Ghost Client table in `RouterSync.jsx`.
- [x] Implement a global "Connection Alert" toast notification for Techs when an ISP Uplink goes down.

### 📅 Upcoming Features & Component Updates

## Completed Changes

- [x] **Hardware Swap / Ghost Integration (`ClientDashboard.jsx`)**:
  - [x] Added "Scan Available Secrets" button to the Replace Router modal.
  - [x] Integrated network auditing to instantly pull unrecorded ghost profiles from the MikroTik router.
  - [x] Included dropdown to adopt and lock ghost PPPoE credentials directly into the client’s new hardware swap profile, mapping pre-existing connections directly without destructive overwrites.
  - [x] **Hardware Model Dropdown & Auto-Injection**: Added a datalist for known router models that automatically configures default Web UI credentials. Integrated post-swap auto-injection that launches the Auto-Login browser with the new PPPoE credentials ready to aggressively apply to the new router's WAN configuration.
- [x] **Optical Signal Tracing (`ClientDashboard.jsx`)**: Built a hidden webview queuing system to silently fetch signal data (dB) in the background. Included a generic script payload allowing the addition of custom scraping logic for various router models.
- [x] **Modem Auto-Login (`ClientDashboard.jsx`)**: Replaced standard external links on client IPs with an in-app `<webview>` overlay that automatically injects the client's Web UI username and password to log the technician in instantly.
- [x] **Monthly Listing Component**: Created a new JSX component `MonthlyListing.jsx` for viewing a specific month's listing in a table format and exporting it directly as an Excel-compatible CSV file.
- [x] **Billing System (`Billing.jsx`)**: Added real-time search filtering and dynamic column-sorting capabilities (by Invoice/Count, Name, Amount, and Date) across both Paid and Pending tabs.
- [x] **Billing System (`Billing.jsx`)**: Added "VOID" buttons for paid invoices to revert them to unpaid status.
- [x] **Subscription Plans (`SubscriptionPlans.jsx`)**: Add an "Edit" button and form/modal to modify existing subscription plans.
### 🎯 Session Update: Optional Port Assignments & Ghost Imports
- [x] **Optional Ports**: Added "Skip" workflow to `ClientRegistration.jsx` allowing techs to register users without assigning NAP boxes immediately.
- [x] **Quick Dashboard Assignment**: Added "📍 Assign NAP Box" action button to `ClientDashboard.jsx` for unassigned clients, opening a full Leaflet map and port grid modal for instant assignment.
- [x] **Reverse Port Assignment**: Made empty ports in `NapBoxes.jsx` clickable ("Click to Assign"). Opens a searchable modal of all unassigned clients to quickly plug them into the selected port.
- [x] **Ghost Sync Redesign**: Overhauled `ModemEncoding.jsx` (Router Sync). Replaced page redirection with a sleek in-page modal that captures real names, addresses, speed plans, and due dates.
- [x] **LAN IP Tracking**: Extracted the auto-generated LAN Gateway IP into an editable field in Registration, Ghost Import, and Hardware Swap forms to permanently track it in the DB.
- [x] **Router Web Credentials**: Added Web UI Username and Password capture to the Ghost Sync modal to mirror fully onboarded clients.

- [x] **GPON Network Mapping (`NapBoxes.jsx`)**:
  - [x] Added `node_type` classification (OLT vs Splitter vs NAP).
  - [x] **Hardware Versatility**: Expanded port capacity selection to include 1, 2, 4, 32, and 64 ports.
  - [x] **Smart Port Discovery**: Converted Parent Port input into a dynamic selection dropdown that scans for availability.
  - [x] **Hardware-Accurate Defaulting**: Implemented logic to auto-select Port 0 (Express Out) when connecting new infrastructure nodes.
  - [x] **Visual Topology**: Added visual "Feeder IN" and "Express OUT" blocks to the port map to reflect real-world NAP/Splitter hardware.
  - [x] Updated the detail view to display the Uplink lineage (e.g., "Uplink: Splitter X on Port 4").
  - [x] Improved Map popups to show node capacity and type.
  - [x] **Visual Topology**: Added dynamic Map Polylines (dashed lines) connecting child nodes to parents.
  - [x] **Node Classification**: Implemented color-coded map markers (Blue: NAP, Purple: Splitter, Gold: OLT).
  - [x] **Hardware-Accurate Backbone**: Implemented Port 0 as the "Express/Loop Out" connector for daisy-chaining nodes.
  - [x] Updated registration logic to default to Port 0 for backbone infrastructure while allowing tapping into distribution ports (1-N).
   - [x] **Contextual Port Mapping**: Updated UI to hide "Express Out" for Splitters and use "FROM/TO" labels for bidirectional traceability.
  - [x] **UI Text Layout Fix**: Removed all `truncate` classes in Hardware Port Mapping and enabled full last name display to prevent information loss.
  - [x] **Contextual Port Labels**: Updated Incoming/Express blocks to show parent/child node names for better traceability.
  - [x] **Splitter Logic Refinement**: Disabled "Express Out" visualization for Splitter-type nodes to match hardware specs.
  - [x] **UI Text Layout Fix**: Removed all `truncate` classes in Hardware Port Mapping and enabled full last name display to prevent information loss.
  - [x] **Hardware-Accurate Uplinks**: Restricted Port 0 (Express) selection during registration if the parent node is a Splitter.
  - [x] **Port Conflict Logic**: Updated both Port View and Registration to distinguish between "Client Occupied" and "Infrastructure Downlink" ports, preventing accidental subscriber registration on backbone lines.
- [x] **System Integration Refinements**:
  - [x] **Client Registration**: Updated NAP selector to display `node_type` labels for better field accuracy.
  - [x] **Zero-Touch Prep**: Added `modem_wifi_password` field to registration to support automated provisioning.
  - [x] **Success Screen Overhaul**: Updated Step 4 to display both Portal and PPPoE credentials for immediate technician access.
  - [x] **Virtual Technician Bridge**: Implemented a full Electron-based browser automation suite in `ClientRegistration.jsx`.
  - [x] **Gateway Discovery Fix**: Integrated native IPC handler in `main.js` using Node `os` module to detect active router gateways.
  - [x] **Simplified Provisioning Flow**: Removed automatic gateway scanning to prevent "stuck" states. Added a manual Gateway IP input defaulting to `192.168.254.254`.
  - [x] **Conditional Automation UI**: Restricted visibility of the "Run Auto-Injection" button and Gateway input to cases where the modem username is `tech` and the password follows the `tech@<HEX>` format.
  - [x] **Native Bridge Exposure**: Updated `preload.js` to expose `ipcRenderer` to the React frontend securely.
  - [x] **Automation Reliability**: Refactored `webview` listener logic to ensure events attach correctly on every modal mount, resolving the "stuck" state after gateway selection.
  - [x] **Debugging Support**: Configured main window DevTools to open automatically on application startup.
  - [x] **Electron Config Fix**: Enabled `webviewTag` in `main.cjs` and added `open-main-devtools` IPC handler to resolve startup debug failures.
  - [x] **React Compatibility**: Fixed `allowpopups` attribute in `ClientRegistration.jsx` to use string-based boolean to resolve React DOM warnings.
  - [x] **Injection Script Refinement**: Fixed login injection to use `router_web_user` and `router_web_pass` from the form instead of derived MAC/PON values.
  - [x] **Desktop View Injection Port**: Updated auto-provisioning routing hashes to match the router's Desktop view (e.g., `#/network/internet`) and restored Phase 4 (Access Control) logic for remote management.
  - [x] **IPv6 Disabling Logic**: Updated internet configuration phase to automatically detect and disable IPv6 switches.
  - [x] **Blind LAN Handovert**: Ported the hardware-accurate state machine from the mobile app to the HQ Desktop App using a hidden `<webview>`.
  - [x] **Ghost Hunter Fix**: Corrected `handleKillGhost` in `ClientDashboard.jsx` to hit the standardized `DELETE /network/rogue/:username` endpoint.
  - [x] **Metric Accuracy**: Refined Dashboard tab counters to exclude terminated clients from "Tech Issue" tallies.
- [x] **Client Dashboard (`ClientDashboard.jsx`)**:
  - [x] Removed "Swap Modem" button, modal, and API calls.
  - [x] Removed "Inventory" checks (`fetchModems`).
  - [x] Added back a modernized "Swap Hardware" modal that dynamically generates new credentials and hits `/update-pppoe/:subId` instead of an inventory pool.
  - [x] Cleaned up table actions, leaving the Credentials (PPPoE/Web UI) intact.
  - [x] Adjusted archive warning message to drop modem reset language.
- [x] **Client Registration (`ClientRegistration.jsx`)**:
  - [x] Moved portal credential and PPPoE credential generation directly into the frontend component to prepare for future auto-configuration features.
  - [x] Updated PPPoE generation logic to use `Firstname_Lastname` format, and confirmed Portal credentials use `firstnameXX` / `lastnameXX` based on phone number digits.
  - [x] Removed `modems` API fetching.
  - [x] Replaced the "Select Modem" dropdown with manual Router & Network configuration fields mapping to the new `subscriptions` schema.
  - [x] Added `location.state` detection to seamlessly adopt pre-filled Ghost Client data from the Router Sync page.
- [x] **Unrecorded Clients / Router Sync (`ModemEncoding.jsx`)**:
  - [x] Renamed and repurposed `ModemEncoding.jsx` (now `RouterSync`) to focus strictly on "Router Sync / Ghost Clients".
  - [x] Removed the "Encode New Modem" form and all related states.
  - [x] Redesigned the Audit table: The "Sync to DB" button now seamlessly redirects the user to `ClientRegistration.jsx` with the Ghost's PPPoE credentials passed via state.
  - [x] Added real-time Search/Filter functionality to easily find names or PPPoE users in the Missing and Ghost tables.
- [x] **Client Dashboard (`ClientDashboard.jsx`)**:
  - [x] Added clickable column headers to dynamically sort clients by Name, Credentials, Due Date, or Online Status.
- [x] Initialize `upgrade.md` to track frontend system modifications.
- [x] Outline the initial system modifications for the frontend.
- [x] **AdminLayout.jsx**: Updated sidebar branding and icons.
- [x] **ClientProfile.jsx**:
  - [x] Updated profile editing to align with new backend `subscriptions` schema, including fields for PPPoE credentials, router details, and modem information.
  - [x] Ensured `PUT /api/clients/${id}/profile` correctly handles the updated data structure, implicitly supporting the functionality of the new `update-pppoe` endpoint.
  - [x] Integrated NAP and port selection logic for physical connection management.
  - [x] Fixed: Enforced string-type consistency for NAP and Port selections to prevent UI reset to "Unassigned".
- [x] **ClientUsage.jsx**:
  - [x] Ensured NAP and Port are pre-selected when entering edit mode to prevent accidental data loss.
  - [x] Implemented live traffic leaderboard and historical usage graphs for individual clients.
  - [x] Integrated client list fetching and selection for detailed inspection.
  - [x] Added average and peak bandwidth statistics.