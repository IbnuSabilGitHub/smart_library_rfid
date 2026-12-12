#pragma once

#include <Arduino.h>

// ============================================================================
// 1. PEMETAAN PIN GPIO ESP32 (Sesuai Skema Rangkaian Soal 4)
// ============================================================================
namespace Pins {
  // Bus I2C via GPIO Matrix sisi kiri ESP32 (OLED 0.96" SSD1306 alamat 0x3C)
  constexpr uint8_t I2C_SDA   = 27;  // Jalur data I2C OLED (sisi kiri, aman non-strapping)
  constexpr uint8_t I2C_SCL   = 14;  // Jalur clock I2C OLED (sisi kiri, hindari GPIO 12)

  // Bus SPI via GPIO Matrix (Modul RFID-RC522 / MFRC522 13,56 MHz - WAJIB 3.3V ONLY)
  constexpr uint8_t RFID_SS   = 23;  // Pin SDA (CS / SS) RC522
  constexpr uint8_t SPI_SCK   = 19;  // Pin SCK RC522
  constexpr uint8_t SPI_MOSI  = 18;  // Pin MOSI RC522
  constexpr uint8_t SPI_MISO  = 5;   // Pin MISO RC522
  constexpr uint8_t RFID_RST  = 4;   // Pin RST RC522

  // Sensor lingkungan & aktuator / indikator
  constexpr uint8_t DHT_DATA  = 33;  // Input digital single-wire sensor DHT11
  constexpr uint8_t BUZZER    = 32;  // Output Buzzer 2-pin (kaki panjang + -> GPIO 32 / driver NPN, kaki pendek - -> GND)
  constexpr uint8_t LED_GREEN = 26;  // Output LED Hijau (+ resistor seri 220 Ohm)
  constexpr uint8_t LED_RED   = 25;  // Output LED Merah (+ resistor seri 220 Ohm)
}

// ============================================================================
// 2. KONFIGURASI PERANGKAT KERAS & BUS I2C
// ============================================================================
namespace HardwareConfig {
  constexpr uint32_t SERIAL_BAUD_RATE     = 115200UL;

  // Naikkan bus I2C ke Fast Mode 400 kHz agar render OLED singkat (~24 ms) dan polling RFID lebih responsif
  constexpr uint32_t I2C_CLOCK_HZ         = 400000UL;
  constexpr uint8_t  I2C_ADDR_OLED        = 0x3C;

  // Ukuran layar OLED 0.96" SSD1306
  constexpr uint8_t  OLED_WIDTH           = 128;
  constexpr uint8_t  OLED_HEIGHT          = 64;
  constexpr int8_t   OLED_RESET_PIN       = -1;

  // Konfigurasi Buzzer 2-pin (kaki panjang = +, kaki pendek = -):
  // - BUZZER_ACTIVE_HIGH = true  : standar buzzer 2-pin (+ ke GPIO 32 / driver NPN, - ke GND)
  // - BUZZER_IS_PASSIVE  = false : Active Buzzer 2-pin (bunyi otomatis saat diberi HIGH)
  // - Ubah BUZZER_IS_PASSIVE ke true bila buzzer 2-pin Anda tipe Passive (butuh sinyal PWM/nada)
  constexpr bool     BUZZER_ACTIVE_HIGH   = true;
  constexpr bool     BUZZER_IS_PASSIVE    = false;
  constexpr uint16_t BUZZER_TONE_HZ       = 2500U;
}

// ============================================================================
// 3. INTERVAL WAKTU NON-BLOCKING (Berbasis millis(), Tanpa delay() Panjang)
// ============================================================================
namespace TimingConfig {
  constexpr uint32_t WIFI_BOOT_WAIT_MS        = 6000UL;   // Batas tunggu Wi-Fi saat booting awal
  constexpr uint32_t WIFI_RECONNECT_MS        = 10000UL;  // Interval coba sambung ulang Wi-Fi
  constexpr uint32_t SYNC_INTERVAL_MS         = 2000UL;   // Interval GET /api/device/sync normal
  constexpr uint32_t SYNC_BACKOFF_MS          = 4000UL;   // Interval coba ulang sync bila server tak terjangkau
  constexpr uint32_t DHT_INTERVAL_MS          = 5000UL;   // Interval baca DHT11 & POST telemetri
  constexpr uint32_t RFID_POLL_INTERVAL_MS    = 35UL;     // Interval polling SPI RC522
  constexpr uint32_t RFID_HEALTH_CHECK_MS     = 10000UL;  // Cek kesehatan VersionReg RC522 saat runtime
  constexpr uint32_t RFID_SAME_HOLD_MS        = 600UL;    // Penahan selama kartu masih menempel
  constexpr uint32_t RFID_DEBOUNCE_MS         = 3000UL;   // Proteksi tap ganda UID sama (< 3 dtk)
  constexpr uint32_t BORROW_SESSION_MS        = 15000UL;  // Timeout menunggu tap buku (15 dtk)
  constexpr uint32_t FEEDBACK_DISPLAY_MS      = 3500UL;   // Durasi tampil pesan transaksi di OLED
  constexpr uint32_t LED_SOLID_HOLD_MS        = 3000UL;   // Durasi nyala LED transaksi (3 dtk)
  constexpr uint32_t OLED_REFRESH_MS          = 200UL;    // Interval penyegaran layar OLED (~5 FPS, hemat waktu loop SPI)
  constexpr uint16_t HTTP_CONNECT_TIMEOUT_MS  = 1200U;    // Timeout koneksi TCP ke server (LAN lokal)
  constexpr uint16_t HTTP_RESPONSE_TIMEOUT_MS = 2000U;    // Timeout tunggu respon HTTP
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
