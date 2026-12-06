#include "display_oled.h"

#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include <string.h>

namespace {
  // Parameter clkDuring & clkAfter diset eksplisit ke 100 kHz agar komunikasi
  // bus I2C ke OLED tetap stabil saat memakai kabel jumper breadboard.
  Adafruit_SSD1306 oled(
      HardwareConfig::OLED_WIDTH,
      HardwareConfig::OLED_HEIGHT,
      &Wire,
      HardwareConfig::OLED_RESET_PIN,
      HardwareConfig::I2C_CLOCK_HZ,
      HardwareConfig::I2C_CLOCK_HZ);

  bool     oledInitialized = false;
  uint32_t lastRenderMs    = 0;

  void copySafe(char* dest, size_t destSize, const char* src) {
    if (destSize == 0) return;
    if (src == nullptr) {
      dest[0] = '\0';
      return;
    }
    strncpy(dest, src, destSize - 1);
    dest[destSize - 1] = '\0';
  }

  void drawTopBar(const SystemState& state, uint32_t nowMs) {
    // Baris status atas dengan latar putih (inverted) saat kondisi bahaya berkedip
    const bool invertDanger = state.envAlertActive && (((nowMs / 500UL) % 2UL) == 0UL);
    if (invertDanger) {
      oled.fillRect(0, 0, HardwareConfig::OLED_WIDTH, 12, SSD1306_WHITE);
      oled.setTextColor(SSD1306_BLACK);
    } else {
      oled.setTextColor(SSD1306_WHITE);
    }

    oled.setCursor(2, 2);
    if (state.envAlertActive) {
      oled.print(state.muteAlarm ? F("! BAHAYA (MUTE)") : F("! ALARM BAHAYA"));
    } else if (state.mode == DeviceMode::REGISTRASI) {
      if (state.registrationTarget == RegistrationTarget::MEMBER) {
        oled.print(F("REG. ANGGOTA"));
      } else if (state.registrationTarget == RegistrationTarget::BOOK) {
        oled.print(F("REG. BUKU"));
      } else {
        oled.print(F("MODE REGISTRASI"));
      }
    } else {
      oled.print(F("MODE TRANSAKSI"));
    }

    // Indikator koneksi di sisi kanan atas
    oled.setCursor(96, 2);
    if (!state.wifiConnected) {
      oled.print(F("OFFLN"));
    } else if (!state.serverReachable) {
      oled.print(F("NOAPI"));
    } else {
      oled.print(F("WIFI"));
    }

    oled.setTextColor(SSD1306_WHITE);
    oled.drawFastHLine(0, 13, HardwareConfig::OLED_WIDTH, SSD1306_WHITE);
  }

  void drawMainContent(const SystemState& state, uint32_t nowMs) {
    char line1[22] = {0};
    char line2[28] = {0};
    char line3[22] = {0};

    // Prioritas 1: Pesan umpan balik hasil tap RFID / perintah remote
    if (state.hasFeedbackMessage) {
      copySafe(line1, sizeof(line1), state.feedbackTitle);
      copySafe(line2, sizeof(line2), state.feedbackDetail);
    }
    // Prioritas 2: Sesi peminjaman aktif dengan hitung mundur real-time (15..1 dtk)
    else if (state.hasActiveSession) {
      const uint32_t elapsedMs = nowMs - state.sessionStartedAtMs;
      const uint32_t remainSec = (elapsedMs < TimingConfig::BORROW_SESSION_MS)
                                   ? ((TimingConfig::BORROW_SESSION_MS - elapsedMs + 999UL) / 1000UL)
                                   : 0UL;
      copySafe(line1, sizeof(line1), state.activeMemberName);
      snprintf(line2, sizeof(line2), "Tap Buku (%lu dtk)", static_cast<unsigned long>(remainSec));
      copySafe(line3, sizeof(line3), "Tap KTP lg = Batal");
    }
    // Prioritas 3: Pengingat bila secrets.h belum dikonfigurasi
    else if (state.usingPlaceholderSecrets) {
      copySafe(line1, sizeof(line1), "Atur secrets.h!");
      copySafe(line2, sizeof(line2), "Isi SSID & IP Web");
      if (!state.rfidReady) {
        copySafe(line3, sizeof(line3), "Cek Modul RC522!");
      }
    }
    // Prioritas 4: Mode Registrasi menunggu tap kartu/buku baru
    else if (state.mode == DeviceMode::REGISTRASI) {
      if (state.registrationTarget == RegistrationTarget::MEMBER) {
        copySafe(line1, sizeof(line1), "Registrasi e-KTP");
        copySafe(line2, sizeof(line2), "Tempel Kartu e-KTP");
      } else if (state.registrationTarget == RegistrationTarget::BOOK) {
        copySafe(line1, sizeof(line1), "Registrasi Buku");
        copySafe(line2, sizeof(line2), "Tempel Stiker Buku");
      } else {
        copySafe(line1, sizeof(line1), "Siap Registrasi UID");
        copySafe(line2, sizeof(line2), "Tempel e-KTP / Buku");
      }
    }
    // Prioritas 5: Peringatan lingkungan aktif saat idle
    else if (state.envAlertActive) {
      copySafe(line1, sizeof(line1), "PERINGATAN RUANG!");
      snprintf(line2, sizeof(line2), "Batas %.0fC / %.0f%%RH",
               state.tempThreshold, state.humidityThreshold);
      copySafe(line3, sizeof(line3), state.muteAlarm ? "Buzzer: Muted" : "Cek Ruang Koleksi!");
    }
    // Prioritas 6: Tampilan normal siap melayani sirkulasi
    else {
      copySafe(line1, sizeof(line1), "Ready / Siap Tap");
      copySafe(line2, sizeof(line2), state.wifiConnected
                                       ? "Tempel e-KTP / Buku"
                                       : "Mode Offline (Lokal)");
      if (!state.rfidReady) {
        copySafe(line3, sizeof(line3), "Cek Modul RC522!");
      }
    }

    oled.setCursor(2, 18);
    oled.print(line1);

    oled.setCursor(2, 29);
    oled.print(line2);

    if (line3[0] != '\0') {
      oled.setCursor(2, 40);
      oled.print(line3);
    }
  }

