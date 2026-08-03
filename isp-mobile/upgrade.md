# ISP Mobile - Upgrade Record

## Instructions for the AI Assistant
Treat this as the master checklist for the React Native Field App. Ensure parity with the NOC (isp-frontend) registration logic and the new Backend technical contract. DONT CHANGE CODE UNLESS TRACKED HERE.

## Pending Changes

### 📋 Registration & Provisioning
*Reference: `ClientRegistration.jsx` (Frontend)*
- [x] **Inventory-less Flow**: Remove modem selection logic and inventory API calls.
- [x] **Credential Generation**: Implement local logic for `portal_password` and `pppoe_password`.
- [x] **Hardware Inputs**: Add manual text inputs for MAC, Serial, and Router Model.
- [x] **Router Admin Info**: Add `router_web_user` and `router_web_pass` fields. 
- [x] **Success Screen**: Update the final step to show both Portal and PPPoE credentials.
- [x] **Infrastructure Parity**: Ported the Port Grid "Infra" detection logic to prevent backbone registration.

### 🗺️ GPON Infrastructure (NAP Management)
*Reference: `NapBoxes.jsx` (Frontend)*
- [x] **Node Logic**: Updated `app/map.tsx` and `app/map.web.tsx` to handle `node_type` (OLT/Splitter/NAP) and variable port counts.
- [x] **Port 0 Protection**: Updated `app/map.tsx` and `app/map.web.tsx` to disable Port 0 for client registration if used as uplink.
- [x] **Uplink Mapping**: Added parent node/port selection logic to the deployment form in `app/map.tsx` and `app/map.web.tsx`.
- [x] **Visual Topology**: Updated `app/map.tsx` and `app/map.web.tsx` to draw polylines between child and parent nodes.
- [x] **Bug Fix**: Resolved "Cannot find name Polyline" by adding missing imports to both platform map files.
- [x] **Bug Fix**: Resolved `MapView.Polyline` error in `app/map.tsx` by importing `Polyline` directly from `react-native-maps`.
- [x] **Conflict Logic**: Prevent registration on ports used for downlinks in both Registration and Map views.
- [x] **Contextual Port Labels**: Updated `app/map.tsx` and `app/map.web.tsx` to show explicit port usage reasons (User vs Infra) during parent selection, matching frontend parity.
- [x] **Bug Fix**: Resolved fatal React render crash in the Port Grid when a client is missing a `last_name` by safely parsing undefined text.
- [x] **Bug Fix**: Removed `showsUserLocation={false}` prop in Native `MapView` (`app/map.tsx`) to prevent instant location permission crashes on Android.
- [x] **Bug Fix**: Added missing `parentPortsForEdit` state fetch to `app/map.web.tsx` to ensure smart port discovery works correctly in the PWA.

### 🛠️ UX & Real-time Diagnostics
*Reference: `ClientProfile.jsx`, `ClientUsage.jsx`, `RouterSync.jsx` (Frontend)*
- [x] **Live Status**: Update `app/client/index.tsx` (Client List) to show real-time online status.
  - [x] Display PPPoE and Router Web UI credentials on client cards.
  - [x] Condense client card information for better overview.
- [ ] **Profile Overhaul**:
    - [x] Update `app/client/[id].tsx` to display manual hardware specs and router login info.
    - [x] Implement NAP/Port migration logic (dropdowns/selection).
    - [x] Align "Edit Profile" with new `subscriptions` schema.
    - [x] Ensure existing NAP and Port are pre-selected when entering edit mode.
    - [x] Fixed: Pre-fill PPPoE password in edit form to prevent accidental erasure (Backend & Frontend fix).
    - [x] Fixed: Resolved issue where NAP/Port reverted to "Unassigned" by adding missing SQL columns and enforcing string consistency.
- [x] **Usage Analytics**: Aligned `app/client-usage.tsx` with the frontend, adding client selection, time-range filtering, and historical stats.
- [x] **Hardware Swap**: Implemented the "Swap Hardware" modal using the `update-pppoe` endpoint, including new PPPoE generation and hardware fields.
- [x] **Ghost Scan**: Updated `handleKillGhost` to use `DELETE /api/network/rogue/:username` endpoint.
- [x] **Startup Permissions**: Added runtime permission requests for Location and Notifications in `app/_layout.tsx` to prevent Map initialization crashes on Android APKs.
- [x] **Global Alerts**: Updated `app/_layout.tsx` to include the `ConnectionAlert` toast listener via sockets.

### 🔗 API Integration (Technical Contract)
*This section is for tracking only. Implementation is reflected in other completed tasks.*

## Completed Changes

### 🎯 Session Update: Optional Port Assignments & LAN Tracking
- [x] **Optional Infrastructure**: Updated `register.tsx` to make NAP and Port selection optional with a "Skip" button.
- [x] **Quick Assign Map Modal**: Created new standalone Map modal (`assign-port.tsx`) with a visual port grid for fast infrastructure mapping on the go.
- [x] **Dashboard Integration**: Added "📍 Assign NAP Box" quick-action button directly to unassigned clients in the main Mobile Dashboard (`index.tsx`) linking to the new map modal.
- [x] **LAN Gateway Tracking**: Added `router_lan_ip` input field to the Registration form and the Client Profile edit screen to maintain parity with HQ features.

- [ ] Initialize `upgrade.md` to track mobile system modifications.
- [x] **API Contract**: Aligned mobile app with the new backend technical contract.
  - [x] Switched from `modem-sync` to `client-sync` for audits.
  - [x] Replaced `change-modem` logic with the new `update-pppoe` endpoint for hardware swaps.
  - [x] Implemented `sync-rogue` for adopting ghost clients.
- [x] **Registration Overhaul**: Refactored `app/register.tsx` to align with inventory-less logic and new backend schema.
- [x] **Registration Cleanup**: Made PPPoE credentials editable and removed the unused `modem_wifi_password` field.
- [x] **Dashboard Parity**: Updated `app/(tabs)/index.tsx` to align hardware swap, ghost client termination, and metric tab counts with frontend logic.
- [x] **Dashboard Fix**: Corrected `newPppoe` type error in `app/(tabs)/index.tsx` by using `handleOpenSwapModal` and checking `pppoe_username`/`pppoe_password` for disabled state.
- [x] Align documentation with the Backend's "Inventory-less" strategy.
- [x] **Frontend Mapping**: Identified parity files for comparison:
    - `ClientProfile.jsx` -> `app/client/[id].tsx`
    - `ClientUsage.jsx` -> `app/client-usage.tsx`
    - `ClientRegistration.jsx` -> `app/register.tsx`
    - `NapBoxes.jsx` -> `app/network/map.tsx` & `components/NapModal.tsx`
    - `RouterSync.jsx` -> `app/network/sync.tsx`
- [x] **Router Sync Overhaul**: Refactored `app/(tabs)/inventory.tsx` to match the frontend's `RouterSync.jsx`.
  - [x] Removed the "Encode Modem" functionality and all related inventory logic.
  - [x] Switched audit from `/api/network/modem-sync` to `/api/network/client-sync`.
  - [x] Implemented 1-click "Adopt" for ghost clients, which now redirects to the registration screen with pre-filled credentials.