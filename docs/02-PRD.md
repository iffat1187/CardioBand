# CardioBand Product Requirements Document

Draft 1.0 for PulseCraft, CSE382 Embedded Systems, Southeast University. This product brief defines the course prototype, the first demonstration and the decisions still open to the team.

## 1. Product opportunity and priorities

Someone feels an unfamiliar heartbeat at home. By the time they can describe it to another person, the sensation may have passed. CardioBand aims to help them capture a short, dated ECG trace and keep a clear record of what the belt could measure.

### Who benefits

| Person | Job to be done | What success looks like |
| --- | --- | --- |
| First-time wearer | Connect the correct belt without learning its electronics. | They can identify the paired belt and recover if the camera is blocked. |
| Returning wearer | Start a short recording promptly and know whether the signal is usable. | They see the timer start, know when to adjust the belt and can stop at any time during recording. |
| Report reader | Understand when a session occurred and whether part of the signal is missing. | They can see the source, duration, gaps and available metrics in a file shared by the wearer. |

### Release choices

| Priority | Commitment | Limit |
| --- | --- | --- |
| P0 • First demonstration | Browser controls, virtual ESP32, scrolling trace, test BPM, timer, lead-off warning and restart. | Synthetic data on one computer. No account or hardware dependency. |
| P1 • Course prototype | Accounts, verified pairing, bench device, safe session recovery, report history, PDF export and comparisons. | Verify with test data. One paired belt per account at a time. |
| P2 • Evaluation | Candidate rhythm labels and longer-duration performance studies. | Keep labels hidden until the team defines and evaluates their accuracy. |

The project excludes emergency response, treatment recommendations, continuous monitoring and a clinician account system. A reader can receive a PDF from the wearer without having dashboard access.

### Constraints

The proposal budgets BDT 2,740 of BDT 3,000 for hardware, leaving BDT 260 before price changes. Hosting, email delivery and test equipment need separate estimates. The software must remain demonstrable if the physical belt is delayed.

## 2. From first login to a saved recording

The primary task is to capture a session with minimal navigation. Keep setup separate from the recurring recording flow. The dashboard is the home screen after pairing.

### Screen requirements

| Screen | User action and response | Recovery path |
| --- | --- | --- |
| Register and login | Create an account or sign in. Use a centered form up to 420 px wide, labeled fields and password visibility controls. | Preserve non-sensitive entries after errors. Offer an email reset link and a clear path back to login. |
| Add device | Show Scan QR, Confirm ID and Ready. Display the scanned ID before binding and verify possession. | Offer manual entry, explain invalid codes and handle an already-linked belt without revealing its owner. |
| Dashboard | Place device status above Start, End, elapsed time and large BPM digits. Show the trace on a full-width grid at least 280 px high. | Explain why Start is disabled. Keep End available during contact loss. |
| Session result | Show duration, completion state, source, coverage, BPM range and trace immediately below the chart. | If saving fails, preserve the session ID and offer Retry. Show partial data explicitly. |
| Device settings | Show the current belt and offer confirmed replacement while idle. | Preserve past reports and return to the pairing flow. |

### Proposed dashboard copy

| Condition | Message | Available action |
| --- | --- | --- |
| Browser online, belt offline | “Belt offline. Check power and Wi-Fi.” | Retry connection |
| Waiting for belt | “Starting recording…” | Wait for confirmation or retry after timeout |
| Contact lost | “Adjust the belt. BPM is paused.” | Adjust belt or End |
| Connection lost | “Recording interrupted. Checking saved data…” | Reconnect and review |
| No usable intervals | “Too little usable signal to calculate BPM.” | Review gaps or try again |

### Story acceptance

A returning user with a paired, ready belt can start in one action. The timer starts only after acknowledgement. Ending twice produces one report. During a simulated session the label “Simulated data” stays visible on the dashboard, in history and on the PDF.

## 3. Reports, comparisons and trust

A saved recording must remain understandable after the dashboard closes. Use the same terms and units in history, detail views, comparisons and exports.

### Report experience

