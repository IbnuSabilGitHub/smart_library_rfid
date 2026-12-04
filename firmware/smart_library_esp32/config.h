#pragma once

#include <Arduino.h>

// ============================================================================
// 1. PEMETAAN PIN GPIO ESP32 (Sesuai Skema Rangkaian Soal 4)
// ============================================================================
namespace Pins {
  constexpr uint8_t I2C_SDA   = 21;  // Jalur data I2C bersama (PN532 + OLED)
  constexpr uint8_t I2C_SCL   = 22;  // Jalur clock I2C bersama (PN532 + OLED)
  constexpr uint8_t DHT_DATA  = 33;  // Input digital single-wire sensor DHT11
  constexpr uint8_t BUZZER    = 25;  // Output Active Buzzer (modul 3-pin / driver NPN)
  constexpr uint8_t LED_GREEN = 26;  // Output LED Hijau (+ resistor seri 220 Ohm)
  constexpr uint8_t LED_RED   = 32;  // Output LED Merah (+ resistor seri 220 Ohm)
}

// ============================================================================
// 2. KONFIGURASI PERANGKAT KERAS & BUS I2C
// ============================================================================
namespace HardwareConfig {
  constexpr uint32_t SERIAL_BAUD_RATE     = 115200UL;

  // Kecepatan bus I2C dijaga tetap 100 kHz agar PN532 & OLED stabil di kabel jumper
  constexpr uint32_t I2C_CLOCK_HZ         = 100000UL;
  constexpr uint8_t  I2C_ADDR_PN532       = 0x24;
  constexpr uint8_t  I2C_ADDR_OLED        = 0x3C;

  // Ukuran layar OLED 0.96" SSD1306
  constexpr uint8_t  OLED_WIDTH           = 128;
  constexpr uint8_t  OLED_HEIGHT          = 64;
  constexpr int8_t   OLED_RESET_PIN       = -1;

  // Jumlah percobaan aktivasi pasif RF PN532 per siklus baca (~30-40 ms non-blocking)
  constexpr uint8_t  PN532_MAX_RETRIES    = 0x04;

  // Polaritas modul Active Buzzer:
  // - Ubah ke false bila modul Active Buzzer 3-pin berbunyi saat diberi logika LOW
  constexpr bool     BUZZER_ACTIVE_HIGH   = true;
}

// ============================================================================
// 3. INTERVAL WAKTU NON-BLOCKING (Berbasis millis(), Tanpa delay() Panjang)
// ============================================================================
namespace TimingConfig {
  constexpr uint32_t WIFI_BOOT_WAIT_MS        = 4000UL;   // Batas tunggu Wi-Fi saat booting awal
  constexpr uint32_t WIFI_RECONNECT_MS        = 10000UL;  // Interval coba sambung ulang Wi-Fi
  constexpr uint32_t SYNC_INTERVAL_MS         = 2000UL;   // Interval GET /api/device/sync
  constexpr uint32_t DHT_INTERVAL_MS          = 5000UL;   // Interval baca DHT11 & POST telemetri
  constexpr uint32_t RFID_POLL_INTERVAL_MS    = 120UL;    // Interval polling kartu/tag PN532
  constexpr uint16_t RFID_READ_TIMEOUT_MS     = 80U;      // Timeout baca frame I2C PN532
  constexpr uint32_t RFID_SAME_HOLD_MS        = 600UL;    // Penahan selama kartu masih menempel
  constexpr uint32_t RFID_DEBOUNCE_MS         = 3000UL;   // Proteksi tap ganda UID sama (< 3 dtk)
  constexpr uint32_t BORROW_SESSION_MS        = 15000UL;  // Timeout menunggu tap buku (15 dtk)
  constexpr uint32_t FEEDBACK_DISPLAY_MS      = 3500UL;   // Durasi tampil pesan transaksi di OLED
  constexpr uint32_t LED_SOLID_HOLD_MS        = 3000UL;   // Durasi nyala LED transaksi (3 dtk)
  constexpr uint32_t OLED_REFRESH_MS          = 250UL;    // Interval penyegaran layar OLED
  constexpr uint16_t HTTP_CONNECT_TIMEOUT_MS  = 1500U;    // Timeout koneksi TCP ke server
  constexpr uint16_t HTTP_RESPONSE_TIMEOUT_MS = 2500U;    // Timeout tunggu respon HTTP
}

// ============================================================================
// 4. AMBANG BATAS LINGKUNGAN DEFAULT & HISTERESIS (Ruang Koleksi Buku)
// ============================================================================
namespace ThresholdDefaults {
  constexpr float HUMIDITY_MAX        = 70.0f;  // Bahaya bila kelembapan >= 70% RH
  constexpr float TEMP_MAX            = 35.0f;  // Bahaya bila suhu >= 35.0 C
  constexpr float HUMIDITY_HYSTERESIS = 2.0f;   // Kembali normal bila RH < (batas - 2%)
  constexpr float TEMP_HYSTERESIS     = 1.0f;   // Kembali normal bila Suhu < (batas - 1 C)
}
