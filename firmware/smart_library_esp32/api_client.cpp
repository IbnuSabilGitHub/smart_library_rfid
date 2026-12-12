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

  // Penampung respons HTTP langsung ke buffer stack (bebas fragmentasi heap String,
  // tetap men-decode chunked transfer encoding secara otomatis via writeToStream).
  class FixedBufferStream : public Stream {
   public:
    FixedBufferStream(char* buf, size_t capacity) : buf_(buf), cap_(capacity), len_(0) {
      if (cap_ > 0) buf_[0] = '\0';
    }

    int available() override { return 0; }
    int read() override { return -1; }
    int peek() override { return -1; }

    size_t write(uint8_t b) override {
      if (len_ + 1 < cap_) {
        buf_[len_++] = static_cast<char>(b);
        buf_[len_]   = '\0';
      }
      return 1;
    }

    size_t write(const uint8_t* buffer, size_t size) override {
      if (len_ + 1 < cap_) {
        const size_t avail  = cap_ - 1 - len_;
        const size_t toCopy = (size < avail) ? size : avail;
        memcpy(buf_ + len_, buffer, toCopy);
        len_ += toCopy;
        buf_[len_] = '\0';
      }
      return size;
    }

   private:
    char*  buf_;
    size_t cap_;
    size_t len_;
  };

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
    http.setReuse(false);
    http.addHeader(F("Content-Type"), F("application/json"));
    http.addHeader(F("X-API-Key"), DEVICE_API_KEY);
  }

  void readResponseBody(HTTPClient& http, char* outBuf, size_t outSize) {
    FixedBufferStream sink(outBuf, outSize);
    http.writeToStream(&sink);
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

bool connectWifiAtBoot(uint32_t maxWaitMs, BootTickCallback onTick) {
  WiFi.persistent(false);  // Hindari tulis flash NVS saat boot (hemat arus puncak)
  delay(100);              // Stabilisasi rail 3.3V sebelum kalibrasi radio Wi-Fi
  WiFi.mode(WIFI_STA);
  WiFi.setSleep(false);  // Matikan modem sleep agar koneksi HTTP LAN tidak fluktuatif
  WiFi.setTxPower(WIFI_POWER_11dBm);
  WiFi.setAutoReconnect(true);

  if (hasPlaceholderCredentials()) {
    Serial.println(F("[WiFi] Kredensial masih placeholder! Salin secrets.example.h -> secrets.h."));
    return false;
  }

  Serial.printf("[WiFi] Menghubungkan ke SSID \"%s\"", WIFI_SSID);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);

  const uint32_t startMs = millis();
  uint32_t lastTickMs    = 0;
  while (WiFi.status() != WL_CONNECTED) {
    const uint32_t elapsedMs = millis() - startMs;
    if (elapsedMs >= maxWaitMs) {
      break;
    }
    if (onTick != nullptr && (lastTickMs == 0 || (elapsedMs - lastTickMs) >= 120UL)) {
      lastTickMs = elapsedMs;
      onTick(elapsedMs, maxWaitMs);
      Serial.print('.');
    }
    delay(30);
  }
  Serial.println();

  if (WiFi.status() == WL_CONNECTED) {
    wasConnected = true;
    Serial.printf("[WiFi] Terhubung! IP ESP32: %s | Server: %s\n",
                  WiFi.localIP().toString().c_str(),
                  SERVER_BASE_URL);
    return true;
  }

  Serial.println(F("[WiFi] Belum terhubung saat boot. Melanjutkan dalam mode offline (auto-reconnect aktif)."));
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
    wasConnected           = false;
    state.serverReachable  = false;
    lastReconnectAttemptMs = nowMs;
    state.nextRetryAtMs    = nowMs + TimingConfig::WIFI_RECONNECT_MS;
    state.retryPeriodMs    = TimingConfig::WIFI_RECONNECT_MS;
    Serial.println(F("[WiFi] Koneksi terputus! Perangkat masuk mode OFFLINE."));
    return;
  }

  if (hasPlaceholderCredentials()) {
    return;
  }

  if (nowMs - lastReconnectAttemptMs >= TimingConfig::WIFI_RECONNECT_MS) {
    lastReconnectAttemptMs = nowMs;
    state.nextRetryAtMs    = nowMs + TimingConfig::WIFI_RECONNECT_MS;
    state.retryPeriodMs    = TimingConfig::WIFI_RECONNECT_MS;
    Serial.println(F("[WiFi] Mencoba sambung ulang secara non-blocking..."));
    WiFi.reconnect();
  } else if (msUntil(state.nextRetryAtMs, nowMs) <= 0) {
    state.nextRetryAtMs = lastReconnectAttemptMs + TimingConfig::WIFI_RECONNECT_MS;
    state.retryPeriodMs = TimingConfig::WIFI_RECONNECT_MS;
  }
}

bool fetchSyncState(SyncPayload& outPayload) {
  outPayload = SyncPayload{};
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
    if (statusCode == HTTP_CODE_UNAUTHORIZED) {
      outPayload.authError = true;
    }
    Serial.printf("[API] GET /sync gagal (HTTP %d)\n", statusCode);
    http.end();
    return false;
  }

  char responseBody[384] = {0};
  readResponseBody(http, responseBody, sizeof(responseBody));
  http.end();

  JsonDocument doc;
  const DeserializationError err = deserializeJson(doc, responseBody);
  if (err) {
    Serial.printf("[API] Gagal parsing JSON /sync: %s\n", err.c_str());
    return false;
  }

  outPayload.authError          = false;
  outPayload.mode               = parseDeviceMode(doc["mode"] | "TRANSAKSI");
  outPayload.registrationTarget = parseRegistrationTarget(doc["registration_target"] | "");
  outPayload.muteAlarm          = doc["mute_alarm"] | false;
  outPayload.testBuzzer         = doc["test_buzzer"] | false;
  outPayload.humidityThreshold  = doc["humidity_threshold"] | ThresholdDefaults::HUMIDITY_MAX;
  outPayload.tempThreshold      = doc["temp_threshold"] | ThresholdDefaults::TEMP_MAX;
  outPayload.envAlertActive     = doc["env_alert_active"] | false;
  return true;
}

