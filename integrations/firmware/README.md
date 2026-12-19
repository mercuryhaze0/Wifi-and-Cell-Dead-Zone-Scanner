# Real Wi-Fi collector

Open **collector/collector.ino** in Arduino IDE. The old placeholder sketch has been replaced by that complete sketch folder. Start with the [hardware setup guide](../../docs/HARDWARE_SETUP.md) before connecting power.

The first release logs actual ESP8266 Wi-Fi scans and received NMEA GPS fixes to LittleFS. It exports JSONL through USB serial. No cellular values are synthesized, no credentials are needed and no cloud upload runs.

The GPS parser source is bundled under `collector/src/TinyGPSPlus`, based on TinyGPS++ upstream tag v1.0.3. Its internal `_GPS_VERSION` string is 1.0.2. The source files are named `TinyGPS.h` and `TinyGPS.cpp` in this project: there is no `TinyGPS++.h` file to find or install. The original LGPL notices and license are included. Adafruit GFX, Adafruit BusIO and Adafruit SSD1306 remain Arduino Library Manager dependencies.
