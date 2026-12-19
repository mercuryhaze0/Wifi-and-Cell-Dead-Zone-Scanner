#pragma once
#include <Arduino.h>

namespace Config {
// Proposed wiring for the user's separate NodeMCU + I2C OLED/4-key module.
// Confirm that K1-K4 switch to GND. This does not apply to a prewired shield.
constexpr uint8_t OLED_SDA = D2;  // GPIO4
constexpr uint8_t OLED_SCL = D1;  // GPIO5
constexpr uint8_t GPS_RX = D5;    // GPIO14 receives the GPS header's TTL TX
constexpr uint8_t KEY_PINS[] = {D6, D7, D3, D4};
// K3/D3 and K4/D4 MUST be released at boot/reset: GPIO0/2 are boot straps.
// D0 is deliberately unused because there is no external pull-up resistor.

constexpr uint32_t GPS_BAUD = 9600;  // Starting assumption; inspect GPSRAW if no valid NMEA.
constexpr uint32_t USB_BAUD = 115200;
constexpr uint8_t DISPLAY_WIDTH = 128;
constexpr uint8_t DISPLAY_HEIGHT = 64; // Set 32 if the actual OLED is 128x32.
constexpr uint32_t OLED_I2C_HZ = 400000; // SSD1306 fast-mode I2C for responsive page changes.
constexpr uint16_t DISPLAY_REFRESH_MS = 180;
constexpr uint32_t SCAN_INTERVAL_MS = 5000;
constexpr uint32_t MAX_GPS_AGE_MS = 2000;
constexpr uint32_t BUTTON_DEBOUNCE_MS = 35;
constexpr uint16_t MAX_RECORDS = 400;
constexpr uint8_t MAX_ACCESS_POINTS = 5;
constexpr char SESSION[] = "campus-wifi-01"; // Change before a new field campaign.

// Optional local phone-to-OLED bridge. The ESP8266 still cannot measure cellular
// service itself; it only receives readings produced by the Android phone.
constexpr bool CELL_BRIDGE_ENABLED = true;
constexpr char CELL_BRIDGE_SSID[] = "SignalLab-Cell";
constexpr char CELL_BRIDGE_PASSWORD[] = "signalmap"; // WPA2 needs 8+ characters.
constexpr uint32_t MAX_CELLULAR_AGE_MS = 15000;
// Presentation-only fallback when a phone measurement has not arrived. This is
// never written into a field log as a real cellular measurement.
constexpr bool SHOW_WIFI_CELLULAR_ESTIMATE = true;
}
