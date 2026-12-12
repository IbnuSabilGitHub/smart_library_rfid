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
//   - sensors.h/.cpp    : Bus SPI RC522 (UID 4-7B), I2C OLED 400 kHz, & DHT11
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
  uint8_t  httpFailStreak  = 0;
  bool     wasOperational  = false;

  OledIcon iconForScanAction(const ScanResult& scan) {
    if (!scan.httpOk) {
      return OledIcon::ERROR;
    }
    switch (scan.action) {
      case ScanAction::REGISTERED_UID:
      case ScanAction::SUCCESS:
        return OledIcon::SUCCESS;
      case ScanAction::WAIT_BOOK:
        return OledIcon::WAIT;
      case ScanAction::RETURN_LATE:
        return OledIcon::WARNING;
      case ScanAction::SESSION_CANCELLED:
        return OledIcon::INFO;
      case ScanAction::DENIED:
      case ScanAction::UNKNOWN:
      default:
        return OledIcon::ERROR;
    }
  }

  void onWifiBootTick(uint32_t elapsedMs, uint32_t maxWaitMs) {
    const uint32_t pct = (maxWaitMs > 0)
                           ? (40UL + (elapsedMs * 55UL) / maxWaitMs)
                           : 70UL;
    DisplayOled::showBootProgress(pct, true);
  }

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

  void applySyncPayload(const SyncPayload& sync, uint32_t nowMs, bool allowRemoteTest) {
    // Bila berpindah ke Mode Registrasi saat ada sesi pinjam aktif, batalkan sesi
    if (gState.mode != sync.mode && sync.mode == DeviceMode::REGISTRASI && gState.hasActiveSession) {
      clearBorrowSession();
    }

    gState.mode               = sync.mode;
    gState.registrationTarget = sync.registrationTarget;
    gState.muteAlarm          = sync.muteAlarm;
    gState.humidityThreshold  = sync.humidityThreshold;
    gState.tempThreshold      = sync.tempThreshold;

    // Evaluasi ulang ambang batas baru seketika terhadap pembacaan DHT11 terakhir
    Sensors::evaluateLocalEnvironmentAlert(gState);

    // Eksekusi perintah Test Buzzer satu kali dari Web Dashboard / Telegram Bot
    if (allowRemoteTest && sync.testBuzzer) {
      Serial.println(F("[REMOTE] Menerima perintah Test Buzzer dari server."));
      const uint32_t renderMs = millis();
      DisplayOled::setFeedback(gState, "Test Buzzer", "Perintah Remote", renderMs, 2500UL, OledIcon::INFO);
      DisplayOled::update(renderMs, gState, true);
      const uint32_t cueMs = millis();
      Actuators::playBuzzer(BuzzerPattern::TEST_REMOTE, cueMs);
      Actuators::showTransactionLed(LedPattern::GREEN_BLINK, cueMs);
    }
  }

  // Pantau transisi Operational <-> Offline: segera bunyikan buzzer, nyalakan LED Merah, & alihkan OLED
  void handleOperationalTransition(uint32_t nowMs) {
    const bool operationalNow = gState.isOperational();
    if (operationalNow == wasOperational) {
      return;
    }
    wasOperational = operationalNow;

    if (!operationalNow) {
      Serial.printf("[STATUS] PERANGKAT OFFLINE (%s)! Menonaktifkan layanan & menyalakan indikator merah.\n",
                    gState.authError ? "API Key ditolak" : (gState.wifiConnected ? "Website tidak terjangkau" : "Wi-Fi terputus"));
      clearBorrowSession();
      gState.hasFeedbackMessage = false;
      gState.envAlertActive     = false;

      if (!gState.wifiConnected && msUntil(gState.nextRetryAtMs, nowMs) <= 0) {
        gState.nextRetryAtMs = nowMs + TimingConfig::WIFI_RECONNECT_MS;
        gState.retryPeriodMs = TimingConfig::WIFI_RECONNECT_MS;
      } else if (gState.wifiConnected && msUntil(gState.nextRetryAtMs, nowMs) <= 0) {
        gState.nextRetryAtMs = nowMs + TimingConfig::SYNC_BACKOFF_MS;
        gState.retryPeriodMs = TimingConfig::SYNC_BACKOFF_MS;
      }

      DisplayOled::update(nowMs, gState, true);
      const uint32_t cueMs = millis();
      Actuators::showTransactionLed(LedPattern::OFF, cueMs);
      Actuators::playBuzzer(BuzzerPattern::FAST_3, cueMs);
    } else {
      Serial.println(F("[STATUS] Wi-Fi & Website terhubung + tersinkron. Perangkat SIAP operasional."));
      httpFailStreak       = 0;
      gState.authError     = false;
      gState.nextRetryAtMs = 0;
      gState.retryPeriodMs = 0;
      lastDhtMs            = 0;  // Segera baca DHT11 & kirim telemetri dengan threshold terbaru
      DisplayOled::update(nowMs, gState, true);
      const uint32_t cueMs = millis();
      Actuators::playBootCue(cueMs);
      Actuators::playBuzzer(BuzzerPattern::SHORT_1, cueMs);
    }
  }

  // 1. Sinkronisasi mode, ambang batas, status mute, & perintah /test (tiap 2 dtk; backoff 4 dtk bila gagal)
  void processRemoteSync(uint32_t nowMs) {
    if (!gState.wifiConnected) {
      gState.serverReachable = false;
      gState.authError       = false;
      httpFailStreak         = 0;
      syncIntervalMs         = TimingConfig::SYNC_INTERVAL_MS;
      lastSyncMs             = 0;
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
      const uint32_t afterSyncMs = millis();
      lastSyncMs = afterSyncMs;
      httpFailStreak++;

      // Bila 401 API Key salah, langsung vonis non-operasional tanpa retry cepat 600 ms
      if (!sync.authError && gState.serverReachable && httpFailStreak < 2) {
        syncIntervalMs = 600UL;
        return;
      }
      gState.authError       = sync.authError;
      gState.serverReachable = false;
      syncIntervalMs         = TimingConfig::SYNC_BACKOFF_MS;
      gState.nextRetryAtMs   = afterSyncMs + TimingConfig::SYNC_BACKOFF_MS;
      gState.retryPeriodMs   = TimingConfig::SYNC_BACKOFF_MS;
      return;
    }

    httpFailStreak         = 0;
    gState.authError       = false;
    gState.serverReachable = true;
    syncIntervalMs         = TimingConfig::SYNC_INTERVAL_MS;
    applySyncPayload(sync, millis(), true);
  }

  // 2. Pembacaan DHT11 & pengiriman telemetri (hanya aktif saat Wi-Fi & Website sinkron)
  void processEnvironmentMonitoring(uint32_t nowMs) {
    if (!gState.isOperational()) {
      return;
    }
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
        httpFailStreak         = 0;
        gState.serverReachable = true;
        gState.envAlertActive  = res.envAlertActive;
        gState.muteAlarm       = res.muteAlarm;
      } else {
        httpFailStreak++;
        // Jangan langsung vonis offline karena 1 paket telemetri hilang; jadwalkan verifikasi /sync 600 ms
        if (httpFailStreak < 2) {
          lastSyncMs     = millis();
          syncIntervalMs = 600UL;
        } else {
          const uint32_t failMs  = millis();
          gState.serverReachable = false;
          syncIntervalMs         = TimingConfig::SYNC_BACKOFF_MS;
          gState.nextRetryAtMs   = failMs + TimingConfig::SYNC_BACKOFF_MS;
          gState.retryPeriodMs   = TimingConfig::SYNC_BACKOFF_MS;
        }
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
      DisplayOled::setFeedback(gState, "Sesi Berakhir", "Waktu > 15 Detik", nowMs, 2000UL, OledIcon::WARNING);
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

    // Perangkat wajib online (Wi-Fi + Website sinkron). Jika salah satu offline, langsung tolak instan.
    if (!gState.isOperational()) {
      DisplayOled::update(nowMs, gState, true);
      const uint32_t cueMs = millis();
      Actuators::playBuzzer(BuzzerPattern::FAST_3, cueMs);
      Actuators::showTransactionLed(LedPattern::RED_SOLID, cueMs);
      return;
    }

    const char* currentSessionUid = gState.hasActiveSession ? gState.activeMemberUid : nullptr;
    const ScanResult scan = ApiClient::postRfidScan(scannedTag, currentSessionUid);
    const uint32_t afterHttpMs = millis();

    gState.serverReachable = scan.httpOk;
    if (!scan.httpOk) {
      gState.authError     = scan.authError;
      syncIntervalMs       = TimingConfig::SYNC_BACKOFF_MS;
      gState.nextRetryAtMs = afterHttpMs + TimingConfig::SYNC_BACKOFF_MS;
      gState.retryPeriodMs = TimingConfig::SYNC_BACKOFF_MS;
      handleOperationalTransition(afterHttpMs);
      return;
    }

    // Render OLED dahulu (~24 ms I2C 400 kHz), baru mulai pola buzzer/LED agar durasi ketukan presisi
    const OledIcon feedbackIcon = iconForScanAction(scan);
    if (scan.httpOk && scan.action == ScanAction::WAIT_BOOK && scan.activeMemberUid[0] != '\0') {
      startBorrowSession(scan.activeMemberUid, scan.activeMemberName, afterHttpMs);
      DisplayOled::setFeedback(gState, scan.oledTitle, scan.oledDetail, afterHttpMs, 1500UL, feedbackIcon);
      DisplayOled::update(afterHttpMs, gState, true);
      Actuators::playBuzzer(scan.buzzer, millis());
    } else {
      clearBorrowSession();
      DisplayOled::setFeedback(gState, scan.oledTitle, scan.oledDetail, afterHttpMs, TimingConfig::FEEDBACK_DISPLAY_MS, feedbackIcon);
      DisplayOled::update(afterHttpMs, gState, true);
      const uint32_t cueMs = millis();
      Actuators::showTransactionLed(scan.led, cueMs);
      Actuators::playBuzzer(scan.buzzer, cueMs);
    }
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

  // 1. Siapkan aktuator (Buzzer & LED) ke posisi aman dan tahan RC522 power-down saat Wi-Fi boot
  Actuators::init();
  Sensors::holdRfidPowerDown();

  // 2. Siapkan bus I2C (OLED 0x3C) dan sensor DHT11 terlebih dahulu (RC522 menyala setelah Wi-Fi)
  Sensors::initI2CBus();
  gState.oledReady = DisplayOled::init();
  DisplayOled::playBootSplash();
  DisplayOled::showBootProgress(20UL, false);

  Sensors::initDht();
  DisplayOled::showBootProgress(40UL, false);

  // 3. Hubungkan ke Wi-Fi 2.4 GHz (Hotspot) dengan animasi progres langsung
  gState.wifiConnected = ApiClient::connectWifiAtBoot(
      TimingConfig::WIFI_BOOT_WAIT_MS,
      onWifiBootTick);

  // Baru nyalakan antena RF RC522 setelah lonjakan kalibrasi Wi-Fi selesai (cegah brownout boot-loop)
  delay(80);
  gState.rfidReady = Sensors::initRfid();

  // 4. Wajib cek & sync dengan Website server sebelum dinyatakan siap operasional
  if (gState.wifiConnected) {
    DisplayOled::showBootProgress(92UL, true);
    SyncPayload initialSync{};
    if (ApiClient::fetchSyncState(initialSync)) {
      lastSyncMs             = millis();
      gState.authError       = false;
      gState.serverReachable = true;
      syncIntervalMs         = TimingConfig::SYNC_INTERVAL_MS;
      applySyncPayload(initialSync, lastSyncMs, false);
    } else {
      lastSyncMs             = millis();
      gState.authError       = initialSync.authError;
      gState.serverReachable = false;
      syncIntervalMs         = TimingConfig::SYNC_BACKOFF_MS;
      gState.nextRetryAtMs   = lastSyncMs + TimingConfig::SYNC_BACKOFF_MS;
      gState.retryPeriodMs   = TimingConfig::SYNC_BACKOFF_MS;
    }
  } else {
    gState.serverReachable = false;
    gState.nextRetryAtMs   = millis() + TimingConfig::WIFI_RECONNECT_MS;
    gState.retryPeriodMs   = TimingConfig::WIFI_RECONNECT_MS;
  }

  // 5. Render OLED awal DAHULU, baru mulai buzzer/LED dengan millis() segar
  //    agar pulsa awal buzzer tidak tertahan selama transfer I2C OLED.
  wasOperational = gState.isOperational();
  DisplayOled::playBootReadyCue(wasOperational);
  DisplayOled::update(millis(), gState, true);

  const uint32_t bootDoneMs = millis();
  if (wasOperational) {
    Actuators::playBootCue(bootDoneMs);
    Serial.println(F("[SISTEM] Wi-Fi & Website sinkron! Perangkat SIAP operasional."));
  } else {
    Actuators::playBuzzer(BuzzerPattern::FAST_3, bootDoneMs);
    Actuators::showTransactionLed(LedPattern::RED_SOLID, bootDoneMs);
    Serial.printf("[SISTEM] PERANGKAT OFFLINE (%s)! Menyalakan buzzer, LED merah, & layar offline.\n",
                  gState.authError ? "API Key ditolak" : (gState.wifiConnected ? "Website tidak terjangkau" : "Wi-Fi gagal terhubung"));
  }
}

// ============================================================================
// FUNGSI LOOP UTAMA (Non-Blocking Berbasis millis())
// ============================================================================
void loop() {
  uint32_t nowMs = millis();

  Actuators::update(nowMs, gState);
  ApiClient::maintainWifi(nowMs, gState);

  processRemoteSync(nowMs);
  nowMs = millis();  // Segarkan waktu pasca-HTTP agar durasi buzzer/LED tetap presisi
  handleOperationalTransition(nowMs);

  processEnvironmentMonitoring(nowMs);
  nowMs = millis();
  handleOperationalTransition(nowMs);

  processBorrowSessionTimeout(nowMs);
  processRfidTransaction(nowMs);

  DisplayOled::update(millis(), gState);
}
