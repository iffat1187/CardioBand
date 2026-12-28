# CardioBand Software Requirements Specification

Draft 1.0 for PulseCraft, CSE382 Embedded Systems, Southeast University. This specification defines the planned prototype and its acceptance tests. No test results or clinical performance claims are implied.

## 1. Scope and system boundaries

A wearer starts a short electrocardiogram (ECG) recording from a browser and receives a dated summary. The system must preserve which device produced the data, when the recording occurred and which intervals were usable.

### Release boundaries

| Milestone | Included | Evidence needed |
| --- | --- | --- |
| First demo | Local browser, Node.js server and a virtual ESP32. Synthetic data only. | A 30-second recording, a contact warning and a clean restart. |
| Course prototype | Accounts, pairing, physical device on a bench, reports, comparison and fault handling. | Test cases T01–T12 with evidence. Record any blocked hardware work separately. |
| Deferred | Clinical interpretation, emergency alerts, continuous monitoring, clinician portal and public use with real health records. | Independent evaluation and a separate release decision. |

### Actors and interfaces

| Actor or component | Responsibility |
| --- | --- |
| Account holder | Pair a device, record, review, export, compare and delete their own reports. |
| Device or simulator | Open an outbound WebSocket, identify the source, receive commands and send timed sample batches with contact status. |
| React client | Display connection states and live samples, accept commands and produce PDFs from authorized report data. |
| Node.js service | Authorize connections, direct commands, validate batches, compute metrics and finalize each session once. |
| MySQL and mail service | Persist ownership and reports. Send account recovery links without including recording data. |

### Baseline and interpretation

