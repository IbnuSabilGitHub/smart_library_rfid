#pragma once

#include <Arduino.h>
#include "app_types.h"

// ============================================================================
// MODUL AKTUATOR & INDIKATOR NON-BLOCKING (Active Buzzer + LED Hijau & Merah)
// ----------------------------------------------------------------------------
// Seluruh pola bunyi dan kedipan dikendalikan berbasis millis() sehingga tidak
// pernah menghentikan pembacaan kartu RFID maupun monitoring suhu/kelembapan.
// ============================================================================

namespace Actuators {
  // Inisialisasi pin GPIO Buzzer & LED ke kondisi aman (mati)
  void init();

  // Isyarat singkat saat alat selesai booting (kedip LED hijau 1x)
  void playBootCue(uint32_t nowMs);

  // Memicu pola suara transaksi/tes pada Active Buzzer
  void playBuzzer(BuzzerPattern pattern, uint32_t nowMs);

  // Memicu pola LED umpan balik transaksi sementara (otomatis selesai setelah durasi)
  void showTransactionLed(LedPattern pattern, uint32_t nowMs);

  // Mengecek apakah buzzer sedang dalam fase bunyi pendek kritis (agar I2C OLED tidak menahan durasi bunyi)
  bool isBuzzerPulseActive(uint32_t nowMs, const SystemState& state);

  // Dipanggil di setiap iterasi loop() untuk memperbarui output Buzzer & LED
  void update(uint32_t nowMs, const SystemState& state);
}
