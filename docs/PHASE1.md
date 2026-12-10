# Appendix A: Updated Phase 1 (9 Dec 2026), the source of truth

**Phase 1: crusher → Majri → plants.** About ₹1.35–2.0 crore one-time including software (₹2.28 crore if everything lands at the top of its range). About 3–4 months to go live. Running cost about ₹0.74–1.46 crore a year. KPCL pays for every device, including those on the trucks.

> Note: the PDF of 9 Dec 2026 states the running cost as ₹0.7–1.35 crore a year (₹70–135 lakh in its table). The demo shows the PDF's figure.

**What changed from the 7 Dec plan:**
- Phase 1 cut to under ₹2 crore; civil-heavy items move to Phase 2.
- The existing crusher dispatch weighbridge is made unmanned. One new 100 t unmanned weighbridge goes at the Majri gate; a second Majri weighbridge moves to Phase 2.
- KPCL-owned wired LoRa GPS trackers on all 75 road trucks (and on pit tippers in Phase 2) instead of AIS-140, on KPCL's own LoRaWAN gateways. The state VTMS feed is read as a second check. No SIMs or data plans.
- Body-up sensors in Phase 1 on the 75 road trucks, plugged into the LoRa tracker. An unload anywhere except inside the Majri yard is an alert.
- KPCL pays for devices, not the hauliers.
- The automatic belt sampler and sealed-sample kit move into Phase 1. Handling and testing go to an independent third-party agency.
- **Jammer rule:** a jammer blinds GPS, not the LoRa radio. A hidden tracker that keeps checking in with no location is the jammer signature. "Both trackers dark" is a separate critical alert for pulled or destroyed devices.
- **Moved to Phase 2:**
  - in-motion rail weighbridge at Majri
  - fenced yard with concrete bays and wind nets
  - second Majri weighbridge
  - encrypted digital load cells
  - tippler weighing (only if the plants don't weigh today)
  - full control-room build-out

**Phase 1 items (₹ lakh):**

| # | Item | Where | ₹ lakh |
|---|---|---|---|
| 1 | Software: trip and rake records, reconciliation, rules and alerts, two-person closing, evidence packs, debit notes, LoRa network server, ILMS/VTMS/FOIS links | Control room | 40–55 |
| 2 | Lean control room | Baranj | 15–22 |
| 3 | Edge boxes (5) | Crusher, Majri, BTPS, RTPS, spare | 10–12 |
| 4 | Crusher dispatch: unmanned kit on the existing weighbridge, 2 RFID readers, 2 cameras, 2 barriers, 150 tags | Crusher | 4–10 |
| 5 | Automatic cross-belt sampler and sealed-sample kit | Crusher | 10–20 |
| 6 | LoRaWAN gateways (4–5) with poles and solar | Crusher to Majri | 4–12 |
| 7 | Wired LoRa GPS trackers (75) | Road trucks | 4.5–9 |
| 8 | Body-up sensors (75) | Road trucks | 7.5–19 |
| 9 | Hidden backup LoRa trackers (~15) | Road trucks | ~1 |
| 10 | New 100 t unmanned weighbridge with RFID reader, camera, barrier | Majri gate | 22–38 |
| 11 | 16 yard cameras and a monthly drone survey | Majri | 5–11 |
| 12 | Wagon number readers (2), wagon cameras (4), tippler rotation loggers (2) | BTPS, RTPS | 8–16 |
| 13 | Network links | All sites | 5–10 |

**Phase 2 (₹2.9–6.0 cr):**
- Pit to crusher: LoRa trackers and body-up sensors on ~40 pit tippers, LoRa trackers and tags on ~60 overburden dumpers, geofences, two crusher weighbridges, hopper RFID, belt weigher, 4 gated exits, 4 village crossings with heavy-vehicle detectors, extra gateways, monthly pit drone survey.
- Plus the yard and rail upgrades moved out of Phase 1.

**Phase 3 (₹1.6–4.6 cr):** buried fibre (2 km pilot, then a ~10 km ring), ground radar with bi-spectrum PTZ (2 masts, start with 1), tethered drone with thermal camera, more hidden LoRa trackers.

**Geofences (software):** pit zones, haul corridor, hopper dump zone, overburden dumps, coal-zone boundary, road corridor to Majri, Majri yard zone.