The [project README at 3266012](https://github.com/iffat1187/CardioBand/blob/3266012844cb614248f54d7672669a2ead606514/README.md) defines the stack. The CardioBand proposal, pp. 1–5, supplies the use case and hardware budget. The UI/UX specification, pp. 1–4, supplies routes, accessibility and failure cases.

“Shall” marks a proposed acceptance requirement. Session IDs, acknowledgements, timeouts and measurement targets below refine the README for review. The hardware budget is BDT 3,000, with BDT 2,740 estimated for parts.

## 2. Accounts, ownership and pairing

A visible device ID lets a user find a belt. Pairing also requires proof of possession. The device uses a separate credential when connecting to the server.

### Functional requirements

| ID | Required behavior | Verification |
| --- | --- | --- |
| FR-01 | Registration shall require a unique username and email, phone, password and matching confirmation. Store only a bcrypt password hash. | Reject duplicates and mismatches. Inspect a test row for the hash. |
| FR-02 | Login shall verify username and password, issue an expiring user token and route unpaired users to activation and paired users to the dashboard. | Test both routes. Expired credentials cannot open a protected view. |
| FR-03 | Recovery shall return the same public response for known and unknown accounts. Email an expiring single-use link to the registered address. | Redeem once, retry, then try an expired link. Only the first valid request changes the hash. |
| FR-04 | Activation shall support camera and manual entry, validate the CB-XXXXX format with five digits, show the ID and require confirmation. | Deny camera access, enter an invalid ID, then enter CB-10001. No binding occurs before confirmation. |
| FR-05 | The server shall verify possession and atomically enforce one current owner per belt and one belt per account for this release. | Two users claim one test device concurrently. Exactly one binding succeeds. |
| FR-06 | Unlinking shall require confirmation, block during recording, revoke the old subscription and retain the account’s prior reports. | Replace a belt. The old device no longer receives commands and earlier reports remain accessible. |
| FR-07 | The server shall authenticate browser and device independently, authorize each action and disconnect expired or revoked sessions. | A second account cannot subscribe, start, stop, read, export, compare or delete another account’s data. |

### Proposed pairing mechanism

For the prototype, issue a separate one-time pairing code with each test unit. Store its verifier, expire it after use and rate-limit attempts. Replacement requires a new code. Confirm the distribution and reissue process before physical pairing. Never embed a reusable device credential in the QR label.

Use the [OWASP password recovery guidance](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html) and [WebSocket security guidance](https://cheatsheetseries.owasp.org/cheatsheets/WebSocket_Security_Cheat_Sheet.html) during review.

## 3. Recording and recovery

The server owns session state. The browser shows its own connection, belt availability and electrode contact separately. A connected browser can still have an offline belt.

### Session requirements

| ID | Required behavior | Verification |
| --- | --- | --- |
| FR-08 | The dashboard shall disable Start unless the owner is authorized, the device is online and idle, and contact is good. | Block offline and loose-belt starts. Recheck on the server. |
| FR-09 | Start shall create one session ID and enter Starting. Only an acknowledged start begins the HH:MM:SS timer and opens the graph. | Double-click Start or repeat the request. One device starts and one session exists. |
| FR-10 | The device shall supply ordered batches with sequence numbers, capture timestamps, sample rate and contact state. The server shall reject stale or duplicate data. | Replay a batch, skip one and inject a prior session ID. Only the gap affects coverage. |
| FR-11 | The browser shall draw a scrolling trace and show available BPM. When contact fails, show an adjustment warning, leave a visible gap and clear BPM. | Inject a large lead-off spike. It never appears in the maximum BPM or rhythm calculation. |
| FR-12 | End shall stop acquisition, freeze elapsed time and save exactly one report after finalization. An unconfirmed save shall remain visibly pending or failed. | Repeat End and retry a failed write. Both calls resolve to the same report ID. |
| FR-13 | On an unexpected disconnect, the server shall close the recording as partial if it holds samples. Empty sessions shall yield a clear failure without a report. | Drop each connection separately. Reconnecting retrieves the partial result without silently resuming. |

### State transitions

- **Idle to starting.** The server reserves the device. If no acknowledgement arrives within a proposed five seconds, cancel the request, stop any late start and report the timeout.
- **Recording to poor contact.** Time keeps running. Resume usable measurements after contact returns and the analysis window is valid again. End remains available.
- **Stopping to saved.** Wait for the final batch and stop acknowledgement. If the device disappears, mark available data partial. Never join a later session to the interrupted trace.
- **Recovery.** A disconnected device stops local acquisition. After reconnecting it returns to idle and waits for a fresh command.

## 4. Analysis, reports and data

A session can have a usable trace without enough beats to compute a rate. The report must distinguish an unavailable value from zero and an interrupted recording from a completed one.

### Functional requirements

| ID | Required behavior | Verification |
| --- | --- | --- |
| FR-14 | The server shall derive BPM from valid beat times, exclude gaps and lead-off intervals and leave unsupported values null. | A synthetic one-second beat interval yields 60 BPM. No interval crosses a gap. |
| FR-15 | A report shall show source, start time, duration, completion status, coverage, available average/minimum/maximum BPM and a trace strip with gaps. | Compare the saved record, detail page and PDF for identical values and units. |
| FR-16 | History shall show only owned records, initially oldest first, with date sorting, pagination, detail and confirmed deletion. | Reverse the sort, reopen a report, cancel deletion, then confirm and verify removal. |
| FR-17 | Comparison shall require at least two distinct owned session reports. Save a dated snapshot of metrics and disclose retained values before source deletion. | Reject duplicate IDs or mixed owners. Delete a source and reopen the unchanged comparison. |
| FR-18 | Both report types shall support PDF export and deletion. Each export shall include provenance, status and the wellness disclaimer. | Export simulated, partial and comparison examples. Verify readable print and explicit source labels. |

### Proposed calculation rules

Calculate coverage as 100 × usable sampled time / elapsed recording time. Count each interval once and leave missing or flagged time in the denominator. A 30-second trial with six seconds of lost contact and no other gaps gives 80%. Mark zero-duration coverage unavailable.

Use valid consecutive R-peak intervals within continuous data. For a test interval in milliseconds, BPM equals 60,000 divided by that interval. Define the trial average as the arithmetic mean of valid interval rates. Round only for display. Coverage measures availability, not diagnostic accuracy.

### Data model changes from the README draft

Keep users, devices, reports and comparison_reports. Add unique session IDs, source type, algorithm version, UTC timestamps and a gap record. Keep credential verifiers and expiring reset tokens separate. Store session metrics in indexed fields and trace samples in bounded chunks. A unique report key on session ID prevents duplicate saves.

## 5. Interface contracts

Use REST for account and report operations and standard WebSocket for the live session. Paths below share the /api prefix. Return structured errors with a stable code, safe message and request ID.

### REST operations

| Method and path | Request and result |
| --- | --- |
| POST /auth/register, /auth/login | Submit registration fields or login credentials. Return account creation status or a user token and pairing state. |
| POST /auth/forgot-password, /auth/reset-password | Request email delivery or submit the reset token and new password. Never echo the token. |
| POST /devices/activate | Supply deviceId and possession proof. Return the confirmed binding. Reject stale or conflicting claims. |
| GET, DELETE /devices/me | Return or revoke the current binding for the authenticated user. |
| GET, POST /reports | List owned reports or request recovery by sessionId from the server buffer. Ignore client-supplied metrics. |
| GET, DELETE /reports/:id | Retrieve an owned report for display or export, or delete it after confirmation. |
| GET, POST /comparisons | List snapshots or supply distinct report IDs to create an owned snapshot. |
| GET, DELETE /comparisons/:id | Retrieve or delete an owned snapshot independently of its sources. |

### WebSocket exchange

1. **Connect.** DEVICE_REGISTER authenticates the device. CLIENT_SUBSCRIBE authenticates the browser. DEVICE_STATUS reports availability and contact, including changes while idle.
2. **Start.** The browser sends START_SESSION with deviceId and requestId. The server verifies ownership, assigns sessionId and forwards the command. The device returns SESSION_STARTED.
3. **Stream.** ECG_DATA carries the first sample’s elapsed time, batch sequence starting at zero and the sample rate in Hz. The server adds BPM or null for display.
4. **End.** STOP_SESSION carries sessionId. SESSION_STOPPED confirms the last sequence. After a successful write, REPORT_READY identifies the saved report. ERROR returns a safe code on failure.

```json
{"type":"ECG_DATA","deviceId":"CB-10001","sessionId":"s1",
 "seq":0,"tsMs":0,"sampleRateHz":250,
 "samples":[2010,2045,2150,2080,2020],"leadOff":false}
```

The acknowledgement and report events extend the README examples. Proposed HTTP outcomes include 400 for malformed input, 401 for missing authentication, 404 for unavailable records, 409 for state conflicts and 429 for throttling.

## 6. Quality requirements and acceptance

The numerical targets below are proposed engineering checks. Record the browser, network, hardware, software revision and test inputs alongside measured results. No threshold establishes clinical accuracy.

### Non-functional requirements

| ID | Acceptance condition |
| --- | --- |
| NFR-01 | With a 250 Hz simulator sending five samples every 20 ms, target 60 frames per second on a 60 Hz display and p95 arrival-to-paint under 100 ms over 60 seconds. Record actual values. |
| NFR-02 | Keep at most ten seconds of live samples in the browser. In ten consecutive trials verify a bounded buffer, one active subscription and no prior-session trace. |
| NFR-03 | Use HTTPS and WSS outside synthetic loopback tests. Reject invalid certificates, unapproved browser origins, unauthorized messages and oversized packets. Exclude tokens and ECG payloads from logs. |
| NFR-04 | Design for [WCAG 2.1 AA](https://www.w3.org/TR/WCAG21/). Check keyboard navigation, focus, text alternatives, contrast and labeled statuses at 360 px and 1280 px. |
| NFR-05 | Detect lost connections within a proposed 15 seconds. Retry with increasing delays, reauthenticate and retrieve the saved state before re-enabling controls. |

### Acceptance test index

| Test | Scenario | Coverage |
| --- | --- | --- |
| T01 | Register, reject duplicate, sign in and verify routing | FR-01, FR-02 |
| T02 | Use, expire and replay a reset link | FR-03 |
| T03 | Deny camera, pair manually, race two claims and replace the belt | FR-04–FR-06 |
| T04 | Try another account’s device, reports and mixed comparison | FR-07, NFR-03 |
| T05 | Test offline, timeout, double Start and 30-second recording | FR-08, FR-09 |
| T06 | Replay packets, introduce gaps and lose belt contact | FR-10, FR-11 |
| T07 | Retry End and a failed database write | FR-12 |
| T08 | Disconnect browser or belt, then reconnect | FR-13, NFR-05 |
| T09 | Check known beat intervals, coverage and missing values | FR-14, FR-15 |
| T10 | Sort, export, delete and inspect a retained comparison | FR-16–FR-18 |
| T11 | Measure frame timing, buffer size and repeated runs | NFR-01, NFR-02 |
| T12 | Review mobile, desktop, keyboard and printed output | NFR-04, FR-18 |

Release evidence should identify each test as passed, failed or blocked and link to a sanitized log, screenshot or report. Keep unvalidated rhythm classifications disabled.
