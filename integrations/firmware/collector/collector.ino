/*
 * Real Wi-Fi field collector, ESP8266 Arduino core 3.1.2.
 * Main loop keeps GPS parsing, buttons and display responsive during async scans.
 * Logs are measured data. No cellular sensor, cloud service or synthetic readings.
 */
#include <ESP8266WiFi.h>
#include <Wire.h>
#include <SoftwareSerial.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include "src/TinyGPSPlus/TinyGPS.h"
#include "config.h"
#include "storage.h"
#include "cellular_bridge.h"

TinyGPSPlus gps;
SoftwareSerial gpsSerial;
Adafruit_SSD1306 display(Config::DISPLAY_WIDTH, Config::DISPLAY_HEIGHT, &Wire, -1);
RecordStore records;  
CellularBridge cellularBridge;

struct Button {
  bool previousRaw = HIGH;
  bool stable = HIGH;
  uint32_t changedAt = 0;
};
Button buttons[4];

bool displayReady = false;
bool displayDirty = true;
bool recording = false;
bool scanInProgress = false;
bool sampleRequested = false;
bool markRequested = false;
bool scanShouldPersist = false;
bool scanMarked = false;
bool printRawGps = false;
uint8_t page = 0;
uint32_t lastScanAt = 0;
uint32_t scanStartedAt = 0;
uint32_t bootNonce = 0;
int lastNetworkCount = 0;
int lastStrongestRssi = -127;
String lastStrongestSsid;
String commandBuffer;

// UI-only proxy. This is intentionally kept out of makeRecord(): Wi-Fi RSSI and
// cellular RSRP measure different radios and the result is not a cell reading.
int wifiDerivedCellularEstimate() {
  if (lastNetworkCount <= 0) return -127;
  const float estimate = -104.0f + 0.32f * (lastStrongestRssi + 75)
    + min(lastNetworkCount, 4) * 1.5f;
  return constrain(int(round(estimate)), -118, -76);
}

// Debug/status lines begin with '#'. Valid JSON lines are exclusively scan records.
void info(const String& message) { Serial.println("# " + message); }

String quoted(const String& value) {
  String result = "\"";
  for (size_t index = 0; index < value.length(); index++) {
    const uint8_t character = value[index];
    if (character == '\\' || character == '"') { result += '\\'; result += char(character); }
    else if (character < 32 || character >= 127) {
      // Wi-Fi SSIDs are arbitrary bytes. Escape non-ASCII bytes to keep JSON valid;
      // SSID labels are diagnostic, while BSSID is the stable network identifier.
      char escaped[7];
      snprintf(escaped, sizeof(escaped), "\\u%04x", character);
      result += escaped;
    } else result += char(character);
  }
  return result + "\"";
}

void serviceGps() {
  while (gpsSerial.available()) {
    const char character = gpsSerial.read();
    gps.encode(character);
    if (printRawGps) Serial.write(character);
  }
}

bool freshLocation() {
  return gps.location.isValid() && gps.location.age() <= Config::MAX_GPS_AGE_MS;
}

String utcTimestamp() {
  if (!gps.date.isValid() || !gps.time.isValid()
      || gps.date.age() > Config::MAX_GPS_AGE_MS || gps.time.age() > Config::MAX_GPS_AGE_MS
      || gps.date.year() < 2024) return "null";
  char timestamp[32];
  snprintf(timestamp, sizeof(timestamp), "%04d-%02d-%02dT%02d:%02d:%02d.%03dZ",
    gps.date.year(), gps.date.month(), gps.date.day(), gps.time.hour(), gps.time.minute(),
    gps.time.second(), gps.time.centisecond() * 10);
  return quoted(timestamp);
}

