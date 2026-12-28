# CardioBand Implementation Plan

Draft 1.0 for PulseCraft, CSE382 Embedded Systems. Work through the six phases in order. Keep the simulator as a repeatable test device when the physical belt arrives.

## 1. Establish a WebSocket connection

Send one message from the browser to Node.js and see the reply. Use only synthetic data. The commands assume PowerShell, Git, npm, a current Node.js LTS supported by [Vite](https://vite.dev/guide/) and the repository root as the working directory.

### 01   Prepare the project once

Check git status first. Use a feature branch and retain the existing README and docs. Run the scaffold commands only when these folders are absent. Ignore node_modules/, dist/ and local .env files in Git. Commit package lockfiles.

```powershell
node --version
npm --version
git switch -c feature/websocket-demo
npm create vite@latest client -- --template react
Set-Location client
npm install
Set-Location ..
New-Item -ItemType Directory -Path server
Set-Location server
npm init -y
npm install express ws
```

### 02   Create server/server.cjs

This temporary echo service listens only on the local computer. Save the file below and run node server.cjs from the server directory. Keep that terminal open.

```js
const { WebSocketServer } = require("ws");
const wss = new WebSocketServer({ host: "127.0.0.1", port: 5000 });
wss.on("connection", socket => {
  socket.on("error", console.error);
  socket.on("message", data => socket.send(data.toString()));
});
```

### 03   Verify from the browser

In a second terminal at the repository root, run npm run dev --prefix client. Open the printed local URL. In that page’s developer console, enter the following test using the [browser WebSocket API](https://developer.mozilla.org/en-US/docs/Web/API/WebSocket).

```js
const test = new WebSocket("ws://127.0.0.1:5000");
test.onopen = () => test.send("hello");
test.onmessage = event => console.log(event.data);
test.onclose = () => console.log("disconnected");
```

### 04   Exit check

Expect hello, then disconnected after stopping the server with Ctrl+C. If the connection fails, check port 5000 and the server terminal. Move these handlers into a React effect with cleanup, render connection status and verify that a refresh creates only one active subscription.

## 2. Build the virtual ESP32

The first demonstration needs three processes. Run the Node.js service, React dashboard and simulator in separate terminals. Keep them on loopback with test identities until authentication is implemented.

### 05   Replace the echo handler

Attach a [ws WebSocketServer](https://github.com/websockets/ws) to the HTTP server used by Express. Retire the standalone echo listener so only one server binds port 5000. Parse JSON in a guarded handler. Reject unknown types, roles and invalid fields. Keep one test device and its subscribed browser in a server-side map.

### 06   Create the simulated belt

Create simulator/virtualEsp32.cjs with its own npm package and ws dependency. Connect as CB-10001, send DEVICE_REGISTER and advertise good contact. Wait in idle until START_SESSION arrives. Reply with SESSION_STARTED and the same sessionId.

### 07   Generate predictable data

Use a repeating synthetic waveform with one peak per second. For the initial example, generate five samples per batch at 250 Hz. Set tsMs from the sample index and increment seq per batch. At 20 ms per batch, a deterministic 30-second fixture contains 1,500 batches and 7,500 samples. Use a fixed fixture for exact counts because real timers can drift.

```json
{"type":"ECG_DATA","deviceId":"CB-10001","sessionId":"s1",
 "seq":0,"tsMs":0,"sampleRateHz":250,
 "samples":[2010,2045,2150,2080,2020],"leadOff":false}
```

### 08   Connect the dashboard

Subscribe with CLIENT_SUBSCRIBE and show DEVICE_STATUS. Send a unique requestId on Start. Have the server assign sessionId and wait for the device acknowledgement. Keep the last ten seconds in a React ref and paint the Canvas with requestAnimationFrame. Label the trace and fixture BPM as simulated.

### 09   Stop and repeat

On STOP_SESSION, clear the simulator’s interval and acknowledge the final sequence with SESSION_STOPPED. Freeze the timer and show an in-memory summary. Clear the old graph on the next acknowledged start. Add test switches for contact loss, missing batches and disconnects.

### Exit check   T05, T06 and T11

Record for 30 seconds, inject six seconds of contact loss, stop and restart. Save a screen capture showing the warning, missing BPM and clean second session. If the graph doubles in speed, inspect duplicate sockets, animation loops and timers. Persistence comes in phase 3.

## 3. Build accounts, pairing and history

Replace local test identities before allowing multiple users. Use synthetic accounts and a test mail inbox. The React client should consume the same interface regardless of the source of the trace.

### 10   Create database migrations

Install mysql2, bcrypt, jsonwebtoken and nodemailer in server/. Convert the README schema into ordered migrations. Add session IDs, source type, completion state, credential verifiers, reset expiry, quality and gap data as described in SRS sections 2–4. Add a unique report key on session ID and enforce exclusive device ownership in a transaction.

### 11   Add the REST API

Use Express routes under /api and parameterized queries. Implement registration, login and expiring email recovery first. Reject reused reset tokens and invalidate previous sessions after reset. Store secrets in server-side configuration. Publish a blank .env.example with field names only. Follow [OWASP recovery guidance](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html).

### 12   Pair and authorize

Add html5-qrcode, an ID confirmation screen and a manual fallback. Test the proposed single-use pairing code with two seeded accounts. Authenticate every device independently. Check current ownership on every subscription, start, stop and report operation. Close old subscriptions when a device is unlinked.

### 13   Connect the responsive screens

Use Tailwind CSS and shadcn/ui for registration, login, reset, activation, dashboard, reports and device settings. Route users after login based on their binding. Use keyboard-accessible actions and explicit status labels. Render the desktop history table as cards on narrow screens.

### 14   Make saves repeatable

Buffer accepted samples by session ID on the server. On End, persist a single report and send REPORT_READY only after commit. Retry by session ID if the acknowledgement is lost. Return the existing ID for a completed save. Seed synthetic reports to test sort, pagination, detail and deletion before analysis is ready.

### Exit check   T01–T04 and T07

- Register A and B. Attempt to pair both to the same belt concurrently. Exactly one claim must succeed.
- Pair the other account with a second belt and try crossing device, subscription and report IDs. All cross-account actions must fail.
- Deny camera access, replace a belt, replay an expired link and simulate a failed save. Record the result of each test without credentials or raw traces.

## 4. Integrate the physical belt on a bench

Keep the simulator working as a reference. Validate the exact board and sensor module with a controlled bench input before considering any human-connected evaluation. This plan covers bench testing only.

### 15   Review parts and interfaces

Check the ESP32 DevKit V1, AD8232 module, dry-electrode belt, enclosure and power components against the proposal. Record actual prices alongside the BDT 2,740 estimate. Review the [AD8232 documentation](https://www.analog.com/en/products/ad8232.html) and the module schematic with the lab supervisor. Confirm electrode configuration, input limits, power design and lead-off behavior. Record unresolved issues before assembly.

### 16   Establish Wi-Fi and device identity

Create firmware/cardioband_esp32.ino in Arduino IDE. Add WiFiManager and [ArduinoWebSockets](https://github.com/Links2004/arduinoWebSockets). Provision an individual device credential outside source control. Test the initial setup portal, saved Wi-Fi settings and reconnect behavior. Point the ESP32 at the server’s reachable WSS hostname and validate the certificate. The board’s localhost refers to itself.

### 17   Test the protocol before the sensor

Stop the virtual device before registering the same ID. Start with a synthetic waveform generated on the ESP32, marked simulated. Repeat phase 2 without changing React. Verify both acknowledgements, batch order, contact flags and clean idle behavior. Reject a second live connection claiming the same ID.

### 18   Acquire and timestamp bench samples

Separate sampling from network transmission. Read the analog channel and lead-off inputs using the reviewed pin mapping. Timestamp each batch at capture, increment its sequence and bound the transmit queue. Flag missed data. Measure actual sample spacing under Wi-Fi load before tuning the proposed 250 Hz rate.

### 19   Compare device and simulator behavior

| Test action | Expected observation |
| --- | --- |
| Change the simulated contact input | A visible warning appears, BPM clears and the affected interval is marked. |
| Interrupt the network mid-session | Sampling stops on disconnect. The server marks received data partial. |
| Power-cycle while idle | The device authenticates again and waits for a new Start. |

### Exit check   T05, T06 and T08

Save a bench log with firmware revision, test source, actual sample rate, gap count and observed contact changes. If hardware is blocked, demonstrate the simulator and report the physical milestone separately.

## 5. Analyze recordings and produce reports

Build the analysis as a server-side function that accepts timestamped samples and flags. Test it independently of the browser, hardware and database before connecting it to the live session.

### 20   Assemble repeatable fixtures

Create labeled synthetic traces with known peak positions. Add missing batches, duplicates, flat signals, contact loss and an extreme spike during poor contact. Keep expected outcomes with each fixture. Separately select permitted annotated recordings for evaluation and document provenance and usage terms.

### 21   Implement the processing pipeline

Validate the sample rate and sequence. Split at gaps or failed contact. Document the filter and its parameters, detect R-peaks and derive intervals within each valid segment. Compare detected peaks with reference annotations and report missed and extra peaks and BPM error. Keep experimental labels disabled until evaluation criteria are agreed.

### 22   Check edge cases before rendering

| Input | Expected result |
| --- | --- |
| One valid peak every 1,000 ms | Average, minimum and maximum equal 60 BPM in the ideal fixture. |
| Six unusable seconds out of 30 | Coverage is 80%. No interval crosses the missing segment. |
| No valid beat pair | BPM values remain null. The interface explains insufficient signal. |
| Flagged spike, repeated batch or old session | The invalid data cannot raise maximum BPM or duplicate the trace. |

### 23   Build the report and PDF

Read a single authorized report model for the screen and export. Use jsPDF and jsPDF-AutoTable for date, source, session status, coverage, BPM and the trace strip. Show gaps and the wellness disclaimer. Test an interrupted session, unavailable values and long labels on A4 and Letter.

### 24   Compare recorded sessions

Require at least two distinct owned report IDs. Load metrics in chronological order and persist a comparison snapshot. Use Recharts for trend and range views. Add a text table with units. Disclose retained comparison values before deleting a source. Test deletion of both a source and the comparison itself.

### Exit check   T09, T10 and T12

Keep one synthetic session PDF, one comparison PDF and a fixture test log. Compare the displayed numbers to the database and exported files. Verify the saved comparison remains unchanged after one of its sources is deleted.

## 6. Test failures and prepare the demonstration

Run the entire workflow in staging with test accounts. Keep release evidence separate from credentials or personal records. Record the revision, device, browser and network for each run.

### 25   Exercise disconnects

Add ping and pong health checks with a proposed 15-second detection budget. Retry with increasing delays and reauthenticate. Stop the browser, server and ESP32 separately. Verify that a disconnected client or device leaves at most one partial report. For server restarts, persist checkpoints or explicitly mark unsaved data lost. Do not promise crash recovery from memory alone.

### 26   Review security and privacy

Use HTTPS and WSS in staging. Test rejected origins, invalid devices, expired users, oversized messages, stale IDs and unauthorized comparison requests. Remove secrets, reset links and raw payloads from logs. Review the [OWASP WebSocket checklist](https://cheatsheetseries.owasp.org/cheatsheets/WebSocket_Security_Cheat_Sheet.html). Stop release if another account can view or control a belt.

### 27   Measure performance and usability

Measure 60 seconds of rendering and ten repeated trials. Record frame rate, p95 arrival-to-paint delay and maximum buffer size. At 250 Hz, the ten-second display limit is 2,500 samples. Test at 360 px and 1280 px, with keyboard navigation, denied camera access and a slow connection. Run the PRD pilot only if testers are available and document the actual sample size.

### 28   Prepare staging and rollback

Deploy a web client, a persistent Node.js service capable of WebSocket upgrades and a private MySQL instance. Apply migrations to a test copy first. Smoke-test sign-in, pairing, Start, End, PDF and comparison. Keep the prior release and a tested restore procedure. Roll back on isolation failure or missing reports.

### 29   Demonstrate and record the outcome

| Demo order | Evidence to retain |
| --- | --- |
| 1. Sign in, pair and start | Source label, correct device and timer. |
| 2. Lose contact and reconnect | Warning, visible gap and partial-session behavior. |
| 3. Record a clean session and compare | Saved IDs, coverage and two readable PDFs. |
| 4. Switch users and try the first device | Denied access and a sanitized record of the test. |

### Exit check   T01–T12

For every SRS test record the expected result, actual result, evidence link and pass, fail or blocked status. Resolve failures or document deferred scope. Report the simulator and physical milestones separately.
