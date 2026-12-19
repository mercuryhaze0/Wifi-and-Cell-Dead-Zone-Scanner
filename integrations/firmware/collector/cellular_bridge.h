#pragma once

#include <ESP8266WebServer.h>
#include "config.h"

// File-scope PROGMEM is required on ESP8266. A local variable cannot be placed
// in a flash section, which is why this form must live outside the method below.
static const char MANUAL_ENTRY_FORM[] PROGMEM = R"HTML(
<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
<title>SignalLab cellular entry</title>
<style>body{font:18px system-ui;max-width:430px;margin:32px auto;padding:0 18px;color:#173e2c}label{display:block;margin:17px 0 5px}input,select,button{box-sizing:border-box;width:100%;padding:12px;font:inherit}button{margin-top:24px;background:#197850;color:white;border:0;border-radius:7px}small{color:#61746a}</style>
<h1>Cellular reading</h1><p>Enter the serving-cell value shown by your phone. This is stored as a <b>manual phone reading</b>.</p>
<form action="/cell" method="post"><input type="hidden" name="source" value="manual-phone">
<label>Operator</label><input name="operator" value="Airtel" required>
<label>Network type</label><select name="rat"><option value="LTE">LTE / 4G</option><option value="NR">NR / 5G</option></select>
<label>RSRP (dBm)</label><input name="rsrp" type="number" min="-160" max="-30" placeholder="Example: -96" required>
<label>RSRQ (dB, optional)</label><input name="rsrq" type="number" min="-40" max="0">
<label>SINR (dB, optional)</label><input name="sinr" type="number" min="-30" max="60">
<button>Send to OLED</button></form><p><small>Use only a real number shown in your phone's cellular monitor.</small></p>
)HTML";

/** Receives real Android readings over the ESP's local Wi-Fi access point. */
struct CellularReading {
  bool valid = false;
  int rsrpDbm = 0;
  int rsrqDb = 0;
  int sinrDb = 0;
  String operatorName;
  String rat;
  String source;
  uint32_t receivedAt = 0;
};

class CellularBridge {
 public:
  bool ready = false;
  String error;

  void begin() {
    if (!Config::CELL_BRIDGE_ENABLED) return;
    // AP+STA preserves normal Wi-Fi discovery while the phone reaches the OLED.
    WiFi.mode(WIFI_AP_STA);
    if (!WiFi.softAP(Config::CELL_BRIDGE_SSID, Config::CELL_BRIDGE_PASSWORD)) {
      error = "Cell AP failed";
      return;
    }
    server.on("/cell", HTTP_POST, [this]() { receive(); });
    server.on("/cell/status", HTTP_GET, [this]() { sendStatus(); });
    server.on("/", HTTP_GET, [this]() { serveManualEntryForm(); });
    server.onNotFound([this]() { server.send(404, "application/json", "{\"error\":\"not found\"}"); });
    server.begin();
    ready = true;
  }

  void service() { if (ready) server.handleClient(); }
  bool fresh() const { return reading.valid && millis() - reading.receivedAt <= Config::MAX_CELLULAR_AGE_MS; }
  const CellularReading& current() const { return reading; }

 private:
  ESP8266WebServer server{80};
  CellularReading reading;

  static bool validRsrp(int value) { return value >= -160 && value <= -30; }
  static bool validRsrq(int value) { return value >= -40 && value <= 0; }
  static bool validSinr(int value) { return value >= -30 && value <= 60; }

  String cleanLabel(const String& raw, uint8_t maxLength) {
    String value;
    for (uint16_t index = 0; index < raw.length() && value.length() < maxLength; index++) {
      const char character = raw[index];
      if (isAlphaNumeric(character) || character == ' ' || character == '-' || character == '_') value += character;
    }
    return value;
  }

  void receive() {
    // RSRP is mandatory; RSRQ/SINR may be unavailable on Android/vendor radios.
    if (!server.hasArg("rsrp")) { server.send(400, "application/json", "{\"error\":\"rsrp is required\"}"); return; }
    const int rsrp = server.arg("rsrp").toInt();
    if (!validRsrp(rsrp)) { server.send(422, "application/json", "{\"error\":\"invalid rsrp\"}"); return; }
    const String rat = cleanLabel(server.arg("rat"), 12);
    const String operatorName = cleanLabel(server.arg("operator"), 28);
    if (rat.length() == 0 || operatorName.length() == 0) {
      server.send(400, "application/json", "{\"error\":\"rat and operator are required\"}"); return;
    }
    reading.valid = true;
    reading.rsrpDbm = rsrp;
    reading.rat = rat;
    reading.operatorName = operatorName;
    reading.source = cleanLabel(server.arg("source"), 20);
    if (reading.source.length() == 0) reading.source = "manual-phone";
    reading.rsrqDb = server.hasArg("rsrq") ? server.arg("rsrq").toInt() : 0;
    reading.sinrDb = server.hasArg("sinr") ? server.arg("sinr").toInt() : 0;
    if (!validRsrq(reading.rsrqDb)) reading.rsrqDb = 0;
    if (!validSinr(reading.sinrDb)) reading.sinrDb = 0;
    reading.receivedAt = millis();
    server.send(200, "application/json", "{\"accepted\":true}");
  }

  void sendStatus() {
    String json = "{\"ready\":" + String(ready ? "true" : "false")
      + ",\"fresh\":" + String(fresh() ? "true" : "false");
    if (reading.valid) json += ",\"rsrp\":" + String(reading.rsrpDbm)
      + ",\"rat\":\"" + reading.rat + "\",\"operator\":\"" + reading.operatorName + "\""
      + ",\"source\":\"" + reading.source + "\"";
    server.send(200, "application/json", json + "}");
  }

  void serveManualEntryForm() {
    // This fallback is intentionally explicit: a user reads the real phone value
    // in a cell-monitor app, enters it here, and its provenance stays manual.
    server.send_P(200, "text/html", MANUAL_ENTRY_FORM);
  }
};
