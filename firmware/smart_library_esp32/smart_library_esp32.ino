// ============================================================================
// SISTEM OTOMATISASI PEMINJAMAN & MONITORING BUKU PERPUSTAKAAN (ESP32)
// ----------------------------------------------------------------------------
// Studi Kasus : Perpustakaan Universitas Muhammadiyah Kalimantan Timur (UMKT)
// Mata Kuliah : Internet of Things dan Implementasinya (INF4323) - Kelompok 21
//
// Arsitektur Modular:
//   - config.h          : Pemetaan pin GPIO, alamat I2C, interval, & threshold
//   - secrets.example.h : Template Wi-Fi & API (salin menjadi secrets.h lokal)
//   - app_types.h/.cpp  : Tipe data enum & struct SystemState bersama
//   - actuators.h/.cpp  : Kendali Active Buzzer & LED non-blocking (millis)
//   - sensors.h/.cpp    : Bus SPI RC522 (UID 4-7B), I2C OLED 100 kHz, & DHT11
//   - display_oled.h/.cpp : Antarmuka layar OLED 0.96" I2C 128x64
//   - api_client.h/.cpp : Wi-Fi auto-reconnect & HTTP REST Client (X-API-Key)
// ============================================================================

#include <Arduino.h>
#include <string.h>

#include "config.h"
#include "app_types.h"
#include "actuators.h"
#include "sensors.h"
#include "display_oled.h"
#include "api_client.h"

namespace {
  SystemState gState;

  uint32_t lastSyncMs      = 0;
  uint32_t syncIntervalMs  = TimingConfig::SYNC_INTERVAL_MS;
  uint32_t lastDhtMs       = 0;

  void clearBorrowSession() {
    gState.hasActiveSession     = false;
    gState.activeMemberUid[0]   = '\0';
    gState.activeMemberName[0]  = '\0';
    gState.sessionStartedAtMs   = 0;
  }

  void startBorrowSession(const char* memberUid, const char* memberName, uint32_t nowMs) {
    strncpy(gState.activeMemberUid, memberUid, sizeof(gState.activeMemberUid) - 1);
    gState.activeMemberUid[sizeof(gState.activeMemberUid) - 1] = '\0';

    strncpy(gState.activeMemberName, memberName, sizeof(gState.activeMemberName) - 1);
    gState.activeMemberName[sizeof(gState.activeMemberName) - 1] = '\0';

    gState.hasActiveSession   = true;
    gState.sessionStartedAtMs = nowMs;
  }

  // 1. Sinkronisasi mode, ambang batas, status mute, & perintah /test (tiap 2 dtk; backoff 10 dtk bila gagal)
  void processRemoteSync(uint32_t nowMs) {
    if (!gState.wifiConnected) {
      syncIntervalMs = TimingConfig::SYNC_INTERVAL_MS;
      return;
    }
    // Tunda sync saat sesi pinjam 15 dtk aktif agar polling tap buku tetap responsif
    if (gState.hasActiveSession) {
      return;
    }
    if (lastSyncMs != 0 && (nowMs - lastSyncMs < syncIntervalMs)) {
      return;
    }
    lastSyncMs = nowMs;

    SyncPayload sync{};
    if (!ApiClient::fetchSyncState(sync)) {
      gState.serverReachable = false;
      syncIntervalMs         = TimingConfig::SYNC_BACKOFF_MS;
      return;
    }

    gState.serverReachable = true;
    syncIntervalMs         = TimingConfig::SYNC_INTERVAL_MS;

    // Bila berpindah ke Mode Registrasi saat ada sesi pinjam aktif, batalkan sesi
    if (gState.mode != sync.mode && sync.mode == DeviceMode::REGISTRASI && gState.hasActiveSession) {
      clearBorrowSession();
    }

    gState.mode               = sync.mode;
    gState.registrationTarget = sync.registrationTarget;
    gState.muteAlarm          = sync.muteAlarm;
    gState.humidityThreshold = sync.humidityThreshold;
    gState.tempThreshold     = sync.tempThreshold;

    // Evaluasi ulang ambang batas baru seketika terhadap pembacaan DHT11 terakhir
    Sensors::evaluateLocalEnvironmentAlert(gState);

    // Eksekusi perintah Test Buzzer satu kali dari Web Dashboard / Telegram Bot
    if (sync.testBuzzer) {
      Serial.println(F("[REMOTE] Menerima perintah Test Buzzer dari server."));
      Actuators::playBuzzer(BuzzerPattern::TEST_REMOTE, nowMs);
      Actuators::showTransactionLed(LedPattern::GREEN_BLINK, nowMs);
      DisplayOled::setFeedback(gState, "Test Buzzer", "Perintah Remote", nowMs, 2500UL);
      DisplayOled::update(nowMs, gState, true);
    }
  }