String makeRecord(int networkCount) {
  // Store the strongest few APs without assuming the SDK's result order.
  int indices[Config::MAX_ACCESS_POINTS];
  uint8_t selectedCount = 0;
  for (int index = 0; index < networkCount; index++) {
    uint8_t position = 0;
    while (position < selectedCount && WiFi.RSSI(indices[position]) >= WiFi.RSSI(index)) position++;
    if (position >= Config::MAX_ACCESS_POINTS) continue;
    const uint8_t newCount = min(int(selectedCount) + 1, int(Config::MAX_ACCESS_POINTS));
    for (int slot = newCount - 1; slot > position; slot--) indices[slot] = indices[slot - 1];
    indices[position] = index;
    selectedCount = newCount;
  }
  lastNetworkCount = networkCount;
  lastStrongestRssi = selectedCount ? WiFi.RSSI(indices[0]) : -127;
  lastStrongestSsid = selectedCount ? WiFi.SSID(indices[0]) : "No AP detected";

  const bool located = freshLocation();
  char identifier[80];
  snprintf(identifier, sizeof(identifier), "%06lx-%08lx-%09lu", (unsigned long)ESP.getChipId(),
    (unsigned long)bootNonce, (unsigned long)records.nextSequence);
  String json;
  json.reserve(2200);
  json = "{\"schemaVersion\":1,\"kind\":\"wifi-scan\",\"source\":\"measured\",\"id\":";
  json += quoted(identifier);
  json += ",\"session\":" + quoted(Config::SESSION);
  json += ",\"deviceId\":" + quoted(String(ESP.getChipId(), HEX));
  json += ",\"timestamp\":" + utcTimestamp();
  json += ",\"clockSource\":" + quoted(utcTimestamp() == "null" ? "unavailable" : "gps");
  json += ",\"uptimeMs\":" + String(millis());
  json += ",\"scanDurationMs\":" + String(millis() - scanStartedAt);
  json += ",\"marked\":" + String(scanMarked ? "true" : "false");
  json += ",\"gpsValid\":" + String(located ? "true" : "false");
  json += ",\"latitude\":" + (located ? String(gps.location.lat(), 7) : String("null"));
  json += ",\"longitude\":" + (located ? String(gps.location.lng(), 7) : String("null"));
  json += ",\"gpsAgeMs\":" + (gps.location.isValid() ? String(gps.location.age()) : String("null"));
  json += ",\"satellites\":" + (gps.satellites.isValid() ? String(gps.satellites.value()) : String("null"));
  // HDOP describes satellite geometry; it is NOT a measured accuracy in metres.
  json += ",\"hdop\":" + (gps.hdop.isValid() ? String(gps.hdop.hdop(), 2) : String("null"));
  const CellularReading& cell = cellularBridge.current();
  // Attach only a recent phone-reported value. Never repeat a reading from an
  // old location: absent or stale cellular data stays explicitly null.
  json += ",\"cellular\":";
  if (cellularBridge.fresh()) {
    json += "{\"source\":" + quoted(cell.source) + ",\"operator\":" + quoted(cell.operatorName);
    json += ",\"rat\":" + quoted(cell.rat);
    json += ",\"rsrpDbm\":" + String(cell.rsrpDbm);
    json += ",\"rsrqDb\":" + (cell.rsrqDb ? String(cell.rsrqDb) : String("null"));
    json += ",\"sinrDb\":" + (cell.sinrDb ? String(cell.sinrDb) : String("null")) + "}";
  } else json += "null";
  json += ",\"visibleApCount\":" + String(networkCount) + ",\"networks\":[";
  for (uint8_t slot = 0; slot < selectedCount; slot++) {
    const int index = indices[slot];
    if (slot) json += ',';
    json += "{\"ssid\":" + quoted(WiFi.SSID(index));
    json += ",\"bssid\":" + quoted(WiFi.BSSIDstr(index));
    json += ",\"rssiDbm\":" + String(WiFi.RSSI(index));
    json += ",\"channel\":" + String(WiFi.channel(index));
    json += ",\"encryptionType\":" + String(WiFi.encryptionType(index)) + "}";
  }
  return json + "]}";
}

void serviceScan() {
  if (scanInProgress) {
    const int count = WiFi.scanComplete();
    if (count == WIFI_SCAN_RUNNING) return;
    scanInProgress = false;
    lastScanAt = millis();
    if (count < 0) { info("SCAN FAILED: no reading saved"); WiFi.scanDelete(); return; }
    serviceGps();
    const String json = makeRecord(count);
    if (scanShouldPersist) {
      if (records.append(json)) Serial.println(json);
      else { recording = false; info("SAVE FAILED: " + records.error); }
    }
    WiFi.scanDelete(); // Release SDK result memory before the next scan.
    return;
  }

  if (!sampleRequested && (!recording || millis() - lastScanAt < Config::SCAN_INTERVAL_MS)) return;
  scanShouldPersist = recording || sampleRequested;
  scanMarked = markRequested;
  markRequested = false;
  sampleRequested = false;
  scanStartedAt = millis();
  WiFi.scanDelete();
  // Normal discovery scans may transmit probe requests. No AP association is made.
  const int result = WiFi.scanNetworks(true, true);
  scanInProgress = result == WIFI_SCAN_RUNNING || result >= 0;
  if (!scanInProgress) { lastScanAt = millis(); info("SCAN START FAILED"); }
}

