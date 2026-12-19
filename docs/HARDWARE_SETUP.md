# Wi-Fi hardware setup: NodeMCU + SSD1306/4 keys + TG621K

Current status: firmware **compiled** with the installed ESP8266 Arduino core 3.1.2. It has **not been flashed or electrically tested** on your assembled boards. Start with the OLED and Wi-Fi; GPS power verification can happen separately.

## 1. Confirm the actual modules

Your display header is labelled `GND` (reported as GNC), `VCC`, `SCL`, `SDA`, `K4`, `K3`, `K2`, `K1`. The firmware assumes an **I2C SSD1306 128×64** and four independent keys that connect K1–K4 to ground when pressed. It probes addresses 0x3C and 0x3D. If it is 128×32, change `DISPLAY_HEIGHT` in `config.h`.

Your TG621K photo shows an external-antenna receiver board with a DB9 connector, power socket, and `GND/RX/TX/3.3V/5V` header. The front photo alone does **not** establish whether the 3.3V rail is an input or regulator output, which 5V path is intended for power, or the voltage on TX. A board-specific schematic, seller pinout, or suitable electrical verification is needed before powering it. Send a clear back-side photo too if the pinout is unavailable.

Do not connect the DB9 connector to NodeMCU GPIO. Use the header's TX only after confirming it is **3.3V TTL UART**, not RS-232 voltage. Leave GPS RX and BFR unconnected: this firmware is receive-only. Do not join the 3.3V and 5V rails. All connected modules must share ground. The ESP8266 GPIO is a 3.3V interface; no 5V signal should reach it.

## 2. Proposed signal wiring (no added resistor)

Disconnect USB/power while wiring. Start with only the NodeMCU and OLED/keys; leave the GPS power and TX disconnected until its board pinout is verified.

| Module connection | NodeMCU label | ESP8266 GPIO | Purpose |
|---|---|---|---|
| OLED GND | GND | — | Common ground |
| OLED VCC | 3V3 | — | Use 3.3V only if supported by this display module; do not use VIN/5V with unverified I2C pull-ups |
| OLED SCL | D1 | 5 | I2C clock |
| OLED SDA | D2 | 4 | I2C data |
| K1 | D6 | 12 | Start/pause recording |
| K2 | D7 | 13 | Mark point and request sample |
| K3 | D3 | 0 | Next OLED page |
| K4 | D4 | 2 | Single sample |
| GPS TX (verified 3.3V TTL) | D5 | 14 | GPS data into software UART |
| GPS GND | GND | — | Common ground, after power arrangement is confirmed |
| GPS RX / BFR | Unconnected | — | No configuration commands needed |
| GPS power | **Pending board-specific pinout** | — | Do not infer power direction from “3.3V” / “5V” labels |

All four key pins use `INPUT_PULLUP`; no external resistor is required **if the key outputs switch to ground**. D0/GPIO16 is unused because it has no internal pull-up. D3/GPIO0 and D4/GPIO2 are boot pins: **release K3 and K4 during power-on, reset and upload**. Holding either low can prevent normal boot. This is a tradeoff to use your existing keys without a resistor. Keep USB TX/RX pins free for programming and log export. Do not reuse the old synopsis's D4/D3 GPS assignment with this firmware.

## 3. Open and compile in Arduino IDE

1. Open `integrations/firmware/collector/collector.ino`. Arduino opens `config.h` and `storage.h` as tabs. GPS parser source is included recursively under `src/`; do not move only the .ino file out of its folder.
2. Select **NodeMCU 1.0 (ESP-12E Module)** under the ESP8266 boards. The board definition used for the successful compile is `esp8266:esp8266:nodemcuv2:eesz=4M1M`.
3. For a **confirmed 4MB NodeMCU**, use **4MB (FS:1MB OTA:~1019KB)** or the IDE's equivalent 1MB filesystem option. Confirm the actual board flash size before applying this setting to a different module.
4. Library Manager dependencies: **Adafruit SSD1306**, **Adafruit GFX Library**, **Adafruit BusIO**. Those libraries and the ESP8266 package were found on your computer. TinyGPS++ is bundled at upstream tag v1.0.3, so no extra download is needed for that parser.
5. Click **Verify**. Select the actual NodeMCU COM port by comparing the Ports menu before and after plugging in your board. Several COM ports were detected; none was positively identified, so no board has been flashed automatically.
6. Upload only after reviewing the connections. Keep K3/K4 released. Use a data-capable USB cable and a stable USB supply.

## 4. First bench test: OLED, keys and Wi-Fi

Open Serial Monitor at **115200 baud**, line ending **Newline**. The ESP8266 boot ROM may print garbage before the firmware switches to 115200. Expected firmware messages start with `#`.

1. `HELP` lists commands. `STATUS` prints recording state, log count, GPS byte/checksum counts, scan state, flash state and free heap.
2. A blank new filesystem is **not formatted automatically**. The device starts paused. Send `FORMAT ERASE` once to initialize it. This deliberately erases this device's filesystem; do not run it after a field survey until its logs have been exported and checked.
3. Send `SAMPLE`. A completed scan should store and print one JSON record. It includes up to five strongest APs with SSID, BSSID, RSSI, channel and encryption code, plus the total number detected. It does not connect to those APs or need their passwords.
4. With GPS disconnected, `gpsValid` is false and coordinates/time are null. That is expected for this bench test. Do not invent a campus position for it.
5. Press keys one at a time: Serial Monitor should report `# KEY K1` etc. If a key never responds or stays low, stop and check the module's switch wiring/polarity before changing the firmware. Repeated button events are debounced.
6. K1 starts/stops a survey. K2 records a marked sample. K3 changes screen. K4 captures once. Recording starts **paused on every reboot** to prevent an unexpected survey.

