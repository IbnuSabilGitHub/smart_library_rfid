#include "api_client.h"

#include <WiFi.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>
#include <string.h>

// Muat kredensial jaringan hanya di modul komunikasi ini (enkapsulasi aman).
// Fallback ke secrets.example.h bila secrets.h belum dibuat agar build tetap jalan.
#if __has_include("secrets.h")
  #include "secrets.h"
#else
  #warning "File secrets.h belum dibuat! Menggunakan placeholder dari secrets.example.h. Salin secrets.example.h -> secrets.h sebelum upload ke ESP32."
  #include "secrets.example.h"
#endif

namespace {
  uint32_t lastReconnectAttemptMs = 0;
  bool     wasConnected           = false;

  void buildEndpointUrl(const char* path, char* outUrl, size_t outSize) {
    size_t baseLen = strlen(SERVER_BASE_URL);
    while (baseLen > 0 && SERVER_BASE_URL[baseLen - 1] == '/') {
      baseLen--;
    }
    snprintf(outUrl, outSize, "%.*s%s", static_cast<int>(baseLen), SERVER_BASE_URL, path);
  }

  void configureHttpHeaders(HTTPClient& http) {
    http.setConnectTimeout(TimingConfig::HTTP_CONNECT_TIMEOUT_MS);
    http.setTimeout(TimingConfig::HTTP_RESPONSE_TIMEOUT_MS);
    http.addHeader(F("Content-Type"), F("application/json"));
    http.addHeader(F("X-API-Key"), DEVICE_API_KEY);
  }

  void copyJsonString(const char* src, char* dest, size_t destSize) {
    if (destSize == 0) return;
    if (src == nullptr) {
      dest[0] = '\0';
      return;
    }
    strncpy(dest, src, destSize - 1);
    dest[destSize - 1] = '\0';
  }
}  // namespace

namespace ApiClient {

bool hasPlaceholderCredentials() {
  return (strcmp(WIFI_SSID, "GANTI_DENGAN_NAMA_WIFI") == 0) ||
         (strlen(WIFI_SSID) == 0);
}

bool connectWifiAtBoot(uint32_t maxWaitMs) {
  WiFi.mode(WIFI_STA);
  WiFi.setTxPower(WIFI_POWER_15dBm);
  WiFi.setAutoReconnect(true);

  if (hasPlaceholderCredentials()) {
    Serial.println(F("[WiFi] Kredensial masih placeholder! Salin secrets.example.h -> secrets.h."));
    return false;
  }

  Serial.printf("[WiFi] Menghubungkan ke SSID \"%s\"", WIFI_SSID);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);

  const uint32_t startMs = millis();
  while (WiFi.status() != WL_CONNECTED && (millis() - startMs) < maxWaitMs) {
    delay(200);
    Serial.print('.');
  }
  Serial.println();

  if (WiFi.status() == WL_CONNECTED) {
    wasConnected = true;
    Serial.printf("[WiFi] Terhubung! IP ESP32: %s | Server: %s\n",
                  WiFi.localIP().toString().c_str(),
                  SERVER_BASE_URL);
    return true;
  }

  Serial.println(F("[WiFi] Belum terhubung saat boot. Melanjutkan dalam mode lokal (auto-reconnect aktif)."));
  lastReconnectAttemptMs = millis();
  return false;
}

void maintainWifi(uint32_t nowMs, SystemState& state) {
  const bool connectedNow = (WiFi.status() == WL_CONNECTED);
  state.wifiConnected = connectedNow;

  if (connectedNow) {
    if (!wasConnected) {
      wasConnected = true;
      Serial.printf("[WiFi] Koneksi pulih! IP ESP32: %s\n", WiFi.localIP().toString().c_str());
    }
    return;
  }

  if (wasConnected) {
    wasConnected          = false;
    state.serverReachable = false;
    Serial.println(F("[WiFi] Koneksi terputus! Monitoring DHT11 lokal tetap berjalan."));
  }

  if (hasPlaceholderCredentials()) {
    return;
  }

  if (nowMs - lastReconnectAttemptMs >= TimingConfig::WIFI_RECONNECT_MS) {
    lastReconnectAttemptMs = nowMs;
    Serial.println(F("[WiFi] Mencoba sambung ulang secara non-blocking..."));
    WiFi.disconnect();
    WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  }
}

bool fetchSyncState(SyncPayload& outPayload) {
  if (WiFi.status() != WL_CONNECTED) {
    return false;
  }

  char url[160] = {0};
  buildEndpointUrl("/api/device/sync", url, sizeof(url));

  WiFiClient client;
  HTTPClient http;
  if (!http.begin(client, url)) {
    return false;
  }
  configureHttpHeaders(http);

  const int statusCode = http.GET();
  if (statusCode != HTTP_CODE_OK) {
    Serial.printf("[API] GET /sync gagal (HTTP %d)\n", statusCode);
    http.end();
    return false;
  }

  const String responseBody = http.getString();
  http.end();

  JsonDocument doc;
  const DeserializationError err = deserializeJson(doc, responseBody);
  if (err) {
    Serial.printf("[API] Gagal parsing JSON /sync: %s\n", err.c_str());
    return false;
  }

  outPayload.mode               = parseDeviceMode(doc["mode"] | "TRANSAKSI");
  outPayload.registrationTarget = parseRegistrationTarget(doc["registration_target"] | "");
  outPayload.muteAlarm          = doc["mute_alarm"] | false;
  outPayload.testBuzzer        = doc["test_buzzer"] | false;
  outPayload.humidityThreshold = doc["humidity_threshold"] | ThresholdDefaults::HUMIDITY_MAX;
  outPayload.tempThreshold     = doc["temp_threshold"] | ThresholdDefaults::TEMP_MAX;
  outPayload.envAlertActive    = doc["env_alert_active"] | false;
  return true;
}

