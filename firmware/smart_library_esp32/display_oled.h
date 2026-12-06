#pragma once

#include <Arduino.h>
#include "app_types.h"

// ============================================================================
// MODUL TAMPILAN LOKAL OLED 0.96" I2C 128x64 (SSD1306, Alamat 0x3C)
// ----------------------------------------------------------------------------
// Desain kontekstual berbasis karakter emoji adaptif:
//   - Saat Idle   : Header (y=0..12) tampil Suhu/RH + Sinyal, Utama (y=15..63)
//                   menampilkan karakter santai + ikon tap NFC.
//   - Saat Aktif  : Header disembunyikan agar layar penuh (y=0..63) menampilkan
//                   karakter emoji sesuai kondisi (kiri) + info penting (kanan).
// ============================================================================

namespace DisplayOled {
  // Inisialisasi OLED SSD1306 pada alamat 0x3C (I2C dijaga tetap 100 kHz)
  bool init();

  // Menampilkan animasi logo pembuka saat ESP32 baru dinyalakan
  void playBootSplash();

  // Menampilkan animasi interaktif saat inisialisasi sensor & koneksi Wi-Fi
  void showBootProgress(uint32_t progressPct, bool wifiStage);

  // Animasi singkat penanda sistem siap atau peringatan offline sebelum masuk loop
  void playBootReadyCue(bool operational);

  // Mengatur pesan umpan balik sementara (otomatis kembali ke tampilan utama)
  void setFeedback(SystemState& state,
                   const char* title,
                   const char* detail,
                   uint32_t nowMs,
                   uint32_t holdMs = TimingConfig::FEEDBACK_DISPLAY_MS,
                   OledIcon icon = OledIcon::INFO);

  // Merender ulang layar OLED secara berkala atau saat ada perubahan penting
  void update(uint32_t nowMs, SystemState& state, bool forceRedraw = false);
}
