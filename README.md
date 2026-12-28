# CardioBand — Wireless IoT ECG & Heart-Rate Monitoring Web Platform

**CardioBand** is a wireless, wearable ECG and heart-rate monitoring system that pairs a compact ESP32-based chest belt with a real-time full-stack web application. Users can activate their device via QR code, record live heart signals over WebSocket without sticky gel pads or hanging wires, generate downloadable health reports, and compare multiple historical sessions to track cardiac trends over time.

---

## Tech Stack

- **Frontend:** React (Responsive UI for Mobile, Tablet, and Desktop), Chart.js / Recharts (Real-Time ECG Graph), `html5-qrcode` (In-App QR Scanner)
- **Backend:** Node.js, Express.js
- **Real-Time Communication:** WebSocket (`ws` / `Socket.IO`)
- **Database:** MySQL
- **Hardware / Firmware:** ESP32 (Arduino IDE), AD8232 ECG Sensor Module, `WiFiManager` Library, Elastic Heart Rate Chest Belt, 3.7V Li-Po Battery, TP4056 Charger + 5V Step-Up Boost Module, Mini Slide Switch

---

## Core Features & Application Flow

### 1. User Authentication & Account Recovery

- **Registration Page:**
  - New users create an account with the following fields:
    - `Username` (unique)
    - `Email`
    - `Phone Number`
    - `Password`
    - `Confirm Password`
  - Validates matching passwords and unique credentials before storing hashed passwords in MySQL.

- **Login Page:**
  - Authenticates registered users using `Username` and `Password`.
  - Includes a **Forgot Password** option directly on the login screen.

- **Forgot Password Flow:**
  1. The user enters their `Username` and submits for verification.
  2. The backend queries MySQL to check whether the username exists.
  3. If a match is found, the `New Password` and `Confirm Password` input fields dynamically unlock on the same page.
  4. Once the user submits the matching new password, the database updates the password hash and redirects the user back to the **Login Page**.

---

### 2. One-Time Device Activation (QR Code Onboarding)

- **First-Time Login:**
  - After logging in, the system checks MySQL to see if a CardioBand device is already bound to the user's account.
  - If no device is linked, the user is directed to the **Add Device** page.
- **QR Code Scanning & Binding:**
  - Clicking **Add Device** opens the browser's camera inside the web app via an embedded QR scanner (requires HTTPS in production).
  - Scanning the QR sticker on the CardioBand enclosure extracts the device's hardcoded unique Device ID (e.g., `CB-10001`).
  - The user confirms activation, and the backend binds that `device_id` to the user's `user_id` in MySQL.
- **Permanent Dashboard Routing:**
  - Once activated, the user is redirected to the **Main Dashboard**.
  - On every subsequent login, the **Add Device** step is skipped and the user lands directly on the **Main Dashboard**.

---

### 3. Main Dashboard — Live Heart Rate & ECG Measurement

The permanent home screen for authenticated users with an activated device:

- **Device Connection Status:** Displays whether the user's linked CardioBand ESP32 is currently `Online` or `Offline` via WebSocket, along with belt-fit / lead-off warnings if skin contact is lost.
- **Start Button:**
  - Sends a `START` command over WebSocket specifically to the user's linked ESP32 device.
  - Starts a live session timer displayed next to the control showing elapsed **Hours : Minutes : Seconds (`HH:MM:SS`)**.
- **Real-Time ECG Graph & BPM:**
  - Streams live electrical heart signal data from the ESP32 through the Node.js WebSocket server directly to the frontend.
  - Renders a live moving ECG waveform graph below the controls alongside real-time BPM (Beats Per Minute).
- **End Button:**
  - Sends a `STOP` command to the ESP32 and freezes the session timer.
  - Processes the recorded session and immediately displays the **Full Session Report** below the graph (duration, average/min/max BPM, rhythm status: Normal / Fast / Slow / Irregular, and ECG summary).
  - **Auto-Save & Download:** Every completed report is automatically saved in MySQL and includes a **Download** button (PDF export).

---

### 4. All Reports (History & Management)

A dedicated section displaying every saved report for the logged-in user:

- **Chronological History:** Lists all past reports from oldest to most recent (with exact recording date, time, duration, average BPM, and status).
- **View Report:** Open any report to inspect its full details and recorded ECG summary.
- **Download Report:** Export any saved report for offline viewing or sharing with a doctor.
- **Delete Report:** Permanently remove any unwanted individual or comparison report from both the UI and MySQL.

---

### 5. Multi-Report Comparison

Built directly into the **All Reports** section to track cardiac progress over time:

- **Flexible Multi-Select:** Users can select **2, 3, 4, or any number of reports** using checkboxes.
- **Generate Comparison Report:** Clicking **Compare Selected** generates a brand-new **Comparison Report** summarizing side-by-side metrics across all selected dates/times (BPM trends, resting vs. elevated episodes, rhythm stability, and duration comparisons).
- **Persistent & Downloadable:**
  - Automatically saved as a new record in MySQL so it can be revisited later.
  - Includes a **Download** option (PDF export) and a **Delete** option.

---

## Hardware-to-Website Connection Flow