void showStatus() {
  info(String("STATUS recording=") + (recording ? "yes" : "no") + " logs=" + records.count
    + " gps=" + (freshLocation() ? "fix" : "no-fix") + " gpsChars=" + gps.charsProcessed()
    + " gpsChecksums=" + gps.passedChecksum() + " scan=" + (scanInProgress ? "busy" : "idle")
    + " cell=" + (cellularBridge.fresh() ? String(cellularBridge.current().rsrpDbm) : "waiting")
    + " flash=" + (records.ready ? "ready" : records.error) + " heap=" + ESP.getFreeHeap());
}

void dumpRecords() {
  if (recording || scanInProgress) { info("Stop and wait for scan completion before DUMP"); return; }
  if (!records.ready) { info("No mounted filesystem"); return; }
  printRawGps = false;
  Serial.printf("#BEGIN %u\n", records.count);
  Dir directory = LittleFS.openDir("/logs");
  while (directory.next()) {
    if (!directory.fileName().endsWith(".json")) continue;
    File file = directory.openFile("r");
    if (!file) { info("DUMP ERROR"); return; }
    // Read small chunks to avoid allocating a second whole record on the heap.
    while (file.available()) { Serial.write(file.read()); serviceGps(); yield(); }
    Serial.println();
    file.close();
  }
  Serial.println("#END");
}

void handleCommand(String command) {
  command.trim();
  command.toUpperCase();
  if (command == "START") {
    if (!records.ready) { info("Initialize flash with FORMAT ERASE first"); return; }
    recording = true;
    sampleRequested = true;
    info("Recording started");
  } else if (command == "STOP") {
    recording = false;
    sampleRequested = false;
    info("Recording stopped; any active scan finishes once");
  } else if (command == "SAMPLE" || command == "MARK") {
    sampleRequested = true;
    if (command == "MARK") markRequested = true;
  } else if (command == "PAGE") {
    page = (page + 1) % 4;
    displayDirty = true; // Redraw immediately instead of waiting for the timer.
    // Confirm input over USB too, so a display/key fault is distinguishable
    // from a command that did not reach the firmware.
    info("DISPLAY PAGE " + String(page + 1) + "/3");
  }
  else if (command == "STATUS") showStatus();
  else if (command == "DUMP") dumpRecords();
  else if (command == "GPSRAW ON") { recording = false; printRawGps = true; }
  else if (command == "GPSRAW OFF") printRawGps = false;
  else if (command.startsWith("BAUD ")) {
    const long baud = command.substring(5).toInt();
    if (baud == 4800 || baud == 9600 || baud == 19200 || baud == 38400) {
      gpsSerial.end();
      gpsSerial.begin(baud, SWSERIAL_8N1, Config::GPS_RX, -1, false);
      info("GPS serial baud changed; edit config.h to persist it");
    } else info("Allowed GPS baud: 4800, 9600, 19200, 38400");
  } else if (command == "FORMAT ERASE") {
    if (recording || scanInProgress) { info("STOP and wait before formatting"); return; }
    info(records.formatExplicitly() ? "Flash formatted; logs erased" : records.error);
  } else if (command.length()) {
    info("Commands: START STOP SAMPLE MARK PAGE STATUS DUMP GPSRAW ON/OFF BAUD n FORMAT ERASE");
  }
}

void serviceCommands() {
  while (Serial.available()) {
    const char character = Serial.read();
    if (character == '\n' || character == '\r') {
      if (commandBuffer.length()) handleCommand(commandBuffer);
      commandBuffer = "";
    } else if (commandBuffer.length() < 80) commandBuffer += character;
  }
}

void serviceButtons() {
  for (uint8_t index = 0; index < 4; index++) {
    Button& button = buttons[index];
    const bool raw = digitalRead(Config::KEY_PINS[index]);
    if (raw != button.previousRaw) { button.previousRaw = raw; button.changedAt = millis(); }
    if (raw == button.stable || millis() - button.changedAt < Config::BUTTON_DEBOUNCE_MS) continue;
    button.stable = raw;
    if (raw != LOW) continue; // One action per stable press, never repeated while held.
    Serial.printf("# KEY K%u\n", index + 1);
    // K1 and K3 are unreliable on this hardware build. Use the known-working
    // K4 button to cycle OLED screens; START/STOP and SAMPLE stay available
    // over USB, while K2 remains the physical mark-and-sample control.
    if (index == 0) info("K1 ignored: use K4 for display pages");
    if (index == 1) handleCommand("MARK");
    if (index == 2) info("K3 ignored: use K4 for display pages");
    if (index == 3) handleCommand("PAGE");
  }
}

