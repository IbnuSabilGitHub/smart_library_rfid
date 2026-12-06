#pragma once

#include <Arduino.h>
#include "app_types.h"

// ============================================================================
// MODUL JARINGAN WI-FI & KLIEN HTTP REST API (Header X-API-Key + JSON)
// ----------------------------------------------------------------------------
// Endpoint yang diakses:
//   1. GET  /api/device/sync      -> Sinkron mode, threshold, mute, & test buzzer
//   2. POST /api/device/telemetry -> Kirim suhu & kelembapan DHT11 tiap 5 detik
//   3. POST /api/device/scan      -> Kirim UID kartu/buku & sesi anggota aktif
// ============================================================================

namespace ApiClient {
  // Cek apakah secrets.h masih berisi nilai contoh default
  bool hasPlaceholderCredentials();

  // Koneksi awal Wi-Fi saat setup() dengan batas tunggu singkat (tidak hang selamanya)
  using BootTickCallback = void (*)(uint32_t elapsedMs, uint32_t maxWaitMs);
  bool connectWifiAtBoot(uint32_t maxWaitMs, BootTickCallback onTick = nullptr);

  // Menjaga koneksi Wi-Fi secara non-blocking di loop() (coba ulang tiap 10 detik)
  void maintainWifi(uint32_t nowMs, SystemState& state);

  // GET /api/device/sync
  bool fetchSyncState(SyncPayload& outPayload);

  // POST /api/device/telemetry
  TelemetryResult postTelemetry(float temperature, float humidity);

  // POST /api/device/scan
  ScanResult postRfidScan(const RfidTagInfo& tag, const char* activeMemberUid);
}