TelemetryResult postTelemetry(float temperature, float humidity) {
  TelemetryResult result = {false, false, false};
  if (WiFi.status() != WL_CONNECTED) {
    return result;
  }

  char url[160] = {0};
  buildEndpointUrl("/api/device/telemetry", url, sizeof(url));

  JsonDocument reqDoc;
  reqDoc["temperature"] = temperature;
  reqDoc["humidity"]    = humidity;

  char requestBody[96] = {0};
  serializeJson(reqDoc, requestBody, sizeof(requestBody));

  WiFiClient client;
  HTTPClient http;
  if (!http.begin(client, url)) {
    return result;
  }
  configureHttpHeaders(http);

  const int statusCode = http.POST(reinterpret_cast<uint8_t*>(requestBody), strlen(requestBody));
  if (statusCode < 200 || statusCode >= 300) {
    Serial.printf("[API] POST /telemetry gagal (HTTP %d)\n", statusCode);
    http.end();
    return result;
  }

  const String responseBody = http.getString();
  http.end();

  JsonDocument resDoc;
  if (deserializeJson(resDoc, responseBody) == DeserializationError::Ok) {
    result.httpOk         = true;
    result.envAlertActive = resDoc["env_alert_active"] | false;
    result.muteAlarm      = resDoc["mute_alarm"] | false;
  }
  return result;
}

ScanResult postRfidScan(const RfidTagInfo& tag, const char* activeMemberUid) {
  ScanResult result{};
  result.httpOk        = false;
  result.transactionOk = false;
  result.action        = ScanAction::UNKNOWN;
  result.buzzer        = BuzzerPattern::FAST_3;
  result.led           = LedPattern::RED_SOLID;
  copyJsonString("Gagal Server", result.oledTitle, sizeof(result.oledTitle));
  copyJsonString("Cek IP/Hotspot", result.oledDetail, sizeof(result.oledDetail));

  if (WiFi.status() != WL_CONNECTED) {
    copyJsonString("Server Offline", result.oledTitle, sizeof(result.oledTitle));
    copyJsonString("Cek Koneksi WiFi", result.oledDetail, sizeof(result.oledDetail));
    return result;
  }

  char url[160] = {0};
  buildEndpointUrl("/api/device/scan", url, sizeof(url));

  char sakHex[8] = {0};
  snprintf(sakHex, sizeof(sakHex), "0x%02X", tag.sak);

  JsonDocument reqDoc;
  reqDoc["uid"]      = tag.uidHex;
  reqDoc["uid_len"]  = tag.uidLength;
  reqDoc["sak"]      = sakHex;
  reqDoc["tag_type"] = tag.tagType;
  if (activeMemberUid != nullptr && activeMemberUid[0] != '\0') {
    reqDoc["active_member_uid"] = activeMemberUid;
  } else {
    reqDoc["active_member_uid"] = nullptr;
  }

  char requestBody[192] = {0};
  serializeJson(reqDoc, requestBody, sizeof(requestBody));

  WiFiClient client;
  HTTPClient http;
  if (!http.begin(client, url)) {
    return result;
  }
  configureHttpHeaders(http);

  const int statusCode = http.POST(reinterpret_cast<uint8_t*>(requestBody), strlen(requestBody));
  if (statusCode <= 0) {
    Serial.printf("[API] POST /scan gagal koneksi (kode %d)\n", statusCode);
    http.end();
    return result;
  }

  const String responseBody = http.getString();
  http.end();

  JsonDocument resDoc;
  const DeserializationError err = deserializeJson(resDoc, responseBody);
  if (err) {
    Serial.printf("[API] Gagal parsing JSON /scan: %s\n", err.c_str());
    return result;
  }

  if (statusCode == HTTP_CODE_UNAUTHORIZED) {
    copyJsonString("API Key Salah!", result.oledTitle, sizeof(result.oledTitle));
    copyJsonString("Cek secrets.h", result.oledDetail, sizeof(result.oledDetail));
    return result;
  }

  if (statusCode < 200 || statusCode >= 300) {
    copyJsonString("Error Server", result.oledTitle, sizeof(result.oledTitle));
    snprintf(result.oledDetail, sizeof(result.oledDetail), "HTTP %d", statusCode);
    return result;
  }

  result.httpOk        = true;
  result.transactionOk = resDoc["ok"] | false;
  result.action        = parseScanAction(resDoc["action"] | "");
  result.buzzer        = parseBuzzerPattern(resDoc["buzzer"] | "NONE");
  result.led           = parseLedPattern(resDoc["led"] | "OFF");

  copyJsonString(resDoc["active_member_uid"] | "",  result.activeMemberUid,  sizeof(result.activeMemberUid));
  copyJsonString(resDoc["active_member_name"] | "", result.activeMemberName, sizeof(result.activeMemberName));
  copyJsonString(resDoc["oled_title"] | "Respon",   result.oledTitle,        sizeof(result.oledTitle));
  copyJsonString(resDoc["oled_detail"] | tag.uidHex, result.oledDetail,      sizeof(result.oledDetail));

  const char* serverMsg = resDoc["message"] | "";
  Serial.printf("[SCAN] UID=%s -> Action=%s | OLED=\"%s / %s\" | %s\n",
                tag.uidHex,
                resDoc["action"] | "?",
                result.oledTitle,
                result.oledDetail,
                serverMsg);

  return result;
}

}  // namespace ApiClient