1. **Find a recording.** Show date, local time and time zone, duration, source, average BPM and completion status. Use a desktop table and mobile cards. Default to oldest first with an obvious newest-first toggle and pagination.
2. **Review the evidence.** Show signal coverage and gaps beside the trace. Display an em dash and an explanation for unavailable values. Label partial recordings separately from poor contact.
3. **Compare recordings.** Enable Compare Selected after two distinct sessions are selected. Show a sticky count, a chronological BPM range chart and a side-by-side table. Keep missing readings blank with a legend. Identify simulated sources.
4. **Export.** Produce a print-friendly A4 or Letter PDF with device reference, date, time zone, status, source and available metrics. Include a trace strip for a single recording and a dated matrix for a comparison. Omit email and phone.
5. **Delete.** Ask for confirmation and identify what will disappear. Explain that existing comparisons retain copied summary values and can be deleted separately. Remove deleted items from the current view.

### Example report using synthetic data

| Field | Example | Meaning |
| --- | --- | --- |
| Source and status | Simulated • Complete | The recording reached End. |
| Duration and coverage | 30 seconds • 80% | Six seconds lacked usable contact. |
| Average / min / max | 60 / 60 / 60 BPM | Valid synthetic beats were one second apart. |
| Rhythm | Not evaluated | Rhythm classification is disabled. |

### Visual and accessibility standard

Use off-white surfaces, deep slate text and a teal waveform on a dark grid. Offer a dark look with the same layout, following the device until the person picks one. Pair all statuses with words and icons. Use tabular digits for BPM and elapsed time. Provide keyboard focus, accessible controls and a text summary of the graph. Announce changes in state without reading every sample aloud.

Display this message in the app and exports. “For informational and wellness tracking only. CardioBand does not provide a medical diagnosis.”

### Where to find the requirements and build steps

| Product goal | SRS references | Plan steps |
| --- | --- | --- |
| Access and pair the correct device | FR-01–FR-07, NFR-03 | 10–14, 26 |
| Start, monitor and recover a recording | FR-08–FR-13, NFR-01, NFR-02, NFR-05 | 01–09, 15–19, 25 |
| Review, compare and export results | FR-14–FR-18, NFR-04 | 20–24, 27–29 |

## 4. Success measures and release decisions

These are proposed targets for a supervised course demonstration. Use synthetic data in usability tests. Record failures and requested assistance alongside the counts. A small pilot cannot establish medical validity.

### Proposed evaluation

| Outcome | How to measure | Target |
| --- | --- | --- |
| Onboarding | Give five first-time testers a test account and pairing kit. Deny camera permission in two trials. | At least four pair unassisted within two minutes. Both fallback trials can finish. |
| Recording | Ask each tester to start, adjust after a warning, end and open the result. | At least four of five complete without help. No duplicate reports. |
| Comprehension | Show a simulated interrupted report and ask what the source and missing interval mean. | All five recognize synthetic data and avoid interpreting missing BPM as zero. |
| Reliability | Repeat ten 30-second simulated sessions and inspect saved IDs, source and timer resets. | Ten distinct reports and no stale graph or timer. |
| Isolation | Use two accounts, each with its own belt, and attempt cross-account actions. | Zero unauthorized reads, streams, changes or commands. Any failure blocks release. |

### Decisions before the course demonstration

| Question | Proposed direction | Evidence needed |
| --- | --- | --- |
| How will a wearer prove possession? | Use a separate one-time pairing code. | Demonstrate activation, replacement and code reissue. |
| Can the selected belt and AD8232 module work together? | Keep the simulator available and validate the exact module on a bench. | Record the circuit review, contact behavior and signal quality. |
| How long are records kept? | Use disposable test accounts for the demo. | Agree retention, deletion and consent before collecting real recordings. |
| What can the team claim? | Report measured system behavior and clearly labeled limitations. | Keep a test log. Do not claim clinical performance or launch readiness. |

### Release review

Demonstrate the P0 journey first. For P1, review SRS tests T01–T12 and separately name any hardware or privacy item still blocked. A simulated demo may proceed with the physical milestone visibly pending.

This brief draws on the CardioBand proposal, pp. 1–5, the PRD & UI/UX Specification, pp. 1–4, and the [project roadmap](https://github.com/iffat1187/CardioBand/blob/3266012844cb614248f54d7672669a2ead606514/README.md#development-roadmap).
