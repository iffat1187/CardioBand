# Connecting the ESP32 belt

For the person who builds the hardware. The server, the dashboard and a virtual belt already work. Your firmware has to do what the virtual belt does. The dashboard needs no changes.

The reference is [simulator/virtualBelt.js](../simulator/virtualBelt.js), about 150 lines. When this guide and that file differ, the file is right.

> **Safety.** Test on the bench first, with a signal generator or the ESP32's own synthetic waveform. Do not attach the circuit to a person before your lab supervisor has reviewed it. When it is attached to a person, run it from the battery only, with no charger and no USB cable to a mains-powered computer. The software is not a medical device.

## 1. Run the software

Follow [Run the project](../README.md#run-the-project) and make one recording with the virtual belt. You then know what a working belt looks like.

## 2. Give the belt an identity

```powershell
npm run belt -- add CB-10002
```

This prints a **device key** and a **pairing code**, and saves a QR label in `labels/`.

| Item | Where it goes |
| --- | --- |
| Device key | In the firmware. Keep it in a separate file such as `firmware/secrets.h`, which Git ignores. It is shown once. Run the command again for a new one. |
| Pairing code | On a card for the user. It works once, within 30 days. |
| QR label | On the enclosure. It holds the ID only. |

In the dashboard, an account can have one belt. To move your account from the virtual belt to this one, open **Belt**, unlink the old one, then enter `CB-10002` and its pairing code. For a new code later, run `npm run belt -- code CB-10002`.

## 3. Let the ESP32 reach the server

By default the server accepts connections from its own computer only. On the ESP32, `localhost` means the ESP32, so you need the computer's address on the Wi-Fi network, for example `192.168.0.20` (run `ipconfig` on Windows). Both must be on the same network, and the computer's firewall must allow port 5000.

**For bench tests with synthetic signals only,** set these in `server/.env` and restart the server:

```env
HOST=0.0.0.0
ALLOW_INSECURE_LAN=1
```

**Before any recording of a person,** use encryption instead. Make a certificate for the server's address, set `TLS_CERT_FILE` and `TLS_KEY_FILE`, remove `ALLOW_INSECURE_LAN`, and put the certificate of its issuer in the firmware. The ESP32 must check the certificate, so do not use the library's option to skip it.

With TLS on, use the built dashboard, not `npm run dev:client`. Run `npm run build` once, then open `https://192.168.0.20:5000`.

## 4. Connect

Use [ArduinoWebSockets](https://github.com/Links2004/arduinoWebSockets) (Markus Sattler). The path is `/ws`.

```cpp
webSocket.begin("192.168.0.20", 5000, "/ws");                    // bench test
webSocket.beginSslWithCA("192.168.0.20", 5000, "/ws", CA_CERT);  // encrypted
webSocket.onEvent(onWebSocketEvent);
webSocket.setReconnectInterval(5000);
```

These lines follow version 2.7.3 of the library. They have not been run on a board. Call `webSocket.loop()` often: it also answers the server's pings. A belt that misses them is dropped within 10 seconds.

## 5. Messages

Every message is one JSON text. `deviceId` is accepted in every message but needed only in the first.

### Belt to server

| Message | When | Example |
| --- | --- | --- |
| `DEVICE_REGISTER` | First, on every connection, within 10 s | `{"type":"DEVICE_REGISTER","deviceId":"CB-10002","deviceKey":"…","source":"belt","leadOff":false}` |
| `DEVICE_STATUS` | When electrode contact changes, also while idle | `{"type":"DEVICE_STATUS","leadOff":true}` |
| `SESSION_STARTED` | Within 5 s of `START_SESSION` | `{"type":"SESSION_STARTED","sessionId":"…"}` |
| `ECG_DATA` | Every 20 to 40 ms while recording | `{"type":"ECG_DATA","sessionId":"…","seq":0,"tsMs":0,"sampleRateHz":250,"samples":[2010,2045,2150,2080,2020],"leadOff":false}` |
| `SESSION_STOPPED` | Within 5 s of `STOP_SESSION`, after the last batch | `{"type":"SESSION_STOPPED","sessionId":"…","lastSeq":1499}` |

Use `"source":"simulated"` while the ESP32 sends a made-up waveform. The dashboard and the PDF then say so. Use `"source":"belt"` for the real sensor.

### Server to belt

| Message | What the belt does |
| --- | --- |
| `DEVICE_REGISTERED` | Nothing. Wait for a command. Do not send samples while idle. |
| `START_SESSION` with `sessionId` | Reset `seq` and the clock to 0, send `SESSION_STARTED`, then start sampling. |
| `STOP_SESSION` with `sessionId` | If it is the current session, send what is left, then `SESSION_STOPPED`. Otherwise ignore it. |
| `ERROR` with `code` | Print it. See below. |

### Rules for `ECG_DATA`

- `sessionId` is the one from `START_SESSION`. Batches with another one are ignored.
- `seq` starts at 0 and goes up by 1 for each batch. If you have to drop a batch, still count it. The server then shows a gap instead of joining the trace.
- `tsMs` is the time of the first sample in milliseconds since the session began. Take it when you sample, not when you send. A difference of up to 10 ms from the expected time is accepted.
- `sampleRateHz` stays the same for the whole session. 250 is what the software was tested with. 50 to 1000 is accepted.
- `samples` holds 1 to 100 whole numbers from 0 to 4095, the ESP32's raw 12-bit readings. Do not filter or scale them.
- `leadOff` is `true` when any electrode is off. Keep sending batches, because the time still counts.
- If the connection drops, stop sampling and go back to idle. After reconnecting, register again and wait. Do not resume the old session.

### Errors

| Code | Meaning |
| --- | --- |
| `DEVICE_REFUSED` | The ID is not in the database or the key is wrong. |
| `DEVICE_ALREADY_CONNECTED` | Another belt with this ID is connected. If yours just restarted, wait 10 seconds. |
| `INVALID_FIELDS`, `BAD_MESSAGE` | A field is missing, has the wrong type or is out of range. |

## 6. Sensor

- Connect the AD8232's output to a pin on **ADC1** (GPIO 32 to 39). ADC2 cannot be read reliably while Wi-Fi is on.
- Read `LO+` and `LO−` as digital inputs. Either one high means that an electrode is off. Check this against your module, because it depends on the electrode setup.
- Sample from a hardware timer into a buffer, and send from the main loop. Sending inside the timer makes the sample times uneven.
- Send the real rate. If you measure 248 samples per second, send `248`, or BPM is off by the same amount.

## 7. Check it, in this order

1. **Synthetic waveform from the ESP32, `"source":"simulated"`.** The dashboard shows the belt online. Start, a 30-second recording and End work. The report says **Complete** with 100% usable signal. A lower figure means lost or late batches.
2. **Contact.** Trigger lead-off while idle: Start is blocked. Trigger it while recording: the warning appears, BPM goes blank and the stretch is shaded.
3. **Power off during a recording.** The report is saved as **Partial**. After power returns, the belt comes online and waits.
4. **Known signal from a generator, `"source":"belt"`.** At 60 and 120 beats per minute, BPM is within 2 of the setting.
5. **Two starts in a row.** The second recording starts with an empty graph and at zero.

Write down the firmware version, the measured sample rate and the result of each check. They complete the open rows in [Test results](06-Test-Results.md).
