#pragma once
#include <Arduino.h>
#include <LittleFS.h>
#include "config.h"

/** One file per sample. A temporary write becomes visible only after rename. */
class RecordStore {
 public:
  bool ready = false;
  uint16_t count = 0;
  uint32_t nextSequence = 1;
  String error;

  bool begin() {
    // A failed mount must never silently erase a previous field survey.
    LittleFS.setConfig(LittleFSConfig(false));
    ready = LittleFS.begin();
    if (!ready) {
      error = "FS needs setup";
      return false;
    }
    // LittleFS does not create parent directories during rename(). Create the
    // record folder at mount time so the first saved scan can be committed.
    if (!LittleFS.exists("/logs") && !LittleFS.mkdir("/logs")) {
      ready = false;
      error = "Log folder failed";
      return false;
    }
    count = 0;
    nextSequence = 1;
    Dir directory = LittleFS.openDir("/logs");
    while (directory.next()) {
      const String name = directory.fileName();
      if (!name.endsWith(".json")) continue;
      count++;
      const uint32_t sequence = strtoul(name.substring(name.lastIndexOf('/') + 1).c_str(), nullptr, 10);
      if (sequence >= nextSequence) nextSequence = sequence + 1;
    }
    error = "";
    return true;
  }

  bool append(const String& json) {
    if (!ready) { error = "FS not mounted"; return false; }
    if (count >= Config::MAX_RECORDS) { error = "Log full: export"; return false; }
    FSInfo info;
    if (!LittleFS.info(info) || info.totalBytes - info.usedBytes < json.length() + 16384) {
      error = "Flash full";
      return false;
    }
    char destination[32];
    snprintf(destination, sizeof(destination), "/logs/%09lu.json", (unsigned long)nextSequence);
    File file = LittleFS.open("/sample.tmp", "w");
    if (!file) { error = "Write open failed"; return false; }
    const bool complete = file.print(json) == json.length();
    file.flush();
    file.close();
    // Incomplete temporary data is ignored on reboot; committed files are retained.
    if (!complete || !LittleFS.rename("/sample.tmp", destination)) {
      error = "Write commit failed";
      return false;
    }
    count++;
    nextSequence++;
    error = "";
    return true;
  }

  bool formatExplicitly() {
    LittleFS.end();
    ready = false;
    if (!LittleFS.format()) { error = "Format failed"; return false; }
    return begin();
  }
};
