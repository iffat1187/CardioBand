# CardioBand

**Wireless ECG and heart-rate monitoring with an ESP32 chest belt and a web dashboard.**

CardioBand aims to help people capture a short ECG recording when they feel a change in their heartbeat. A user pairs the belt once, starts a session from a phone or computer, watches the waveform and beats per minute (BPM), then saves a report to review or compare later.

> **Project status** — The software is complete and runs with a virtual belt. The ESP32 belt is still to be connected. Rhythm labels are experimental and intended for wellness tracking only.

[Run the project](#run-the-project) · [Project documents](#project-documents) · [Tech stack](#tech-stack) · [Development roadmap](#development-roadmap) · [System architecture](#system-architecture) · [API and WebSocket messages](#api-and-websocket-messages) · [Network and deployment](#network-and-deployment)

## Run the project

You need [Node.js](https://nodejs.org/) 22.12 or newer and MySQL 8, running on the same computer. Run these commands in the repository root.

**Once:**

1. Run `npm install`.
2. Run `npm run setup`. The first run creates `server/.env` and may stop because it has no MySQL password. Put your MySQL user and password in that file as `DB_USER` and `DB_PASSWORD`, then run it again.
3. Note the **pairing code** that it prints. Run `npm run setup` again if you need a new one.

**Each time,** open three terminals and run one command in each:

```powershell
npm run dev:server
npm run dev:simulator
npm run dev:client
```

Open <http://127.0.0.1:5173>, create an account, and link belt `CB-10001` with the pairing code. Then press **Start**. The virtual belt's terminal has keys to cause faults:

| Key | Fault |
| --- | --- |
| `c` | Loosen the belt. Press `c` again to fix it. |
| `g` | Lose one second of data |
| `x` | Drop the belt's connection for five seconds |
| `q` | Quit |

The dashboard follows your device's light or dark setting. The **Dark mode** / **Light mode** button in the menu changes it for that browser.

Password reset links appear in the server's terminal until you fill in the `SMTP_` settings in `server/.env`.

| Command | What it does |
| --- | --- |
| `npm test` | Runs the automated tests. They use a separate database, `cardioband_db_test`. |
| `npm run belt -- add CB-10002` | Adds a belt and prints its key and pairing code |
| `npm run evaluate` | Checks beat detection against real annotated recordings (90 MB download) |
| `npm run build` | Builds the dashboard. The server then serves it at port 5000, without `dev:client`. |

## Project documents

| Document | What it covers | Markdown | PDF |
| --- | --- | --- | --- |
| Software Requirements Specification (SRS) | System behavior, interface contracts and 12 acceptance tests | [Read the SRS](docs/01-SRS.md) | [SRS PDF](output/pdf/CardioBand-SRS.pdf) |
| Product Requirements Document (PRD) | User journeys, product priorities and success measures | [Read the PRD](docs/02-PRD.md) | [PRD PDF](output/pdf/CardioBand-PRD.pdf) |
| Step-by-step implementation plan | 29 steps across six phases, starting with a local WebSocket demo | [Read the plan](docs/03-Implementation-Plan.md) | [Plan PDF](output/pdf/CardioBand-Implementation-Plan.pdf) |
| Hardware handoff | How to connect the ESP32: identity, network, messages and checks | [Read the guide](docs/04-Hardware-Handoff.md) | |
| Beat detection | Method, results on 48 real recordings, limits | [Read the results](docs/05-Beat-Detection.md) | |
| Test results | Outcome of acceptance tests T01 to T12 | [Read the results](docs/06-Test-Results.md) | |

## Tech stack

| Area | Technology | Role |
| --- | --- | --- |
| Web app | React, Vite, JavaScript | Responsive dashboard, session controls and report history |
| Interface | Tailwind CSS | Accessible forms, buttons, dialogs and status indicators |
| Live ECG | HTML5 Canvas, `requestAnimationFrame` | Draw the scrolling waveform from a fixed-size sample buffer |
| Reports | Recharts, jsPDF, jsPDF-AutoTable | Compare saved sessions and export PDF reports |
| Device pairing | `html5-qrcode` | Scan the QR code on the belt enclosure |
| Backend | Node.js, Express | REST API, session management and ECG processing |
| Real-time connection | [Browser WebSocket API](https://developer.mozilla.org/en-US/docs/Web/API/WebSocket), [ws](https://github.com/websockets/ws) on Node.js, [ArduinoWebSockets](https://github.com/Links2004/arduinoWebSockets) on ESP32 | Exchange commands, device status and batches of ECG samples |
| Accounts | JWT, bcrypt, Nodemailer | Authenticate users, hash passwords and email reset links |
| Storage | MySQL, `mysql2` | Store accounts, device ownership, sessions and comparisons |
| Firmware | Arduino IDE, WiFiManager, ArduinoWebSockets | Configure Wi-Fi, collect timestamped samples and report electrode contact |
| Hardware | ESP32 DevKit V1, AD8232, elastic chest belt with dry electrodes | Capture the ECG signal without adhesive pads or hanging wires |
| Power | 3.7 V LiPo battery, TP4056 charger, 5 V boost module, slide switch | Power the clip-on unit |

## Development roadmap

**First demo goal** — Start and stop a simulated recording from the browser. This lets the web and hardware teams work independently using the same [message format](#websocket-messages).

### Phase 1 — Learn WebSocket basics

- [x] Connect a React page to a local Node.js `ws` server.
- [x] Send a test message and display the server's reply.
- [x] Stop the server and verify that the page changes from **Connected** to **Disconnected**.

### Phase 2 — Build a virtual ESP32

- [x] Create a Node.js simulator that connects as a device and waits for `START_SESSION`.
- [x] Stream synthetic ECG samples and test BPM values. Label the dashboard **Simulated data**.
- [x] Draw the trace on Canvas, show the timer and simulate a loose belt.
- [x] Run a 30-second recording, press **End** and verify that the stream and timer stop. Start a second session with a clean graph.

### Phase 3 — Build the web application

- [x] Add MySQL storage, registration, login and email-based password recovery.
- [x] Pair a device by QR code or manual ID entry and verify device ownership on the server.
- [x] Build the responsive dashboard and report history using test sessions.
- [x] Confirm that a returning user skips pairing and sees only their own records.

### Phase 4 — Connect the physical belt

- [ ] Configure Wi-Fi with WiFiManager and authenticate the ESP32 over secure WebSocket (WSS).
- [ ] Read the AD8232 signal and lead-off pins. Send timestamped batches in the simulator's format.
- [ ] Replace the simulator with the ESP32 and repeat the start, stop and contact-loss tests without changing the dashboard.

### Phase 5 — Analyze ECG data and generate reports

- [x] Filter the signal, detect R-peaks and calculate BPM on the server. Check results against annotated test recordings.
- [x] Exclude poor-contact samples from calculations. Report signal quality and flag sessions with insufficient data.
- [ ] Evaluate experimental rhythm labels. They stay off until then.
- [x] Save session summaries and export PDFs.
- [x] Compare two or more sessions and verify that a saved comparison survives deletion of a source report.

### Phase 6 — Test security and reliability before deployment

- [x] Add connection health checks, automatic reconnection and recovery of interrupted sessions.
- [x] Test with two accounts and two devices. Verify that neither user can control the other belt, receive its stream or access its reports.
- [ ] Verify HTTPS, WSS, certificate validation, token expiry and device authentication in staging.
- [ ] Test on mobile and desktop, including camera denial, Wi-Fi loss and device replacement, then deploy.

## System architecture

```text
[AD8232 + ESP32]  or  [Node.js simulator]
                   ↕  WebSocket
          [Node.js + Express + ws]  ↔  [MySQL]
                   ↕  REST + WebSocket
             [React dashboard]
```

Both the browser and the belt connect to the Node.js server. All three use standard WebSocket messages. Using one protocol avoids a [Socket.IO compatibility issue](https://socket.io/docs/v4/) with plain WebSocket clients.

| Channel | Responsibilities |
| --- | --- |
| REST over HTTPS | Accounts, device pairing, report history, deletion and comparison |
| Secure WebSocket (WSS) | Start and stop commands, device status, contact warnings, ECG batches and live BPM |

The server checks ownership before routing each command or subscription. MySQL stores completed reports. The live trace goes directly from the server to the authorized browser.

## User experience

1. **Create an account.** Register with a unique username, email, phone number and confirmed password. Sign in with a username and password. For recovery, request an expiring, single-use link by email.
2. **Pair the belt once.** Scan the enclosure's QR code or enter the device ID manually. Verify possession of the belt before linking it to the account. Returning users go straight to the dashboard. Account settings allow replacement of a belt.
3. **Record a session.** Check the device status and press **Start**. Watch the elapsed time (`HH:MM:SS`), live ECG and BPM. If contact is lost, the dashboard asks the user to adjust the belt and pauses BPM updates.
4. **Review the report.** Press **End** to stop streaming and save the session automatically. The report shows duration, signal quality, average/minimum/maximum BPM, an ECG strip and an experimental rhythm label when enough usable data exists.
5. **Manage history.** Browse dated reports, switch between oldest and newest first, open details, download a PDF or confirm deletion.
6. **Compare sessions.** Select at least two reports to see BPM trends, duration and rhythm summaries side by side. Save a snapshot of the compared metrics so the comparison remains available even if a source report is deleted.

## MySQL database schema

The tables are created by [server/db/migrations/001_initial.sql](server/db/migrations/001_initial.sql) when the server starts: users, password resets, devices, reports, report traces and comparisons. To change them, add a new numbered file. Do not edit one that has already run.

## API and WebSocket messages

### REST API

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/api/auth/register` | Register a new user (`username`, `email`, `phone`, `password`) |
| `POST` | `/api/auth/login` | Authenticate user and return session token + device activation status |
| `POST` | `/api/auth/forgot-password` | Request a single-use email reset link with a generic response |
| `POST` | `/api/auth/reset-password` | Validate and consume the reset token and update the password hash |
| `POST` | `/api/devices/activate` | Verify the pairing request and bind the device to the logged-in user |
| `GET` | `/api/devices/me` | Fetch the user's bound device details |
| `DELETE` | `/api/devices/me` | Unlink the current belt before pairing a replacement |
| `GET` | `/api/reports` | Fetch all saved reports for the logged-in user |
| `GET` | `/api/reports/:id` | Fetch full details of a single report |
| `POST` | `/api/reports` | Save a recovered session from the user's buffered data if it was not already saved |
| `DELETE` | `/api/reports/:id` | Delete a specific report |
| `GET` | `/api/comparisons` | Fetch all saved multi-report comparison reports |
| `GET` | `/api/comparisons/:id` | Fetch a saved comparison snapshot |
| `POST` | `/api/comparisons` | Generate and save a comparison report from selected report IDs |
| `DELETE` | `/api/comparisons/:id` | Delete a saved comparison report |

### WebSocket messages

The browser and the belt each open a connection to `/ws`. The browser logs in with its user token and the belt with its own device key. The printed ID (for example, `CB-10001`) identifies the belt. It proves nothing on its own.

| Message | Direction | Purpose |
| --- | --- | --- |
| `DEVICE_REGISTER` | Device → server | Log a belt in with its ID and key |
| `DEVICE_REGISTERED` | Server → device | Confirm it |
| `CLIENT_SUBSCRIBE` | Browser → server | Log a browser in with its token and follow the user's belt |
| `DEVICE_STATUS` | Device → server → browser | Report contact, and to the browser also online state and session state |
| `START_SESSION` | Browser → server → device | Begin a recording. The server checks the owner and adds the `sessionId` |
| `SESSION_STARTED` | Device → server → browser | Confirm it. The timer starts here |
| `ECG_DATA` | Device → server → browser | A batch of samples with contact state. The server adds `bpm` (or `null`) and `gapMs` |
| `STOP_SESSION` | Browser → server → device | End the recording |
| `SESSION_STOPPED` | Device → server | Confirm it, with the last sequence number |
| `SESSION_SUMMARY` | Server → browser | The result, while it is being saved |
| `REPORT_READY` | Server → browser | The report is saved, with its `reportId` |
| `ERROR` | Server → device or browser | A stable code and a safe message |

The [hardware handoff](docs/04-Hardware-Handoff.md#5-messages) gives the fields and rules for a belt.

For implementation guidance, see the OWASP guides on [WebSocket security](https://cheatsheetseries.owasp.org/cheatsheets/WebSocket_Security_Cheat_Sheet.html) and [password recovery](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html).

## Project structure

```text
cardioband/
├── client/src/
│   ├── pages/          one file for each screen
│   ├── components/     chart, trace, timer, dialogs
│   └── services/       API, WebSocket, session state, PDF
├── server/
│   ├── routes/         REST API
│   ├── websocket/      live sessions
│   ├── services/       accounts, belts, reports, beat detection
│   ├── db/migrations/  database tables
│   └── scripts/        setup, belts, evaluation
├── simulator/          the virtual belt
└── docs/
```

## Network and deployment

The server accepts connections from its own computer only, until you set `HOST` in `server/.env`. With another `HOST` it needs a certificate (`TLS_CERT_FILE` and `TLS_KEY_FILE`). `ALLOW_INSECURE_LAN=1` skips that for bench tests without real recordings. A phone's camera also needs HTTPS to scan the QR code.

Not done yet: deployment to a public host, backups, and a consent and retention policy. Settle those before you store anyone's real recordings.
