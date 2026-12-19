# Wifi and Cellular Dead Zone Scanner

Wifi and Cellular Dead Zone Scanner is a low-cost IoT-based Wi-Fi coverage mapping system for campus network surveys. It combines ESP8266 Wi-Fi discovery, GPS-tagged field observations, local flash logging, and an interactive dashboard to visualize measured Wi-Fi coverage over a campus map.


## Project objective

The project identifies Wi-Fi coverage variation and possible weak-signal locations across campus. The collector records nearby access points and signal levels during a walk, associates eligible scans with fresh GPS coordinates, and presents those observations as a controlled map overlay. Here my college campus photo is used to demonstrate on the website. But the hardware works independently no matter from where it is being operated. 

## Hardware and software

| Component | Purpose |
| --- | --- |
| NodeMCU ESP8266 | Performs 2.4 GHz Wi-Fi access-point discovery and controls field collection. |
| SSD1306 OLED and buttons | Shows collector status, GPS state, scan information, and cellular preview/bridge status. |
| TG621K GPS receiver | Provides latitude, longitude, UTC time, satellite count, and HDOP when a fresh fix is available. |
| LittleFS flash storage | Stores individual JSON records safely on the NodeMCU. |
| Arduino IDE | Builds and uploads the collector firmware. |
| Python pipeline | Captures serial records and exports CSV and GeoJSON for analysis. |
| Local web dashboard | Displays GPS-tagged Wi-Fi observations and the coverage heat surface. |


![Assembly](images/hardware.jpeg)


## Core features

- Detects nearby 2.4 GHz Wi-Fi access points without associating to them.
- Records SSID, BSSID, RSSI, channel, and encryption type for retained access points.
- Captures GPS latitude, longitude, satellite count, HDOP, and GPS freshness.
- Saves records locally and exports them through USB serial.
- Converts captured logs to CSV and GeoJSON using the Python pipeline.
- Maps only Wi-Fi records with valid GPS fixes; GPS-less records remain in the log but are not geographically plotted.
- Provides light and dark dashboard modes.
- Includes a cellular preview interface and a reserved Android phone bridge for later real cellular validation.

## System workflow

```text
ESP8266 Wi-Fi scan + GPS fix
        ↓
LittleFS JSON records
        ↓
USB serial capture
        ↓
Python CSV / GeoJSON export
        ↓
Coverage Explorer dashboard
        ↓
Wi-Fi RSSI map and weak-area review
```

## Firmware

Open [`integrations/firmware/collector/collector.ino`](integrations/firmware/collector/collector.ino) in Arduino IDE. Open the entire `collector` sketch folder so its companion headers are available:

- [`config.h`](integrations/firmware/collector/config.h)
- [`storage.h`](integrations/firmware/collector/storage.h)
- [`cellular_bridge.h`](integrations/firmware/collector/cellular_bridge.h)

The sketch uses the bundled TinyGPS parser under `integrations/firmware/collector/src/TinyGPSPlus`. Install **Adafruit GFX**, **Adafruit BusIO**, and **Adafruit SSD1306** through Arduino Library Manager.

## OLED pages and controls

| Page | Displayed information |
| --- | --- |
| 1 | Wi-Fi recording state, GPS state, satellite count, AP count, strongest RSSI, and log count. |
| 2 | GPS coordinates, NMEA character count, valid checksum count, and UTC state. |
| 3 | Button and USB-command reference. |
| 4 | Cellular preview or phone-bridge status when a phone measurement is available. |

- **K2** creates a marked Wi-Fi sample.
- **K4** cycles OLED pages.
- USB serial commands support recording, sampling, exporting, and status checks.

## Measured Wi-Fi fields

| Field | Meaning |
| --- | --- |
| `timestamp` | GPS-derived UTC time when available. |
| `latitude`, `longitude` | GPS values recorded only with a fresh valid fix. |
| `gpsValid` | Indicates whether a scan can be geographically plotted. |
| `satellites`, `hdop` | GPS reception and satellite-geometry indicators. |
| `visibleApCount` | Number of access points seen during a scan. |
| `ssid`, `bssid` | Network name and individual access-point identifier. |
| `rssiDbm` | Measured Wi-Fi received signal strength in dBm. |
| `channel`, `encryptionType` | Radio channel and reported security mode. |

## RSSI interpretation

| Wi-Fi RSSI range | Interpretation |
| --- | --- |
| −30 to −55 dBm | Strong |
| −56 to −67 dBm | Good |
| −68 to −75 dBm | Moderate |
| −76 to −85 dBm | Weak |
| Below −85 dBm | Potential weak/dead zone |

RSSI changes with distance, walls, floors, metal objects, people, antenna orientation, and radio interference. It is not an Internet speed, latency, or packet-loss measurement.

## Cellular extension

The ESP8266 cannot directly measure LTE or 5G because it has a 2.4 GHz Wi-Fi radio rather than a cellular modem. The extension architecture uses an Android phone or a future LTE modem to supply cellular values such as operator, radio access technology, RSRP, RSRQ, and SINR.

The cellular preview is an interface-testing layer derived from surrounding Wi-Fi observations. It is separate from measured Wi-Fi data and is not a replacement for validated phone or modem cellular telemetry. See [`integrations/mobile/README.md`](integrations/mobile/README.md) for the phone bridge plan.

## Run the dashboard

```powershell
npm install
npm start
```

Open `http://127.0.0.1:4173` in a browser.

## Capture a collector log

```powershell
python -m pip install -r pipeline/requirements-hardware.txt
python pipeline/capture_wifi.py --port COM7 --output output\walk-01.jsonl
python pipeline/export_wifi.py output\walk-01.jsonl --csv output\walk-01.csv --geojson output\walk-01.geojson
```

Replace `COM7` with the NodeMCU port shown in Arduino IDE. Close Arduino Serial Monitor before running the capture command, because only one program can use the serial port at a time.

## Limitations

- ESP8266 scans 2.4 GHz Wi-Fi only.
- GPS acquisition can be delayed or unreliable indoors.
- The heat surface represents surveyed GPS positions, not complete campus coverage.
- Repeated walks at different times improve reliability.
- Cellular preview values must be replaced with actual phone/modem measurements for cellular analysis.

## Future scope

- Native Android cellular logger and automatic phone-to-NodeMCU bridge.
- Real LTE/5G heatmap using RSRP, RSRQ, and SINR.
- Dedicated LTE modem integration.
- 5 GHz Wi-Fi support using upgraded radio hardware.
- Indoor floor-wise mapping and repeatable survey routes.
- Throughput, latency, and packet-loss testing.
- Automated dashboard import and long-term survey storage.
github.com/mercuryhaze0/Wifi-and-Cell-Dead-Zone-Scanner