  void drawBottomTelemetry(const SystemState& state) {
    oled.drawFastHLine(0, 51, HardwareConfig::OLED_WIDTH, SSD1306_WHITE);
    oled.setCursor(2, 55);

    if (state.dhtValid && !isnan(state.temperature) && !isnan(state.humidity)) {
      char footer[24] = {0};
      snprintf(footer, sizeof(footer), "T:%.1fC  RH:%.0f%% %s",
               state.temperature,
               state.humidity,
               state.muteAlarm ? "[M]" : "");
      oled.print(footer);
    } else {
      oled.print(F("DHT11: Membaca..."));
    }
  }
}  // namespace

namespace DisplayOled {

bool init() {
  // Pastikan OLED 0x3C benar-benar merespons ACK di bus I2C sebelum inisialisasi
  // (Adafruit_SSD1306::begin() hanya memeriksa alokasi RAM, bukan keberadaan fisik).
  Wire.beginTransmission(HardwareConfig::I2C_ADDR_OLED);
  if (Wire.endTransmission() != 0) {
    oledInitialized = false;
    Serial.println(F("[OLED] Perangkat 0x3C tidak merespons di bus I2C (belum terpasang/cek kabel)."));
    return false;
  }

  // periphBegin = false agar SSD1306 tidak memanggil Wire.begin() bawaan tanpa argumen
  // dan tetap menggunakan pin I2C kustom (GPIO 27/14) dari Sensors::initI2CBus().
  if (!oled.begin(SSD1306_SWITCHCAPVCC, HardwareConfig::I2C_ADDR_OLED, true, false)) {
    oledInitialized = false;
    Serial.println(F("[OLED] Gagal inisialisasi SSD1306 di alamat 0x3C!"));
    return false;
  }

  oledInitialized = true;
  oled.setTextWrap(false);
  oled.setTextSize(1);
  oled.setTextColor(SSD1306_WHITE);
  oled.clearDisplay();
  oled.display();

  Serial.println(F("[OLED] Layar 0.96\" 128x64 siap pada alamat 0x3C."));
  return true;
}

void showBootScreen(const char* subtitle) {
  if (!oledInitialized) return;

  oled.clearDisplay();
  oled.setTextSize(1);
  oled.setTextColor(SSD1306_WHITE);

  oled.setCursor(8, 8);
  oled.print(F("SMART LIBRARY IoT"));
  oled.drawFastHLine(0, 20, HardwareConfig::OLED_WIDTH, SSD1306_WHITE);

  oled.setCursor(8, 28);
  oled.print(F("Perpustakaan UMKT"));

  oled.setCursor(8, 44);
  if (subtitle != nullptr) {
    oled.print(subtitle);
  }

  oled.display();
}

void setFeedback(SystemState& state,
                 const char* title,
                 const char* detail,
                 uint32_t nowMs,
                 uint32_t holdMs) {
  copySafe(state.feedbackTitle, sizeof(state.feedbackTitle), title);
  copySafe(state.feedbackDetail, sizeof(state.feedbackDetail), detail);
  state.hasFeedbackMessage  = true;
  state.feedbackExpiresAtMs = nowMs + holdMs;
}

void update(uint32_t nowMs, SystemState& state, bool forceRedraw) {
  // Bersihkan pesan umpan balik bila masa tampilnya sudah habis
  if (state.hasFeedbackMessage && (int32_t)(nowMs - state.feedbackExpiresAtMs) >= 0) {
    state.hasFeedbackMessage = false;
    forceRedraw = true;
  }

  if (!oledInitialized) return;

  if (!forceRedraw && (nowMs - lastRenderMs < TimingConfig::OLED_REFRESH_MS)) {
    return;
  }
  lastRenderMs = nowMs;

  oled.clearDisplay();
  oled.setTextSize(1);
  drawTopBar(state, nowMs);
  drawMainContent(state, nowMs);
  drawBottomTelemetry(state);
  oled.display();
}

}  // namespace DisplayOled
