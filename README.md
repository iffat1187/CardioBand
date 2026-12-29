# CardioBand

**Wireless ECG and heart-rate monitoring with an ESP32 chest belt and a web dashboard.**

CardioBand aims to help people capture a short ECG recording when they feel a change in their heartbeat. A user pairs the belt once, starts a session from a phone or computer, watches the waveform and beats per minute (BPM), then saves a report to review or compare later.

> **Project status** — The simulated demo works on one computer. Accounts, saved reports and firmware are planned. Rhythm labels are experimental and intended for wellness tracking only.

[Run the simulated demo](#run-the-simulated-demo) · [Project documents](#project-documents) · [Tech stack](#tech-stack) · [Development roadmap](#development-roadmap) · [System architecture](#system-architecture) · [API and WebSocket messages](#api-and-websocket-messages) · [Planned local setup](#planned-local-setup)

## Run the simulated demo

You need [Node.js](https://nodejs.org/) 22.12 or newer. Run `npm install` once in the repository root. Then open three terminals there and run one command in each:

```powershell
npm run dev:server
npm run dev:simulator
npm run dev:client
```

Open <http://127.0.0.1:5173> and press **Start**. In the simulator terminal, press a key to cause a fault:

| Key | Fault |
| --- | --- |
| `c` | Loosen the belt. Press `c` again to fix it. |
| `g` | Lose one second of data |
| `x` | Drop the belt's connection for five seconds |
| `q` | Quit |

Run `npm test` for the automated tests. The last recording stays in the server's memory only. The BPM comes from a simple detector that suits the simulated signal, not real ECG data.

## Project documents

| Document (Draft 1.0) | What it covers | Markdown | PDF |
| --- | --- | --- | --- |
| Software Requirements Specification (SRS) | System behavior, interface contracts and 12 acceptance tests | [Read the SRS](docs/01-SRS.md) | [SRS PDF](output/pdf/CardioBand-SRS.pdf) |
| Product Requirements Document (PRD) | User journeys, product priorities and success measures | [Read the PRD](docs/02-PRD.md) | [PRD PDF](output/pdf/CardioBand-PRD.pdf) |
| Step-by-step implementation plan | 29 steps across six phases, starting with a local WebSocket demo | [Read the plan](docs/03-Implementation-Plan.md) | [Plan PDF](output/pdf/CardioBand-Implementation-Plan.pdf) |

## Tech stack

| Area | Technology | Role |
| --- | --- | --- |
| Web app | React, Vite, JavaScript | Responsive dashboard, session controls and report history |
| Interface | Tailwind CSS, shadcn/ui | Accessible forms, buttons, dialogs and status indicators |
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

- [ ] Add MySQL storage, registration, login and email-based password recovery.
- [ ] Pair a device by QR code or manual ID entry and verify device ownership on the server.
- [ ] Build the responsive dashboard and report history using test sessions.
- [ ] Confirm that a returning user skips pairing and sees only their own records.

### Phase 4 — Connect the physical belt

- [ ] Configure Wi-Fi with WiFiManager and authenticate the ESP32 over secure WebSocket (WSS).
- [ ] Read the AD8232 signal and lead-off pins. Send timestamped batches in the simulator's format.
- [ ] Replace the simulator with the ESP32 and repeat the start, stop and contact-loss tests without changing the dashboard.

### Phase 5 — Analyze ECG data and generate reports

- [ ] Filter the signal, detect R-peaks and calculate BPM on the server. Check results against annotated test recordings.
- [ ] Exclude poor-contact samples from calculations. Report signal quality and flag sessions with insufficient data.
- [ ] Evaluate experimental rhythm labels, save session summaries and export PDFs.
- [ ] Compare two or more sessions and verify that a saved comparison survives deletion of a source report.

### Phase 6 — Test security and reliability before deployment

- [ ] Add connection health checks, automatic reconnection and recovery of interrupted sessions.
- [ ] Test with two accounts and two devices. Verify that neither user can control the other belt, receive its stream or access its reports.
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

The following draft covers the main application records. Password reset tokens and device credentials need separate secure storage before authentication is implemented.

```sql
CREATE DATABASE IF NOT EXISTS cardioband_db;
USE cardioband_db;

CREATE TABLE users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  username VARCHAR(50) NOT NULL UNIQUE,
  email VARCHAR(100) NOT NULL UNIQUE,
  phone VARCHAR(20) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE devices (
  id INT AUTO_INCREMENT PRIMARY KEY,
  device_id VARCHAR(50) NOT NULL UNIQUE,
  owner_id INT NULL,
  activated_at TIMESTAMP NULL,
  FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE reports (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  device_id VARCHAR(50) NOT NULL,
  started_at DATETIME NOT NULL,
  ended_at DATETIME NOT NULL,
  duration_seconds INT NOT NULL,
  avg_bpm INT NULL,
  min_bpm INT NULL,
  max_bpm INT NULL,
  rhythm_status ENUM('Normal', 'Fast', 'Slow', 'Irregular') NULL,
  signal_quality_percent DECIMAL(5,2) NULL,
  is_partial BOOLEAN NOT NULL DEFAULT FALSE,
  ecg_data JSON NOT NULL,
  summary TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE comparison_reports (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  title VARCHAR(150) NOT NULL,
  compared_report_ids JSON NOT NULL,
  comparison_summary JSON NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
```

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

The browser and device each open a connection to the same server. Authenticate the browser with a user token and the ESP32 with a separate per-device credential. The printed ID (for example, `CB-10001`) identifies the belt. It cannot prove device identity on its own.

| Message | Direction | Purpose |
| --- | --- | --- |
| `DEVICE_REGISTER` | Device → server | Authenticate a device and associate it with its connection |
| `CLIENT_SUBSCRIBE` | Browser → server | Authenticate the user and subscribe to their paired device |
| `DEVICE_STATUS` | Server → browser | Show whether the paired device is online or offline |
| `START_SESSION` | Browser → server → device | Begin a new recording for the verified owner |
| `ECG_DATA` | Device → server → browser | Send a batch of samples and contact status. The server adds calculated BPM when available |
| `STOP_SESSION` | Browser → server → device | Stop sampling and let the server finalize and save the report |

The demo also uses these messages:

| Message | Direction | Purpose |
| --- | --- | --- |
| `DEVICE_REGISTERED` | Server → device | Confirm that the belt was accepted |
| `DEVICE_STATUS` | Device → server | Report a change in electrode contact |
| `SESSION_STARTED` | Device → server → browser | Confirm that recording began. The timer starts here |
| `SESSION_STOPPED` | Device → server | Confirm the end and give the last sequence number |
| `SESSION_SUMMARY` | Server → browser | Give the unsaved result. `REPORT_READY` follows in phase 3, once reports are saved |
| `ERROR` | Server → device or browser | Give a stable code and a safe message |

**Example exchange** — Each line represents one separate JSON message. The middle line is a simulated device packet.

```jsonl
{"type":"START_SESSION","deviceId":"CB-10001"}
{"type":"ECG_DATA","deviceId":"CB-10001","seq":0,"tsMs":0,"sampleRateHz":250,"samples":[2010,2045,2150,2080,2020],"leadOff":false}
{"type":"STOP_SESSION","deviceId":"CB-10001"}
```

- **Device** — Number batches with `seq` and timestamp the first sample in milliseconds since the session began (`tsMs`). At the example rate of 250 samples per second, five samples cover 20 ms. Test batches of 20–40 ms and tune them on the hardware.
- **Server** — Use sample timing to calculate BPM. Flag gaps in the sequence, exclude batches with `leadOff: true` and send `bpm: null` when the reading is unavailable.
- **Browser** — Keep a bounded buffer of recent samples in a React `useRef`. Draw the waveform on Canvas with `requestAnimationFrame` and update the BPM text separately. Use Recharts for saved trends.

For implementation guidance, see the OWASP guides on [WebSocket security](https://cheatsheetseries.owasp.org/cheatsheets/WebSocket_Security_Cheat_Sheet.html) and [password recovery](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html).

## Planned project structure

```text
cardioband/
├── client/
│   ├── src/
│   │   ├── pages/
│   │   │   ├── Register.jsx
│   │   │   ├── Login.jsx
│   │   │   ├── ForgotPassword.jsx
│   │   │   ├── ResetPassword.jsx
│   │   │   ├── AddDevice.jsx
│   │   │   ├── Dashboard.jsx
│   │   │   └── AllReports.jsx
│   │   ├── components/
│   │   │   ├── QrScannerModal.jsx
│   │   │   ├── EcgLiveChart.jsx
│   │   │   ├── SessionTimer.jsx
│   │   │   ├── ReportCard.jsx
│   │   │   └── ComparisonReportView.jsx
│   │   ├── services/
│   │   │   ├── api.js
│   │   │   └── websocket.js
│   │   └── App.jsx
│   └── package.json
├── server/
│   ├── config/
│   │   └── db.js
│   ├── routes/
│   │   ├── authRoutes.js
│   │   ├── deviceRoutes.js
│   │   ├── reportRoutes.js
│   │   └── comparisonRoutes.js
│   ├── services/
│   │   ├── ecgAnalysis.js
│   │   └── reports.js
│   ├── websocket/
│   │   └── wsServer.js
│   ├── middleware/
│   │   └── authMiddleware.js
│   ├── server.js
│   └── package.json
├── simulator/
│   ├── virtualEsp32.js
│   └── package.json
├── firmware/
│   └── cardioband_esp32.ino
└── README.md
```

## Planned local setup

The simulated demo runs today. See [Run the simulated demo](#run-the-simulated-demo). The later steps describe the intended setup. Use synthetic data only on one computer. Add MySQL in phase 3 and the belt in phase 4.

### 1. Run the local components

Use port `5000` for the local server. The dashboard's optional `client/.env` contains only public connection settings. `VITE_API_URL` is planned for phase 3.

```env
VITE_API_URL=http://localhost:5000/api
VITE_WS_URL=ws://127.0.0.1:5000
```

Use the same local WebSocket URL for the simulator. Reserve unencrypted loopback connections for synthetic testing. Use HTTPS and WSS for real recordings and deployed environments.

### 2. Add persistence and accounts

Run the [draft schema](#mysql-database-schema) in MySQL. Register a test device for the simulator.

```sql
INSERT INTO devices (device_id) VALUES ('CB-10001');
```

Configure the backend in `server/.env`. Supply local values for the blank fields and keep credentials out of Git and the browser bundle.

```env
PORT=5000
DB_HOST=localhost
DB_USER=cardioband_app
DB_PASSWORD=
DB_NAME=cardioband_db
JWT_SECRET=
SMTP_HOST=
SMTP_PORT=
SMTP_USER=
SMTP_PASS=
```

### 3. Switch to the ESP32

1. Stop the simulator before connecting the physical device with the same test ID.
2. Open `firmware/cardioband_esp32.ino` in Arduino IDE. Install WiFiManager by tzapu and WebSockets by Markus Sattler.
3. Configure a WSS endpoint reachable from the ESP32, verify the server certificate and provision the device ID and its own credential. On the ESP32, `localhost` refers to the board itself.
4. Select **ESP32 Dev Module** and upload the firmware.
5. On first power-up, join the `CardioBand_Setup` Wi-Fi hotspot and enter the local Wi-Fi credentials. Confirm that the dashboard shows the paired device as **Online**.