  // 2. Pembacaan DHT11, evaluasi alarm lokal, & pengiriman telemetri (tiap 5 dtk)
  void processEnvironmentMonitoring(uint32_t nowMs) {
    if (lastDhtMs != 0 && (nowMs - lastDhtMs < TimingConfig::DHT_INTERVAL_MS)) {
      return;
    }
    lastDhtMs = nowMs;

    float tempC     = NAN;
    float humidity  = NAN;
    if (!Sensors::readEnvironment(tempC, humidity)) {
      Serial.println(F("[DHT11] Gagal membaca sensor! Cek kabel data GPIO 33 & 3V3."));
      return;
    }

    gState.dhtValid    = true;
    gState.temperature = tempC;
    gState.humidity    = humidity;

    // Evaluasi alarm secara lokal agar proteksi tetap jalan meskipun Wi-Fi putus
    Sensors::evaluateLocalEnvironmentAlert(gState);

    Serial.printf("[DHT11] Suhu: %.1f C | RH: %.1f%% | Batas: %.0f C / %.0f%% | %s\n",
                  gState.temperature,
                  gState.humidity,
                  gState.tempThreshold,
                  gState.humidityThreshold,
                  gState.envAlertActive ? (gState.muteAlarm ? "BAHAYA (MUTED)" : "BAHAYA!") : "NORMAL");

    if (gState.wifiConnected && gState.serverReachable) {
      const TelemetryResult res = ApiClient::postTelemetry(gState.temperature, gState.humidity);
      if (res.httpOk) {
        gState.serverReachable = true;
        gState.envAlertActive  = res.envAlertActive;
        gState.muteAlarm       = res.muteAlarm;
      } else {
        gState.serverReachable = false;
        syncIntervalMs         = TimingConfig::SYNC_BACKOFF_MS;
      }
    }
  }

  // 3. Pemeriksaan batas waktu sesi peminjaman (auto-reset bila > 15 detik)
  void processBorrowSessionTimeout(uint32_t nowMs) {
    if (!gState.hasActiveSession) {
      return;
    }

    if (nowMs - gState.sessionStartedAtMs >= TimingConfig::BORROW_SESSION_MS) {
      Serial.printf("[SESI] Timeout 15 detik habis untuk %s. Kembali ke IDLE.\n",
                    gState.activeMemberName);
      clearBorrowSession();
      DisplayOled::setFeedback(gState, "Sesi Berakhir", "Waktu > 15 Detik", nowMs, 2000UL);
      DisplayOled::update(nowMs, gState, true);
    }
  }

