#pragma once

#include <Arduino.h>
#include "app_types.h"

// ============================================================================
// MODUL TAMPILAN LOKAL OLED 0.96" I2C 128x64 (SSD1306, Alamat 0x3C)
// ----------------------------------------------------------------------------
// Tata letak 3 zona bebas tumpang tindih (maks. 21 karakter/baris):
//   [Baris Atas  y=0..11]  Mode (TRANSAKSI / REGISTRASI / BAHAYA!) & Status Wi-Fi
//   [Area Utama  y=16..46] Judul & detail status transaksi / hitung mundur sesi
//   [Baris Bawah y=53..63] Suhu (°C), Kelembapan (% RH), & indikator MUTE/ batas
// ============================================================================

namespace DisplayOled {
  // Inisialisasi OLED SSD1306 pada alamat 0x3C (I2C dijaga tetap 100 kHz)
  bool init();

  // Menampilkan layar sambutan / proses booting awal
  void showBootScreen(const char* subtitle);

  // Mengatur pesan umpan balik sementara (otomatis kembali ke tampilan utama)
  void setFeedback(SystemState& state,
                   const char* title,
                   const char* detail,
                   uint32_t nowMs,
                   uint32_t holdMs = TimingConfig::FEEDBACK_DISPLAY_MS);

  // Merender ulang layar OLED secara berkala atau saat ada perubahan penting
  void update(uint32_t nowMs, SystemState& state, bool forceRedraw = false);
}
