# Beat detection

How the server gets BPM from the ECG, and how well it does. The code is [server/services/ecgAnalysis.js](../server/services/ecgAnalysis.js), version `qrs-1`. Each report stores the version that made it.

## Method

It follows Pan and Tompkins, *A Real-Time QRS Detection Algorithm* (IEEE Transactions on Biomedical Engineering, 1985), one sample at a time:

1. Band-pass from 5 to 15 Hz, which keeps the R peak and removes most of the slow drift and mains hum.
2. Differentiate, square, and average over 120 ms. Each beat becomes one hump of energy.
3. Accept a hump that rises above a threshold between the recent signal and noise levels. The first 2 seconds set the levels.
4. Refuse a peak within 240 ms of the last beat, or within 480 ms if its slope is under 60% of that beat's, because that is usually a T wave.
5. If no beat comes for 1.6 times the usual interval, accept the strongest refused peak if it is above half the threshold.

BPM is 60,000 divided by the time between two beats in ms. The live number is the mean of the last five. A gap or contact loss starts the detector afresh, so no interval crosses it. The first beats after a gap appear once 2 seconds of signal are in.

## Results

Compared with the cardiologists' marks in the [MIT-BIH Arrhythmia Database](https://physionet.org/content/mitdb/1.0.0/), all 48 records of 30 minutes, first signal, within 150 ms. **Found** is the share of marked beats that were detected. **Correct** is the share of detections that were real beats.

Repeat it with `npm run evaluate`. This downloads 90 MB the first time.

| Record | Beats | Missed | Extra | Found % | Correct % | BPM error |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 100 | 2273 | 1 | 0 | 99.96 | 100.00 | -0.0 |
| 101 | 1865 | 1 | 3 | 99.95 | 99.84 | 0.1 |
| 102 | 2187 | 0 | 0 | 100.00 | 100.00 | 0.0 |
| 103 | 2084 | 1 | 0 | 99.95 | 100.00 | -0.0 |
| 104 | 2229 | 8 | 0 | 99.64 | 100.00 | -0.3 |
| 105 | 2572 | 21 | 59 | 99.18 | 97.74 | 1.3 |
| 106 | 2027 | 13 | 10 | 99.36 | 99.51 | -0.1 |
| 107 | 2137 | 44 | 1 | 97.94 | 99.95 | -1.4 |
| 108 | 1763 | 771 | 774 | 56.27 | 56.17 | 0.1 |
| 109 | 2532 | 3 | 0 | 99.88 | 100.00 | -0.1 |
| 111 | 2124 | 10 | 39 | 99.53 | 98.19 | 1.0 |
| 112 | 2539 | 0 | 0 | 100.00 | 100.00 | -0.0 |
| 113 | 1795 | 1 | 23 | 99.94 | 98.73 | 0.7 |
| 114 | 1879 | 156 | 4 | 91.70 | 99.77 | -5.0 |
| 115 | 1953 | 1 | 0 | 99.95 | 100.00 | -0.0 |
| 116 | 2412 | 20 | 3 | 99.17 | 99.87 | -0.6 |
| 117 | 1535 | 0 | 0 | 100.00 | 100.00 | -0.0 |
| 118 | 2278 | 0 | 0 | 100.00 | 100.00 | 0.0 |
| 119 | 1987 | 0 | 0 | 100.00 | 100.00 | 0.0 |
| 121 | 1863 | 2 | 1 | 99.89 | 99.95 | -0.0 |
| 122 | 2476 | 0 | 0 | 100.00 | 100.00 | 0.0 |
| 123 | 1518 | 0 | 0 | 100.00 | 100.00 | 0.0 |
| 124 | 1619 | 3 | 0 | 99.81 | 100.00 | -0.1 |
| 200 | 2601 | 5 | 0 | 99.81 | 100.00 | -0.2 |
| 201 | 1963 | 10 | 151 | 99.49 | 92.82 | 4.7 |
| 202 | 2136 | 17 | 14 | 99.20 | 99.34 | -0.1 |
| 203 | 2980 | 236 | 70 | 92.08 | 97.51 | -5.5 |
| 205 | 2656 | 5 | 0 | 99.81 | 100.00 | -0.2 |
| 207 | 1860 | 7 | 370 | 99.62 | 83.36 | 12.1 |
| 208 | 2955 | 33 | 6 | 98.88 | 99.80 | -0.9 |
| 209 | 3005 | 0 | 2 | 100.00 | 99.93 | 0.1 |
| 210 | 2650 | 111 | 4 | 95.81 | 99.84 | -3.5 |
| 212 | 2748 | 1 | 0 | 99.96 | 100.00 | 0.0 |
| 213 | 3251 | 8 | 0 | 99.75 | 100.00 | -0.2 |
| 214 | 2262 | 5 | 3 | 99.78 | 99.87 | -0.1 |
| 215 | 3363 | 1 | 0 | 99.97 | 100.00 | -0.0 |
| 217 | 2208 | 7 | 1 | 99.68 | 99.95 | -0.2 |
| 219 | 2154 | 1 | 0 | 99.95 | 100.00 | -0.0 |
| 220 | 2048 | 0 | 0 | 100.00 | 100.00 | -0.0 |
| 221 | 2427 | 9 | 11 | 99.63 | 99.55 | 0.1 |
| 222 | 2483 | 86 | 10 | 96.54 | 99.58 | -2.5 |
| 223 | 2605 | 79 | 0 | 96.97 | 100.00 | -2.6 |
| 228 | 2053 | 93 | 14 | 95.47 | 99.29 | -2.6 |
| 230 | 2256 | 0 | 0 | 100.00 | 100.00 | 0.0 |
| 231 | 1571 | 0 | 0 | 100.00 | 100.00 | 0.0 |
| 232 | 1780 | 1 | 2 | 99.94 | 99.89 | 0.0 |
| 233 | 3079 | 3 | 0 | 99.90 | 100.00 | -0.1 |
| 234 | 2753 | 0 | 0 | 100.00 | 100.00 | -0.0 |
| **All** | 109494 | 1774 | 1575 | 98.38 | 98.56 |  |

## What this does and does not show

- Most records are above 99% on both. The weak ones have unusual beats or a poor signal. In record 108 many detections fall more than 150 ms from the mark, although the average BPM is close. In 207 the heart is in ventricular flutter for part of the time, which the database does not mark as beats.
- The settings were adjusted after a first run on these same records (98.12% found, 97.58% correct). Expect somewhat worse results on new data.
- These are clinical recordings with gel electrodes at 360 Hz. A dry-electrode belt has more movement noise. Its accuracy is **unknown** until it is tested.
- Minimum and maximum BPM come from single intervals, so one wrong beat can change them.
- Rhythm labels stay off. Nothing here supports a diagnosis.