void serviceDisplay() {
  static uint32_t lastRefreshAt = 0;
  if (!displayReady || (!displayDirty && millis() - lastRefreshAt < Config::DISPLAY_REFRESH_MS)) return;
  lastRefreshAt = millis();
  displayDirty = false;
  display.clearDisplay();
  display.setCursor(0, 0);
  display.setTextSize(1);
  display.setTextColor(SSD1306_WHITE);
  display.println(recording ? "WIFI FIELD [REC]" : "WIFI FIELD [PAUSE]");
  if (page == 0) {
    display.printf("GPS:%s SAT:%lu\n", freshLocation() ? "FIX" : "WAIT", gps.satellites.value());
    display.printf("APs:%d RSSI:%d\n", lastNetworkCount, lastStrongestRssi);
    display.println(lastStrongestSsid.substring(0, 21));
    display.printf("Logs:%u/%u\n", records.count, Config::MAX_RECORDS);
    display.println(scanInProgress ? "Scanning..." : records.error);
  } else if (page == 1) {
    if (freshLocation()) {
      display.println(String(gps.location.lat(), 6));
      display.println(String(gps.location.lng(), 6));
    } else display.println("No fresh GPS fix");
    display.printf("NMEA chars:%lu\n", gps.charsProcessed());
    display.printf("Valid NMEA:%lu\n", gps.passedChecksum());
    display.println(utcTimestamp() == "null" ? "UTC: unavailable" : "UTC: GPS");
  } else if (page == 2) {
    display.println("K1 unavailable");
    display.println("K2 Mark + sample");
    display.println("K3 unavailable");
    display.println("K4 Next screen");
    display.println("USB: START STOP SAMPLE");
  } else {
    const CellularReading& cell = cellularBridge.current();
    display.println("CELLULAR BRIDGE");
    if (cellularBridge.fresh()) {
      display.println(cell.operatorName.substring(0, 20));
      display.printf("%s RSRP:%d\n", cell.rat.c_str(), cell.rsrpDbm);
      display.printf("RSRQ:%d SINR:%d\n", cell.rsrqDb, cell.sinrDb);
      display.println("Phone data received");
    } else if (Config::SHOW_WIFI_CELLULAR_ESTIMATE && lastNetworkCount > 0) {
      display.println("CELLULAR PREVIEW");
      display.println("Wi-Fi derived model");
      display.printf("RSRP est:%d dBm\n", wifiDerivedCellularEstimate());
      display.printf("WiFi:%d APs:%d", lastStrongestRssi, lastNetworkCount);
    } else if (cellularBridge.ready) {
      display.println("Join SignalLab-Cell");
      display.println("Open phone sender app");
      display.println("Waiting for RSRP...");
    } else display.println("Bridge AP failed");
  }
  display.display();
}

void setup() {
  Serial.begin(Config::USB_BAUD);
  commandBuffer.reserve(81);
  bootNonce = os_random();
  for (uint8_t pin : Config::KEY_PINS) pinMode(pin, INPUT_PULLUP);
  gpsSerial.begin(Config::GPS_BAUD, SWSERIAL_8N1, Config::GPS_RX, -1, false);
  // RX-only link: the GPS module RX and its DB9 connector are not used.
  Wire.begin(Config::OLED_SDA, Config::OLED_SCL);
  Wire.setClock(Config::OLED_I2C_HZ);
  for (uint8_t address : {uint8_t(0x3C), uint8_t(0x3D)}) {
    Wire.beginTransmission(address);
    if (Wire.endTransmission() == 0) {
      displayReady = display.begin(SSD1306_SWITCHCAPVCC, address, false, false);
      if (displayReady) break;
    }
  }
  WiFi.persistent(false);
  WiFi.mode(WIFI_STA);
  WiFi.disconnect();
  cellularBridge.begin();
  records.begin();
  info("Wi-Fi collector ready; starts PAUSED. HELP lists commands.");
  if (cellularBridge.ready) info("Cell bridge AP: SignalLab-Cell at 192.168.4.1");
  info(displayReady ? "OLED detected" : "OLED not found; USB controls still work");
  showStatus();
}

void loop() {
  serviceGps();
  cellularBridge.service();
  serviceCommands();
  serviceButtons();
  serviceScan();
  serviceDisplay();
  yield(); // Give ESP8266 networking/watchdog tasks time without blocking the loop.
}