```text
[Elastic Chest Belt + AD8232 Sensor]
                │
                ▼
     [ESP32 Dev Board (Wi-Fi)]  ──► WiFiManager Setup Portal (First-time Wi-Fi config)
                │
                │  WebSocket (Device registers with hardcoded Device ID, e.g., CB-10001)
                ▼
  [Node.js + Express + WebSocket Server] ◄──► [MySQL Database]
                │
                │  WebSocket (Isolated channel routed strictly to bound user_id)
                ▼
       [React Web Dashboard]
```

1. **ESP32 Wi-Fi Provisioning:** On initial power-up without saved credentials, the ESP32 creates a temporary setup hotspot (`CardioBand_Setup`) via `WiFiManager`. The user enters their Wi-Fi credentials once; the ESP32 saves them in flash memory and connects to the internet automatically on future startups.
2. **Channel Isolation:** Once online, the ESP32 connects to the Node.js WebSocket server and registers under its hardcoded Device ID (`CB-10001`).
3. **Command & Stream Routing:** When the logged-in user clicks **Start**, the backend verifies ownership in MySQL, routes `START` exclusively to that device's WebSocket channel, and forwards incoming ECG packets solely to that user's browser session.

---

## MySQL Database Schema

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
  avg_bpm INT NOT NULL,
  min_bpm INT NOT NULL,
  max_bpm INT NOT NULL,
  rhythm_status ENUM('Normal', 'Fast', 'Slow', 'Irregular') NOT NULL,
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

---

## API & WebSocket Endpoints

### REST API

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/api/auth/register` | Register a new user (`username`, `email`, `phone`, `password`) |
| `POST` | `/api/auth/login` | Authenticate user and return session token + device activation status |
| `POST` | `/api/auth/verify-username` | Check if `username` exists in MySQL for Forgot Password flow |
| `POST` | `/api/auth/reset-password` | Update password for verified username |
| `POST` | `/api/devices/activate` | Bind scanned `device_id` to the logged-in user |
| `GET` | `/api/devices/me` | Fetch the user's bound device details |
| `GET` | `/api/reports` | Fetch all saved reports for the logged-in user |
| `GET` | `/api/reports/:id` | Fetch full details of a single report |
| `POST` | `/api/reports` | Save a newly completed measurement report |
| `DELETE` | `/api/reports/:id` | Delete a specific report |
| `GET` | `/api/comparisons` | Fetch all saved multi-report comparison reports |
| `POST` | `/api/comparisons` | Generate and save a comparison report from selected report IDs |
| `DELETE` | `/api/comparisons/:id` | Delete a saved comparison report |

### WebSocket Events

| Direction | Event / Type | Payload | Purpose |
| :--- | :--- | :--- | :--- |
| ESP32 -> Server | `DEVICE_REGISTER` | `{ deviceId }` | Registers the ESP32 online under its channel |
| Client -> Server | `CLIENT_SUBSCRIBE` | `{ token }` | Authenticates browser and subscribes to bound device |
| Client -> Server -> ESP32 | `START_SESSION` | `{ deviceId }` | Starts ECG signal streaming from ESP32 |
| ESP32 -> Server -> Client | `ECG_DATA` | `{ deviceId, value, bpm, leadOff, ts }` | Streams real-time ECG waveform and BPM |
| Client -> Server -> ESP32 | `STOP_SESSION` | `{ deviceId }` | Stops streaming and triggers report generation |

---

## Project Structure

```text
cardioband/
├── client/                     
│   ├── src/
│   │   ├── pages/
│   │   │   ├── Register.jsx
│   │   │   ├── Login.jsx
│   │   │   ├── ForgotPassword.jsx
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
│   ├── websocket/
│   │   └── wsServer.js
│   ├── middleware/
│   │   └── authMiddleware.js
│   ├── server.js
│   └── package.json
├── firmware/                   
│   └── cardioband_esp32.ino
└── README.md
```

---

## Local Setup & Installation

### 1. Database Setup

1. Start your MySQL server and execute the SQL schema provided above.
2. Seed your hardcoded Device ID into the `devices` table:

```sql
INSERT INTO devices (device_id) VALUES ('CB-10001');
```

### 2. Backend Setup (`server/`)

```bash
cd server
npm install
```

Create a `.env` file inside `server/`:

```env
PORT=5000
DB_HOST=localhost
DB_USER=root
DB_PASSWORD=your_mysql_password
DB_NAME=cardioband_db
JWT_SECRET=your_jwt_secret_key
```

Run the backend server:

```bash
npm run dev
```

### 3. Frontend Setup (`client/`)

```bash
cd client
npm install
```

Create a `.env` file inside `client/`:

```env
VITE_API_URL=http://localhost:5000/api
VITE_WS_URL=ws://localhost:5000
```

Run the frontend application:

```bash
npm run dev
```

### 4. ESP32 Firmware Setup (`firmware/`)

1. Open `firmware/cardioband_esp32.ino` in the **Arduino IDE**.
2. Install the required libraries: `WiFiManager` (by tzapu) and `WebSockets` (by Markus Sattler).
3. Set the backend WebSocket host URL and hardcoded `deviceID` (`CB-10001`).
4. Select **ESP32 Dev Module** and upload the firmware.
5. Power on the device, connect to the `CardioBand_Setup` Wi-Fi hotspot from your phone, and enter your local Wi-Fi credentials.