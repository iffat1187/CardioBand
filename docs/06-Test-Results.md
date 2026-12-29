# Test results

Software only, run on 29 December 2026 with the virtual belt. Linux, Node.js 22.24, MySQL 8.0.46, headless Chromium. **Not tested:** the physical belt, Windows, Firefox, Safari, a real phone, sending real email.

The tests are those in the [SRS](01-SRS.md#acceptance-test-index). "Automated" means `npm test`. "Browser" means a scripted run of the real app.

| Test | Result | Evidence |
| --- | --- | --- |
| T01 Register, duplicates, login, routing | Passed | Automated, browser |
| T02 Reset link used, expired, replayed | Passed | Automated. In the browser, a reset also signed out the other session. The link was read from the server terminal. |
| T03 Camera denied, manual pairing, two claims at once, replacement | Passed | Automated, browser. A QR code was scanned from a simulated camera. |
| T04 Another account's belt, reports and comparisons | Passed | Automated, browser with two accounts |
| T05 Offline, start timeout, double Start, 30-second recording | Passed | Automated. The 30-second recording was run in the browser on the first demo version, and a 60-second one on this version. |
| T06 Repeated packets, gaps, contact loss | Passed | Automated, browser |
| T07 Repeated End, failed database write | Passed | Automated. In the browser, a table was removed, Retry failed, the table was restored and Retry saved one report. |
| T08 Browser or belt disconnects | Passed with the virtual belt | Automated, browser. A server restart loses a recording in progress, and the dashboard says so. |
| T09 Known beats, coverage, missing values | Passed | Automated. See [Beat detection](05-Beat-Detection.md) for real recordings. |
| T10 Sort, export, delete, retained comparison | Passed | Automated, browser |
| T11 Frame rate, buffer, repeated runs | Passed | 60.0 frames per second over 60 seconds, 16 ms from arrival to paint at the 95th percentile (target 100 ms), at most 2,500 samples held, ten recordings gave ten reports |
| T12 Phone, desktop, keyboard, print | Passed in part | No sideways scrolling at 360 px. A recording was made with the keyboard alone. axe-core found no WCAG 2.1 A or AA problems on any page. PDFs were checked on Letter. A4 and a screen reader were not tried. |

## Open for the hardware milestone

| Check | Result |
| --- | --- |
| ESP32 with a synthetic waveform | |
| ESP32 contact loss | |
| ESP32 power loss during a recording | |
| Known rate from a signal generator | |
| Measured sample rate under Wi-Fi load | |
| Encrypted connection from the ESP32 | |