TelemetryResult postTelemetry(float temperature, float humidity) {
  TelemetryResult result = {false, false, false};
  if (WiFi.status() != WL_CONNECTED) {
    return result;
  }

  char url[160] = {0};
  buildEndpointUrl("/api/device/telemetry", url, sizeof(url));

  char requestBody[72] = {0};
  const int bodyLen = snprintf(requestBody,
                               sizeof(requestBody),
                               "{\"temperature\":%.1f,\"humidity\":%.1f}",
                               temperature,
                               humidity);
  if (bodyLen <= 0 || static_cast<size_t>(bodyLen) >= sizeof(requestBody)) {
    return result;
  }

  WiFiClient client;
  HTTPClient http;
  if (!http.begin(client, url)) {
    return result;
  }
  configureHttpHeaders(http);

  const int statusCode = http.POST(reinterpret_cast<uint8_t*>(requestBody), static_cast<size_t>(bodyLen));
  if (statusCode < 200 || statusCode >= 300) {
    Serial.printf("[API] POST /telemetry gagal (HTTP %d)\n", statusCode);
    http.end();
    return result;
  }

  char responseBody[256] = {0};
  readResponseBody(http, responseBody, sizeof(responseBody));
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
  result.authError     = false;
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

  char requestBody[192] = {0};
  int bodyLen = 0;
  if (activeMemberUid != nullptr && activeMemberUid[0] != '\0') {
    bodyLen = snprintf(
        requestBody,
        sizeof(requestBody),
        "{\"uid\":\"%s\",\"uid_len\":%u,\"sak\":\"0x%02X\",\"tag_type\":\"%s\",\"active_member_uid\":\"%s\"}",
        tag.uidHex,
        static_cast<unsigned int>(tag.uidLength),
        static_cast<unsigned int>(tag.sak),
        tag.tagType,
        activeMemberUid);
  } else {
    bodyLen = snprintf(
        requestBody,
        sizeof(requestBody),
        "{\"uid\":\"%s\",\"uid_len\":%u,\"sak\":\"0x%02X\",\"tag_type\":\"%s\",\"active_member_uid\":null}",
        tag.uidHex,
        static_cast<unsigned int>(tag.uidLength),
        static_cast<unsigned int>(tag.sak),
        tag.tagType);
  }
  if (bodyLen <= 0 || static_cast<size_t>(bodyLen) >= sizeof(requestBody)) {
    return result;
  }

  WiFiClient client;
  HTTPClient http;
  if (!http.begin(client, url)) {
    return result;
  }
  configureHttpHeaders(http);

  const int statusCode = http.POST(reinterpret_cast<uint8_t*>(requestBody), static_cast<size_t>(bodyLen));
  if (statusCode <= 0) {
    Serial.printf("[API] POST /scan gagal koneksi (kode %d)\n", statusCode);
    http.end();
    return result;
  }

  char responseBody[512] = {0};
  readResponseBody(http, responseBody, sizeof(responseBody));
  http.end();

  if (statusCode == HTTP_CODE_UNAUTHORIZED) {
    result.authError = true;
    copyJsonString("API Key Salah!", result.oledTitle, sizeof(result.oledTitle));
    copyJsonString("Cek secrets.h", result.oledDetail, sizeof(result.oledDetail));
    return result;
  }

  if (statusCode >= 500) {
    copyJsonString("Error Server", result.oledTitle, sizeof(result.oledTitle));
    snprintf(result.oledDetail, sizeof(result.oledDetail), "HTTP %d", statusCode);
    return result;
  }

  JsonDocument resDoc;
  const DeserializationError err = deserializeJson(resDoc, responseBody);
  if (err) {
    Serial.printf("[API] Gagal parsing JSON /scan: %s\n", err.c_str());
    return result;
  }

  if (statusCode < 200 || statusCode >= 300) {
    // Error validasi 4xx: server hidup (httpOk = true), hanya transaksi yang ditolak
    result.httpOk        = true;
    result.transactionOk = false;
    result.action        = ScanAction::DENIED;
    copyJsonString("Input Ditolak", result.oledTitle, sizeof(result.oledTitle));
    snprintf(result.oledDetail, sizeof(result.oledDetail), "Kode %d", statusCode);
    return result;
  }

  result.httpOk        = true;
  result.transactionOk = resDoc["ok"] | false;
  result.action        = parseScanAction(resDoc["action"] | "");
  result.buzzer        = parseBuzzerPattern(resDoc["buzzer"] | "NONE");
  result.led           = parseLedPattern(resDoc["led"] | "OFF");

  copyJsonString(resDoc["active_member_uid"] | "",   result.activeMemberUid,  sizeof(result.activeMemberUid));
  copyJsonString(resDoc["active_member_name"] | "",  result.activeMemberName, sizeof(result.activeMemberName));
  copyJsonString(resDoc["oled_title"] | "Respon",    result.oledTitle,        sizeof(result.oledTitle));
  copyJsonString(resDoc["oled_detail"] | "",         result.oledDetail,       sizeof(result.oledDetail));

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