  // 4. Pemindaian kartu e-KTP / tag buku RFID-RC522 & eksekusi transaksi
  void processRfidTransaction(uint32_t nowMs) {
    RfidTagInfo scannedTag{};
    const bool hasNewUid = Sensors::pollRfidTag(nowMs, scannedTag);
    gState.rfidReady = Sensors::isRfidReady();
    if (!hasNewUid) {
      return;
    }

    Serial.printf(
        "[RFID] UID=%s | Len=%uB | SAK=0x%02X | Tipe=%s\n",
        scannedTag.uidHex,
        scannedTag.uidLength,
        scannedTag.sak,
        scannedTag.tagType
    );

    // Bila Wi-Fi sedang putus, tolak transaksi sirkulasi dengan umpan balik jelas
    if (!gState.wifiConnected) {
      Actuators::playBuzzer(BuzzerPattern::FAST_3, nowMs);
      Actuators::showTransactionLed(LedPattern::RED_SOLID, nowMs);
      DisplayOled::setFeedback(gState, "Server Offline", "Cek Wi-Fi/Hotspot", nowMs);
      DisplayOled::update(nowMs, gState, true);
      return;
    }

    const char* currentSessionUid = gState.hasActiveSession ? gState.activeMemberUid : nullptr;
    const ScanResult scan = ApiClient::postRfidScan(scannedTag, currentSessionUid);
    const uint32_t afterHttpMs = millis();

    gState.serverReachable = scan.httpOk;

    // Bunyikan buzzer sesuai kontrak respons server
    Actuators::playBuzzer(scan.buzzer, afterHttpMs);

    // Perbarui sesi peminjaman & indikator LED berdasarkan aksi server
    if (scan.httpOk && scan.action == ScanAction::WAIT_BOOK && scan.activeMemberUid[0] != '\0') {
      startBorrowSession(scan.activeMemberUid, scan.activeMemberName, afterHttpMs);
      // Tampilkan sapaan singkat 1.5 detik lalu lanjut hitung mundur sesi di OLED
      DisplayOled::setFeedback(gState, scan.oledTitle, scan.oledDetail, afterHttpMs, 1500UL);
    } else {
      clearBorrowSession();
      Actuators::showTransactionLed(scan.led, afterHttpMs);
      DisplayOled::setFeedback(gState, scan.oledTitle, scan.oledDetail, afterHttpMs);
    }

    DisplayOled::update(afterHttpMs, gState, true);
  }
}  // namespace

// ============================================================================
// FUNGSI SETUP UTAMA (Dijalankan Satu Kali Saat ESP32 Menyala)
// ============================================================================
void setup() {
  Serial.begin(HardwareConfig::SERIAL_BAUD_RATE);
  delay(150);

  Serial.println();
  Serial.println(F("=================================================="));
  Serial.println(F("  SMART LIBRARY RFID & IoT - PERPUSTAKAAN UMKT    "));
  Serial.println(F("=================================================="));

  gState.usingPlaceholderSecrets = ApiClient::hasPlaceholderCredentials();

  // 1. Siapkan aktuator (Buzzer & LED) ke posisi aman
  Actuators::init();

  // 2. Siapkan bus I2C 100 kHz (OLED 0x3C), RFID-RC522 (SPI), dan sensor DHT11
  Sensors::initI2CBus();
  gState.oledReady = DisplayOled::init();
  DisplayOled::showBootScreen("Inisialisasi Sensor...");

  gState.rfidReady = Sensors::initRfid();
  Sensors::initDht();

  // 3. Hubungkan ke Wi-Fi 2.4 GHz (Hotspot)
  DisplayOled::showBootScreen("Menghubungkan Wi-Fi...");
  gState.wifiConnected = ApiClient::connectWifiAtBoot(TimingConfig::WIFI_BOOT_WAIT_MS);

  // 4. Berikan isyarat siap (kedip LED hijau 1x) dan tampilkan layar utama
  const uint32_t bootDoneMs = millis();
  Actuators::playBootCue(bootDoneMs);
  DisplayOled::setFeedback(
      gState,
      "Sistem Siap",
      gState.wifiConnected ? "Mode Transaksi" : "Mode Lokal/Offline",
      bootDoneMs,
      2000UL);
  DisplayOled::update(bootDoneMs, gState, true);

  Serial.println(F("[SISTEM] Inisialisasi selesai. Memasuki loop non-blocking."));
}

// ============================================================================
// FUNGSI LOOP UTAMA (Non-Blocking Berbasis millis())
// ============================================================================
void loop() {
  const uint32_t nowMs = millis();

  Actuators::update(nowMs, gState);
  ApiClient::maintainWifi(nowMs, gState);

  processRemoteSync(nowMs);
  processEnvironmentMonitoring(nowMs);
  processBorrowSessionTimeout(nowMs);
  processRfidTransaction(nowMs);

  DisplayOled::update(nowMs, gState);
}
