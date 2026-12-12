#pragma once

#include <Arduino.h>
#include "app_types.h"

// ============================================================================
// MODUL SENSOR & BUS (RFID-RC522 / MFRC522 SPI 13,56 MHz + I2C OLED + DHT11)
// ----------------------------------------------------------------------------
// - Mengelola inisialisasi bus I2C 400 kHz untuk OLED dan diagnostik alamat
// - Membaca UID fisik statis e-KTP (4-7 byte) & tag RFID buku via SPI RC522
// - Menerapkan proteksi kartu tertahan & debounce 3 detik anti tap ganda
// - Membaca suhu (°C) dan kelembapan relatif (% RH) dari sensor DHT11
// ============================================================================

namespace Sensors {
  // Inisialisasi Wire (GPIO 27/14 @ 400 kHz) dan cetak hasil I2C Scanner ke Serial
  void initI2CBus();

  // Tahan modul RFID-RC522 dalam mode hard power-down (RST LOW) selama kalibrasi Wi-Fi boot
  void holdRfidPowerDown();

  // Inisialisasi modul RFID-RC522 (SPI via GPIO Matrix) & gain antena adaptif (38/48/33 dB)
  bool initRfid();

  // Verifikasi kesehatan SPI, register RF, dan antena RC522 (re-init otomatis bila ter-reset)
  bool verifyRfidHealth();

  // Status kesiapan modul RFID-RC522 terkini (termasuk hasil auto-retry)
  bool isRfidReady();

  // Inisialisasi sensor DHT11 (GPIO 33)
  void initDht();

  // Memindai kartu/tag RFID-RC522 secara non-blocking beserta metadata SAK.
  // Mengembalikan true hanya bila ada UID baru yang lolos proteksi debounce 3 detik.
  bool pollRfidTag(uint32_t nowMs, RfidTagInfo& outTag);

  // Membaca suhu & kelembapan dari DHT11 (mengembalikan true bila nilai valid)
  bool readEnvironment(float& outTemperature, float& outHumidity);

  // Evaluasi ambang batas bahaya + histeresis secara lokal di ESP32
  void evaluateLocalEnvironmentAlert(SystemState& state);
}
