#pragma once

#include <Arduino.h>
#include "app_types.h"

// ============================================================================
// MODUL SENSOR & BUS I2C (PN532 NFC/RFID 13,56 MHz + DHT11)
// ----------------------------------------------------------------------------
// - Mengelola inisialisasi bus I2C 100 kHz dan pemindaian diagnostik alamat
// - Membaca UID fisik statis e-KTP (4-7 byte) & tag RFID buku secara non-blocking
// - Menerapkan proteksi kartu tertahan & debounce 3 detik anti tap ganda
// - Membaca suhu (°C) dan kelembapan relatif (% RH) dari sensor DHT11
// ============================================================================

namespace Sensors {
  // Inisialisasi Wire (GPIO 21/22 @ 100 kHz) dan cetak hasil I2C Scanner ke Serial
  void initI2CBus();

  // Inisialisasi modul PN532 (I2C 0x24) dan konfigurasi retry non-blocking
  bool initRfid();

  // Inisialisasi sensor DHT11 (GPIO 33)
  void initDht();

  // Memindai kartu/tag RFID secara non-blocking.
  // Mengembalikan true hanya bila ada UID baru yang lolos proteksi debounce 3 detik.
  bool pollRfidUid(uint32_t nowMs, char* outUidHex, size_t outSize);

  // Membaca suhu & kelembapan dari DHT11 (mengembalikan true bila nilai valid)
  bool readEnvironment(float& outTemperature, float& outHumidity);

  // Evaluasi ambang batas bahaya + histeresis secara lokal di ESP32
  void evaluateLocalEnvironmentAlert(SystemState& state);
}