These are standard 2.4GHz Wi-Fi discovery scans. They can send probe requests, so this implementation should not be called a strictly passive RF receiver. It does not scan 5GHz or cellular bands, run throughput tests, associate with APs, or attack networks.

## 5. GPS bring-up after voltage/pin verification

1. Connect the correctly rated supply, common ground and **GPS header TX → D5**. Keep the antenna attached. Put the antenna outdoors with open sky; an indoor no-fix result does not prove bad wiring.
2. Run `STATUS`. `gpsChars` should increase, then `gpsChecksums` should increase. The parser supports standard GP/GN RMC and GGA sentences. A fix additionally needs valid location sentences.
3. `GPSRAW ON` pauses recording and prints incoming NMEA for diagnosis. `GPSRAW OFF` stops raw output. Do not leave raw mode on during a field log/download.
4. 9600 baud is an initial assumption, not a verified specification for your unit. If the output is unreadable, try `BAUD 4800`, `BAUD 19200`, or `BAUD 38400`. Keep the value that yields valid NMEA and put it in `Config::GPS_BAUD` before the next upload. Baud selection changes the ESP8266 receiver only; it does not reconfigure the GPS.
5. Fresh location/date/time are required for geotagged, timestamped samples. Fixes older than two seconds are rejected for position. UTC comes from GPS, so network time and Wi-Fi credentials are unnecessary in this release. HDOP is retained as geometry information, **not relabelled as accuracy in metres**.

One scan takes time, and its timestamp/location represent the completion end of that scan window. `scanDurationMs` is retained so you can assess movement during a scan. Stand briefly at survey points for the first field test.

## 6. USB download and measured-data view

Stop recording and close Arduino Serial Monitor, then run from this project folder:

```text
python -m pip install -r pipeline/requirements-hardware.txt
python pipeline/capture_wifi.py --port COMx --output output/walk-01.jsonl
python pipeline/export_wifi.py output/walk-01.jsonl --csv output/walk-01.csv --geojson output/walk-01.geojson
npm start
```

Replace `COMx` with the confirmed NodeMCU port. Export utilities refuse to overwrite an existing output. The downloader waits for the active scan to finish, verifies the start/end/count, and retains a `.partial` file if transfer fails. **DUMP does not erase device logs.** If Python USB access is unavailable, stop the survey, send `DUMP` in Serial Monitor and save/copy its complete output to a text file; the importer ignores `#` diagnostics.

Open **http://127.0.0.1:4173/field.html** and import the JSONL. It shows measured APs, GPS sample positions, missing fixes and per-BSSID filtering. It cannot establish satellite GPS bounds from the supplied screenshot; satellite registration remains a later calibration step. GeoJSON uses `[longitude, latitude]` for GIS tools. CSV preserves unlocated scans and explicit zero-AP results. The hypothetical demo remains at `/index.html` with a separate import schema.

## 7. Logging limits and recovery

The collector writes one committed file per sample to LittleFS, using a temporary file and rename. It retains logs across resets, does not delete them after export, and stops recording when the filesystem or configured 400-record limit is reached. Filesystem overhead can fill the 1MB partition **before 400 records**, so inspect the count/free-space status and export frequently. This is finite field storage, not an unlimited background logger. Sudden power loss may lose the in-progress sample; previous committed samples should remain, subject to actual flash/power reliability tests.

`STOP` prevents new periodic scans; an already started scan can finish and save once. Avoid `DUMP`/`FORMAT ERASE` until `STATUS` says `scan=idle`. Keep independent exported backups before firmware/partition changes. Filename sequence numbers persist by inspecting existing logs; record IDs also include device identity and a per-boot random nonce for repeated-dump deduplication.

## 8. Cellular reservation and next steps

Cellular is deferred at your request. The Wi-Fi record has `kind: wifi-scan` and `source: measured`; it contains **no fake cellular array**. Later, your Samsung A25/Airtel adapter can produce separate cellular records with metric/RAT/operator/timestamp/location, then a measured-data fusion pipeline can join compatible walks. The old demo fusion script is not the importer for these GPS records.

Hardware still to verify: OLED power compatibility/address/height, key polarity, exact NodeMCU board/flash size, GPS board power pin direction and TX level, GPS baud, outdoor fix acquisition, flash persistence, button behavior during resets, and USB dump after a test walk. This list describes actual untested hardware boundaries, not completed field validation.

## Reference sources

- [ESP8266 core digital I/O](https://arduino-esp8266.readthedocs.io/en/stable/reference.html): GPIO16 pull mode restrictions.
- [ESP8266 boot pin requirements](https://arduino-esp8266.readthedocs.io/en/stable/boards.html): GPIO0/2/15 levels at startup.
- [ESP8266 asynchronous scan API](https://arduino-esp8266.readthedocs.io/en/stable/esp8266wifi/scan-class.html).
- [LittleFS](https://arduino-esp8266.readthedocs.io/en/stable/filesystem.html).
- [TinyGPS++ upstream](https://github.com/mikalhart/TinyGPSPlus/tree/v1.0.3).
- [Adafruit SSD1306](https://github.com/adafruit/Adafruit_SSD1306).
