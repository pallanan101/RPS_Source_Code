# ISP Backend - Upgrade Record

This document tracks all modifications and upgrades made to the **isp-backend** service. 
It is structured so that it can be provided directly to an AI assistant as a prompt.

## Instructions for the AI Assistant
When reading this file, treat it as a master checklist and record of changes for the backend. 
1. Review the **Pending Changes** to understand what needs to be done next.
2. Once a task is completed, move it to the **Completed Changes** section.
3. Keep the descriptions clear, concise, and focused on architectural or logic changes.

## Pending Changes
### 🚀 Future Refinements

## Completed Changes

- [x] **Router Hardware Swap Optimization (`routes/clients.js`)**:
  - [x] Added duplicate verification logic to `PUT /api/clients/update-pppoe/:subId` to prevent overlapping PPPoE usernames across database records.
  - [x] Refined MikroTik synchronization during swaps: Now preserves existing router secrets (if found) rather than forcibly overwriting them, preventing unintended disruptions while allowing the DB to gracefully adopt the ghost configuration.
- [x] **Monthly Listing Support**: Added new `GET /api/billing/monthly-report` endpoint to fetch targeted monthly billing data for Excel generation.
- [x] **Billing System (`routes/billing.js`)**: Added a new API endpoint (`PUT /api/billing/void/:invoiceId`) to handle VOIDING paid invoices by reverting status to 'unpaid' and removing the payment record.
- [x] **Subscription Plans (`routes/clients.js`)**: Add a new API endpoint (`PUT /plans/:id`) to handle editing existing subscription plans.
### 🎯 Session Update: Optional Port Assignments & Ghost Imports
- [x] **Optional Infrastructure**: Updated `POST /register` and Joi schemas to allow `null` for `nap_id` and `port_number`.
- [x] **Quick Port Assignment**: Created a new lightweight `PUT /:id/assign-port` endpoint for mapping unassigned clients without updating their full profile.
- [x] **Ghost Sync Overhaul**: Upgraded `POST /sync-rogue` to accept complete client profiles, auto-generate Portal credentials (matching standard registration logic), and calculate a backdated `start_date` based on the chosen `due_day`.
- [x] **LAN IP Tracking**: Added `router_lan_ip` to the `subscriptions` table schema and updated all relevant CRUD operations (`/register`, `/profile`, `/update-pppoe`, `/sync-rogue`) to track the local gateway.

- [x] **Ghost Client Sync**: Replaced redirect to full Registration with a dedicated standalone modal in RouterSync that safely imports clients to the database without modifying existing MikroTik settings.
- [x] **GPON Infrastructure Hierarchy**:
  - [x] Modified `nap_boxes` table to include `node_type`, `parent_id`, and `parent_port`.
  - [x] **Backbone Port Convention**: Established `parent_port = 0` as the designated "Express / Loop Out" for daisy-chaining nodes.
  - [x] Updated `GET /network/naps` to perform a recursive-style join to retrieve parent names for uplink mapping.
  - [x] **Bugfix (Port 0 Persistence)**: Fixed issue where Port 0 was being saved as NULL due to truthy evaluation in the SQL parameters.
  - [x] **Expanded Port Validation**: Updated `POST /add-nap` to support 1, 2, 4, 8, 16, 32, and 64 port configurations.
  - [x] Updated `POST /network/add-nap` to accept and store parent relationship data.
  - [x] **Infrastructure Management**: Added `PUT /network/naps/:id` to allow relocation and modification of existing boxes.
- [x] **RouterOS v7.14+ Compatibility Fix**: ved portal and PPPoE credential generation logic from the `/register` endpoint to give the frontend full flexibility over credential assignment and auto-configuration.
- [x] **Update PPPoE / Hardware Swap**: Modified `/update-pppoe/:subId` to intentionally leave the old PPPoE secret on the router. This allows the old hardware to be tracked by the Ghost User Scanner.
- [x] **Refactor `routes/network.js` (Sync & Audit)**:
  - [x] Removed `/encode-modem` and `/sync-rogue`.
  - [x] Refactored `/modem-sync` into `/client-sync` to compare directly against subscriptions.
- [x] **Refactor `routes/clients.js`**:
  - [x] Removed all references to modem inventory.
  - [x] Removed deprecated endpoints: `/available-modems`, `/modems/:username/repair`, and `/modems/:username`.
  - [x] `/register` directly receives and creates `pppoe_username` and `pppoe_password` alongside router hardware credentials, and pushes to MikroTik.
  - [x] Transformed `/change-modem` into `/update-pppoe`.
  - [x] Added `modem_mac_address` and `modem_serial` to `subscriptions` queries, `/update-pppoe` payload, and Joi validations for 100% ERD alignment.
  - [x] Cleaned up `/archive/:subId` to simply strip router access without interacting with any ghost modem pools.
  - [x] Dropped `comments` from MikroTik API writes to keep router records clean.
- [x] **Database Modification**: Migrated router physical credentials directly to the `subscriptions` table and removed the `modems` table.
- [x] Initialize `upgrade.md` to track backend system modifications.
- [x] Outline the initial system modifications for the backend.