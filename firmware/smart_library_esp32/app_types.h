#pragma once

#include <Arduino.h>
#include "config.h"

// ============================================================================
// TIPE DATA & STATE BERSAMA ANTAR MODUL FIRMWARE
// Selaras penuh dengan kontrak tipe di backend (web/lib/types.ts)
// ============================================================================

enum class DeviceMode : uint8_t {
  TRANSAKSI = 0,
  REGISTRASI = 1
};

enum class RegistrationTarget : uint8_t {
  NONE = 0,
  MEMBER,
  BOOK
};

enum class BuzzerPattern : uint8_t {
  NONE = 0,
  SHORT_1,      // 1x pendek: tap e-KTP valid / registrasi UID / batal sesi
  SHORT_2,      // 2x pendek: peminjaman atau pengembalian tepat waktu sukses
  LONG_1,       // 1x panjang: pengembalian buku terlambat (overdue)
  FAST_3,       // 3x cepat: transaksi ditolak / kartu tidak terdaftar / offline
  TEST_REMOTE   // Pola khusus uji fungsi buzzer dari Web Dashboard / Telegram
};

enum class LedPattern : uint8_t {
  OFF = 0,
  GREEN_BLINK,  // Menunggu tap buku / mode registrasi
  GREEN_SOLID,  // Transaksi berhasil (3 detik)
  RED_BLINK,    // Pengembalian terlambat / peringatan bahaya
  RED_SOLID     // Transaksi ditolak (3 detik)
};

enum class ScanAction : uint8_t {
  UNKNOWN = 0,
  REGISTERED_UID,
  WAIT_BOOK,
  SUCCESS,
  RETURN_LATE,
  DENIED,
  SESSION_CANCELLED
};

// Metadata fisik kartu/tag yang terbaca dari modul RFID-RC522 (UID + SAK)
struct RfidTagInfo {
  char    uidHex[24];
  uint8_t uidLength;
  uint8_t sak;
  char    tagType[12];  // "EKTP", "STICKER", atau "UNKNOWN"
};

// Hasil sinkronisasi berkala dari GET /api/device/sync
struct SyncPayload {
  DeviceMode         mode;
  RegistrationTarget registrationTarget;
  bool               muteAlarm;
  bool       testBuzzer;
  float      humidityThreshold;
  float      tempThreshold;
  bool       envAlertActive;
};

// Hasil pemrosesan kartu/tag dari POST /api/device/scan
struct ScanResult {
  bool          httpOk;
  bool          transactionOk;
  ScanAction    action;
  char          activeMemberUid[24];
  char          activeMemberName[32];
  char          oledTitle[24];
  char          oledDetail[24];
  BuzzerPattern buzzer;
  LedPattern    led;
};

// Hasil pengiriman telemetri dari POST /api/device/telemetry
struct TelemetryResult {
  bool httpOk;
  bool envAlertActive;
  bool muteAlarm;
};

// State terpusat perangkat ESP32 yang dibaca oleh modul UI, sensor, dan jaringan
struct SystemState {
  // Status perangkat keras
  bool  rfidReady        = false;
  bool  oledReady        = false;
  bool  dhtValid         = false;
  bool  wifiConnected    = false;
  bool  serverReachable  = false;
  bool  usingPlaceholderSecrets = false;

  // Pembacaan sensor lingkungan terakhir
  float temperature      = NAN;
  float humidity         = NAN;

  // Konfigurasi & status alarm (tersinkron dengan server + evaluasi lokal)
  DeviceMode         mode               = DeviceMode::TRANSAKSI;
  RegistrationTarget registrationTarget = RegistrationTarget::NONE;
  float              humidityThreshold  = ThresholdDefaults::HUMIDITY_MAX;
  float      tempThreshold     = ThresholdDefaults::TEMP_MAX;
  bool       envAlertActive    = false;
  bool       muteAlarm         = false;

  // Sesi peminjaman aktif (setelah tap e-KTP valid, menunggu tap buku <= 15 dtk)
  bool     hasActiveSession      = false;
  char     activeMemberUid[24]   = {0};
  char     activeMemberName[32]  = {0};
  uint32_t sessionStartedAtMs    = 0;

  // Pesan umpan balik sementara di layar OLED (tampil selama FEEDBACK_DISPLAY_MS)
  bool     hasFeedbackMessage    = false;
  char     feedbackTitle[24]     = {0};
  char     feedbackDetail[24]    = {0};
  uint32_t feedbackExpiresAtMs   = 0;
};

// Helper konversi string dari JSON API ke enum internal
BuzzerPattern parseBuzzerPattern(const char* raw);
LedPattern    parseLedPattern(const char* raw);
ScanAction         parseScanAction(const char* raw);
DeviceMode         parseDeviceMode(const char* raw);
RegistrationTarget parseRegistrationTarget(const char* raw);
