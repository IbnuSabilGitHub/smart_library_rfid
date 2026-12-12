#include "display_oled.h"
#include "actuators.h"

#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include <pgmspace.h>
#include <string.h>

namespace {
  // Parameter clkDuring & clkAfter diset eksplisit mengikuti HardwareConfig::I2C_CLOCK_HZ (400 kHz)
  // agar render OLED singkat (~24 ms) sehingga polling SPI RC522 tetap responsif.
  Adafruit_SSD1306 oled(
      HardwareConfig::OLED_WIDTH,
      HardwareConfig::OLED_HEIGHT,
      &Wire,
      HardwareConfig::OLED_RESET_PIN,
      HardwareConfig::I2C_CLOCK_HZ,
      HardwareConfig::I2C_CLOCK_HZ);

  constexpr size_t OLED_BUFFER_BYTES =
      (static_cast<size_t>(HardwareConfig::OLED_WIDTH) * HardwareConfig::OLED_HEIGHT) / 8U;

  bool     oledInitialized = false;
  bool     hasSentCache    = false;
  uint32_t lastRenderMs    = 0;
  uint8_t  lastSentBuffer[OLED_BUFFER_BYTES] = {0};

  // Kirim framebuffer ke I2C hanya jika ada piksel yang benar-benar berubah (hemat ~24 ms per frame identik)
  void flushDisplayIfChanged(bool forceFlush = false) {
    const uint8_t* currentBuf = oled.getBuffer();
    if (!forceFlush && hasSentCache && memcmp(currentBuf, lastSentBuffer, OLED_BUFFER_BYTES) == 0) {
      return;
    }
    oled.display();
    memcpy(lastSentBuffer, currentBuf, OLED_BUFFER_BYTES);
    hasSentCache = true;
  }

  // Ikon tetes air 8x8 px (PROGMEM agar hemat RAM)
  const uint8_t ICON_DROPLET_8X8[] PROGMEM = {
    0b00010000,
    0b00111000,
    0b00111000,
    0b01111100,
    0b01101100,
    0b01111100,
    0b00111000,
    0b00000000
  };

  void copySafe(char* dest, size_t destSize, const char* src) {
    if (destSize == 0) return;
    if (src == nullptr) {
      dest[0] = '\0';
      return;
    }
    strncpy(dest, src, destSize - 1);
    dest[destSize - 1] = '\0';
  }

  // Teks geser halus (marquee) tanpa alokasi heap, dimasking rapi di batas area kanan & kiri
  void drawMarqueeText(int16_t x,
                       int16_t y,
                       int16_t maxRightX,
                       const char* text,
                       uint32_t nowMs,
                       uint32_t startMs) {
    if (text == nullptr || text[0] == '\0') return;

    const int16_t availW = maxRightX - x;
    const int16_t textW  = static_cast<int16_t>(strlen(text)) * 6;
    if (textW <= availW) {
      oled.setCursor(x, y);
      oled.print(text);
      return;
    }

    constexpr uint32_t PAUSE_MS    = 700UL;
    constexpr uint32_t PX_STEP_MS  = 75UL;
    constexpr int16_t  WRAP_GAP_PX = 24;

    const uint32_t elapsed = nowMs - startMs;
    int16_t offset = 0;
    if (elapsed > PAUSE_MS) {
      const int16_t cycle = textW + WRAP_GAP_PX;
      offset = static_cast<int16_t>(((elapsed - PAUSE_MS) / PX_STEP_MS) % static_cast<uint32_t>(cycle));
    }

    oled.setCursor(x - offset, y);
    oled.print(text);

    const int16_t nextCopyX = x - offset + textW + WRAP_GAP_PX;
    if (nextCopyX < maxRightX) {
      oled.setCursor(nextCopyX, y);
      oled.print(text);
    }

    if (x > 0) {
      oled.fillRect(0, y, x, 8, SSD1306_BLACK);
    }
    if (maxRightX < HardwareConfig::OLED_WIDTH) {
      oled.fillRect(maxRightX, y, HardwareConfig::OLED_WIDTH - maxRightX, 8, SSD1306_BLACK);
    }
  }

  void drawMuteIcon(int16_t x, int16_t y, uint16_t fg, uint16_t bg) {
    oled.fillRect(x, y + 2, 2, 4, fg);
    oled.fillTriangle(x + 2, y + 2, x + 5, y, x + 5, y + 7, fg);
    oled.drawLine(x, y + 1, x + 7, y + 7, bg);
    oled.drawLine(x, y, x + 8, y + 7, fg);
  }

  void drawBellIcon(int16_t x, int16_t y, uint16_t fg) {
    oled.fillCircle(x + 4, y + 3, 3, fg);
    oled.fillRect(x + 1, y + 3, 7, 3, fg);
    oled.drawFastHLine(x, y + 6, 9, fg);
    oled.fillRect(x + 3, y + 7, 3, 1, fg);
  }

  void drawThermometerIcon(int16_t x, int16_t y, uint16_t fg) {
    oled.drawFastVLine(x + 2, y, 6, fg);
    oled.drawFastVLine(x + 3, y, 6, fg);
    oled.fillCircle(x + 2, y + 6, 2, fg);
    oled.drawPixel(x + 5, y + 1, fg);
    oled.drawPixel(x + 5, y + 3, fg);
  }

  // Cetak nilai suhu + simbol derajat °C secara konsisten, mengembalikan posisi X akhir
  int16_t drawTempCelsius(int16_t x, int16_t y, float tempC, uint16_t fg) {
    char tempBuf[10] = {0};
    snprintf(tempBuf, sizeof(tempBuf), "%.1f", tempC);
    oled.setCursor(x, y);
    oled.print(tempBuf);

    const int16_t degX = x + static_cast<int16_t>(strlen(tempBuf)) * 6 + 1;
    oled.drawCircle(degX, y + 1, 1, fg);
    oled.setCursor(degX + 3, y);
    oled.print('C');
    return degX + 9;
  }

  void drawTelemetryInline(int16_t x, int16_t y, const SystemState& state, uint32_t nowMs) {
    drawThermometerIcon(x, y, SSD1306_WHITE);
    if (state.dhtValid) {
      const int16_t endTempX = drawTempCelsius(x + 8, y, state.temperature, SSD1306_WHITE);
      const int16_t dropX    = endTempX + 3;
      oled.drawBitmap(dropX, y, ICON_DROPLET_8X8, 8, 8, SSD1306_WHITE);

      char humBuf[8] = {0};
      snprintf(humBuf, sizeof(humBuf), "%.0f%%", state.humidity);
      oled.setCursor(dropX + 10, y);
      oled.print(humBuf);
    } else {
      const uint8_t dots = static_cast<uint8_t>((nowMs / 350UL) % 4UL);
      oled.setCursor(x + 9, y);
      oled.print(F("DHT"));
      for (uint8_t i = 0; i < dots; i++) {
        oled.print('.');
      }
    }
  }

  void drawNetworkStatusIcon(const SystemState& state, uint32_t nowMs) {
    const int16_t barX = 113;
    const int16_t barY = 10;

    for (uint8_t i = 0; i < 3; i++) {
      const int16_t h = 3 + static_cast<int16_t>(i) * 2;
      oled.fillRect(barX + i * 4, barY - h, 3, h, SSD1306_WHITE);
    }

    const bool txPulse = ((nowMs / 750UL) % 2UL) == 0UL;
    oled.drawFastVLine(103, 3, 6, SSD1306_WHITE);
    oled.drawPixel(102, 4, SSD1306_WHITE);
    oled.drawPixel(104, 4, SSD1306_WHITE);
    oled.drawFastVLine(107, 3, 6, SSD1306_WHITE);
    oled.drawPixel(106, 7, SSD1306_WHITE);
    oled.drawPixel(108, 7, SSD1306_WHITE);
    if (txPulse) {
      oled.drawPixel(103, 2, SSD1306_WHITE);
    }
  }

  // Karakter emoji adaptif konsisten (mata + mulut + aksesori mikro)
  // Area aman ~42x36 px dari (baseX, baseY)
  enum class FaceMood : uint8_t {
    CALM = 0,     // Idle normal: kedip alami, lirik kanan-kiri, senyum kecil
    CURIOUS,      // Mode registrasi / tunggu tap: mata lebar melirik kanan + mulut 'o'
    ATTENTIVE,    // Sesi pinjam 15 dtk: fokus menatap kanan + kedip cepat
    HAPPY,        // Sukses: ^ ◡ ^ memantul ceria + kilau bintang
    SWEAT,        // Terlambat / warning: alis miring cemas + tetes keringat turun
    ANGRY_SHAKE,  // Ditolak / error: > < menggeleng cepat + cemberut zig-zag
    SINGING,      // Test buzzer / info: ^ o ^ + gelombang suara
    OVERHEAT,     // Alarm suhu/RH: mata kaget + garis uap panas di atas kepala
    DIZZY,        // Offline: mata X_X + mulut bergelombang
    SLEEPY        // Boot awal: kelopak mengantuk
  };

  void drawEmojiFace(int16_t baseX,
                     int16_t baseY,
                     FaceMood mood,
                     uint32_t nowMs,
                     uint32_t startMs) {
    const uint32_t age = nowMs - startMs;
    int16_t dx = 0;
    int16_t dy = 0;

    if (mood == FaceMood::HAPPY) {
      dy = (((nowMs / 190UL) % 2UL) == 0UL) ? -2 : 0;
    } else if (mood == FaceMood::ANGRY_SHAKE && age < 650UL) {
      dx = (((age / 75UL) % 2UL) == 0UL) ? -2 : 2;
    }

    const uint8_t lookPhase = static_cast<uint8_t>((nowMs / 1100UL) % 4UL);
    int16_t lookX = 0;
    if (mood == FaceMood::CALM) {
      if (lookPhase == 1) lookX = 2;
      else if (lookPhase == 3) lookX = -2;
    } else if (mood == FaceMood::CURIOUS || mood == FaceMood::ATTENTIVE) {
      lookX = 2;  // Melirik ke panel informasi di sisi kanan
    }

    const int16_t lx = baseX + dx + lookX;
    const int16_t rx = baseX + 22 + dx + lookX;
    const int16_t ey = baseY + 4 + dy;
    const int16_t mx = baseX + 19 + dx + (lookX / 2);
    const int16_t my = baseY + 26 + dy;

    const bool normalBlink = (nowMs % 3400UL) > 3250UL;
    const bool fastBlink   = (nowMs % 2200UL) > 2080UL;

    switch (mood) {
      case FaceMood::HAPPY:
      case FaceMood::SINGING: {
        // Mata melengkung ceria (^ ^)
        for (int16_t t = 0; t < 2; t++) {
          oled.drawLine(lx + 1, ey + 9 + t, lx + 7, ey + 2 + t, SSD1306_WHITE);
          oled.drawLine(lx + 7, ey + 2 + t, lx + 13, ey + 9 + t, SSD1306_WHITE);
          oled.drawLine(rx + 1, ey + 9 + t, rx + 7, ey + 2 + t, SSD1306_WHITE);
          oled.drawLine(rx + 7, ey + 2 + t, rx + 13, ey + 9 + t, SSD1306_WHITE);
        }

        if (mood == FaceMood::HAPPY) {
          // Senyum lebar ceria + kilau bintang
          oled.drawLine(mx - 6, my - 1, mx - 3, my + 2, SSD1306_WHITE);
          oled.drawFastHLine(mx - 3, my + 2, 7, SSD1306_WHITE);
          oled.drawLine(mx + 3, my + 2, mx + 6, my - 1, SSD1306_WHITE);
          oled.drawLine(mx - 5, my - 1, mx - 3, my + 1, SSD1306_WHITE);
          oled.drawLine(mx + 3, my + 1, mx + 5, my - 1, SSD1306_WHITE);

          if (((nowMs / 240UL) % 2UL) == 0UL) {
            oled.drawPixel(baseX, baseY + 2, SSD1306_WHITE);
            oled.drawPixel(baseX + 39, baseY + 2, SSD1306_WHITE);
            oled.drawPixel(baseX + 39, baseY + 26, SSD1306_WHITE);
          }
        } else {
          // Mulut 'o' bersiul + gelombang suara
          oled.drawCircle(mx, my + 1, 3, SSD1306_WHITE);
          const uint8_t wave = static_cast<uint8_t>((nowMs / 200UL) % 3UL);
          if (wave >= 1) oled.drawFastVLine(mx + 9, my - 2, 6, SSD1306_WHITE);
          if (wave >= 2) oled.drawFastVLine(mx + 12, my - 4, 10, SSD1306_WHITE);
        }
        break;
      }

      case FaceMood::ANGRY_SHAKE: {
        // Mata > < tajam
        for (int16_t t = 0; t < 2; t++) {
          oled.drawLine(lx + 2, ey + 1 + t, lx + 12, ey + 6 + t, SSD1306_WHITE);
          oled.drawLine(lx + 2, ey + 11 + t, lx + 12, ey + 6 + t, SSD1306_WHITE);
          oled.drawLine(rx + 12, ey + 1 + t, rx + 2, ey + 6 + t, SSD1306_WHITE);
          oled.drawLine(rx + 12, ey + 11 + t, rx + 2, ey + 6 + t, SSD1306_WHITE);
        }
        // Mulut zig-zag kesal
        oled.drawLine(mx - 6, my + 2, mx - 2, my - 1, SSD1306_WHITE);
        oled.drawLine(mx - 2, my - 1, mx + 2, my + 2, SSD1306_WHITE);
        oled.drawLine(mx + 2, my + 2, mx + 6, my - 1, SSD1306_WHITE);
        break;
      }

      case FaceMood::OVERHEAT: {
        // Mata berkedip kaget + mulut 'O' + garis uap panas di atas
        const bool alt = ((nowMs / 240UL) % 2UL) == 0UL;
        if (alt) {
          oled.drawLine(lx + 2, ey + 2, lx + 12, ey + 7, SSD1306_WHITE);
          oled.drawLine(lx + 2, ey + 12, lx + 12, ey + 7, SSD1306_WHITE);
          oled.drawLine(rx + 12, ey + 2, rx + 2, ey + 7, SSD1306_WHITE);
          oled.drawLine(rx + 12, ey + 12, rx + 2, ey + 7, SSD1306_WHITE);
        } else {
          oled.fillRoundRect(lx, ey, 15, 14, 5, SSD1306_WHITE);
          oled.fillRoundRect(rx, ey, 15, 14, 5, SSD1306_WHITE);
          oled.fillCircle(lx + 7, ey + 7, 3, SSD1306_BLACK);
          oled.fillCircle(rx + 7, ey + 7, 3, SSD1306_BLACK);
        }
        oled.drawCircle(mx, my + 1, 4, SSD1306_WHITE);

        const int16_t heatShift = static_cast<int16_t>((nowMs / 220UL) % 3UL);
        oled.drawFastVLine(baseX + 8, baseY - heatShift, 4, SSD1306_WHITE);
        oled.drawFastVLine(baseX + 20, baseY - 1 - heatShift, 4, SSD1306_WHITE);
        oled.drawFastVLine(baseX + 32, baseY - heatShift, 4, SSD1306_WHITE);
        break;
      }

      case FaceMood::DIZZY: {
        // Mata X_X (berkedip singkat tiap 2,5 dtk agar tetap hidup)
        if ((nowMs % 2500UL) > 2350UL) {
          oled.fillRoundRect(lx, ey + 6, 15, 3, 1, SSD1306_WHITE);
          oled.fillRoundRect(rx, ey + 6, 15, 3, 1, SSD1306_WHITE);
        } else {
          oled.drawLine(lx + 3, ey + 2, lx + 12, ey + 11, SSD1306_WHITE);
          oled.drawLine(lx + 4, ey + 2, lx + 12, ey + 10, SSD1306_WHITE);
          oled.drawLine(lx + 3, ey + 11, lx + 12, ey + 2, SSD1306_WHITE);
          oled.drawLine(rx + 3, ey + 2, rx + 12, ey + 11, SSD1306_WHITE);
          oled.drawLine(rx + 4, ey + 2, rx + 12, ey + 10, SSD1306_WHITE);
          oled.drawLine(rx + 3, ey + 11, rx + 12, ey + 2, SSD1306_WHITE);
        }
        oled.drawLine(mx - 5, my + 1, mx - 1, my - 1, SSD1306_WHITE);
        oled.drawLine(mx - 1, my - 1, mx + 3, my + 1, SSD1306_WHITE);
        oled.drawLine(mx + 3, my + 1, mx + 6, my - 1, SSD1306_WHITE);
        break;
      }

      case FaceMood::SLEEPY: {
        oled.fillRoundRect(lx, ey + 6, 15, 3, 1, SSD1306_WHITE);
        oled.fillRoundRect(rx, ey + 6, 15, 3, 1, SSD1306_WHITE);
        oled.drawFastHLine(mx - 3, my + 1, 6, SSD1306_WHITE);
        break;
      }

      case FaceMood::SWEAT: {
        // Mata cemas + alis miring + tetes keringat animasi
        oled.fillRoundRect(lx, ey + 1, 15, 13, 4, SSD1306_WHITE);
        oled.fillRoundRect(rx, ey + 1, 15, 13, 4, SSD1306_WHITE);
        oled.fillCircle(lx + 7, ey + 8, 2, SSD1306_BLACK);
        oled.fillCircle(rx + 7, ey + 8, 2, SSD1306_BLACK);
        oled.fillTriangle(lx, ey + 1, lx + 15, ey + 1, lx, ey + 6, SSD1306_BLACK);
        oled.fillTriangle(rx, ey + 1, rx + 15, ey + 1, rx + 15, ey + 6, SSD1306_BLACK);

        // Mulut datar agak melengkung turun
        oled.drawFastHLine(mx - 5, my, 10, SSD1306_WHITE);
        oled.drawPixel(mx - 6, my + 1, SSD1306_WHITE);
        oled.drawPixel(mx + 5, my + 1, SSD1306_WHITE);

        // Tetes keringat bergerak turun di pelipis kanan
        const int16_t dropY = baseY + 1 + static_cast<int16_t>((nowMs / 180UL) % 8UL);
        oled.drawPixel(baseX + 38, dropY, SSD1306_WHITE);
        oled.fillRect(baseX + 37, dropY + 1, 3, 3, SSD1306_WHITE);
        break;
      }

      case FaceMood::CURIOUS:
      case FaceMood::ATTENTIVE:
      case FaceMood::CALM:
      default: {
        const bool blinking = (mood == FaceMood::ATTENTIVE) ? fastBlink : normalBlink;
        if (blinking) {
          oled.fillRoundRect(lx, ey + 6, 15, 3, 1, SSD1306_WHITE);
          oled.fillRoundRect(rx, ey + 6, 15, 3, 1, SSD1306_WHITE);
        } else {
          const int16_t eyeH = (mood == FaceMood::CURIOUS) ? 16 : 14;
          const int16_t eyeY = (mood == FaceMood::CURIOUS) ? (ey - 1) : ey;
          oled.fillRoundRect(lx, eyeY, 15, eyeH, 4, SSD1306_WHITE);
          oled.fillRoundRect(rx, eyeY, 15, eyeH, 4, SSD1306_WHITE);
          oled.fillCircle(lx + 5 + (lookX > 0 ? 2 : 0), eyeY + 5, 2, SSD1306_BLACK);
          oled.fillCircle(rx + 5 + (lookX > 0 ? 2 : 0), eyeY + 5, 2, SSD1306_BLACK);
        }

        if (mood == FaceMood::CURIOUS) {
          oled.drawFastHLine(lx + 3, ey - 3, 9, SSD1306_WHITE);
          oled.drawFastHLine(rx + 3, ey - 3, 9, SSD1306_WHITE);
          oled.drawCircle(mx, my + 1, 2, SSD1306_WHITE);
        } else if (mood == FaceMood::ATTENTIVE) {
          const int16_t tap = (((nowMs / 450UL) % 2UL) == 0UL) ? 0 : 1;
          oled.drawFastHLine(mx - 4, my + tap, 8, SSD1306_WHITE);
        } else {
          // Senyum ramah kecil di mode Idle
          oled.drawPixel(mx - 5, my - 1, SSD1306_WHITE);
          oled.drawPixel(mx - 4, my, SSD1306_WHITE);
          oled.drawFastHLine(mx - 3, my + 1, 7, SSD1306_WHITE);
          oled.drawPixel(mx + 4, my, SSD1306_WHITE);
          oled.drawPixel(mx + 5, my - 1, SSD1306_WHITE);
        }
        break;
      }
    }
  }

  FaceMood moodForFeedbackIcon(OledIcon icon) {
    switch (icon) {
      case OledIcon::SUCCESS: return FaceMood::HAPPY;
      case OledIcon::WARNING: return FaceMood::SWEAT;
      case OledIcon::ERROR:   return FaceMood::ANGRY_SHAKE;
      case OledIcon::WAIT:    return FaceMood::CURIOUS;
      case OledIcon::INFO:    return FaceMood::SINGING;
      case OledIcon::NONE:
      default:                return FaceMood::CALM;
    }
  }

  void drawRfidPulseIcon(int16_t x, int16_t y, uint32_t nowMs, bool isBook, bool hoverAnim) {
    const int16_t dy = hoverAnim ? (((nowMs / 300UL) % 2UL) == 0UL ? 0 : -1) : 0;
    const int16_t iy = y + dy;

    if (isBook) {
      oled.drawRoundRect(x, iy, 15, 18, 2, SSD1306_WHITE);
      oled.drawFastVLine(x + 3, iy + 1, 16, SSD1306_WHITE);
      oled.drawFastHLine(x + 6, iy + 5, 6, SSD1306_WHITE);
      oled.drawFastHLine(x + 6, iy + 9, 6, SSD1306_WHITE);
      oled.drawFastHLine(x + 6, iy + 13, 4, SSD1306_WHITE);
    } else {
      oled.drawRoundRect(x, iy + 2, 18, 13, 2, SSD1306_WHITE);
      oled.fillRect(x + 1, iy + 4, 16, 2, SSD1306_WHITE);
      oled.drawRect(x + 3, iy + 9, 5, 3, SSD1306_WHITE);
    }

    const uint8_t phase = static_cast<uint8_t>((nowMs / 210UL) % 4UL);
    const int16_t wx = x + (isBook ? 18 : 21);
    const int16_t wy = y + 9;
    if (phase >= 1) {
      oled.drawFastVLine(wx, wy - 2, 5, SSD1306_WHITE);
    }
    if (phase >= 2) {
      oled.drawFastVLine(wx + 3, wy - 4, 9, SSD1306_WHITE);
      oled.drawPixel(wx + 2, wy - 5, SSD1306_WHITE);
      oled.drawPixel(wx + 2, wy + 5, SSD1306_WHITE);
    }
    if (phase >= 3) {
      oled.drawFastVLine(wx + 6, wy - 6, 13, SSD1306_WHITE);
      oled.drawPixel(wx + 5, wy - 7, SSD1306_WHITE);
      oled.drawPixel(wx + 5, wy + 7, SSD1306_WHITE);
    }
  }

  // Top Bar hanya dipanggil saat mode Idle normal (y=0..12)
  void drawIdleTopBar(const SystemState& state, uint32_t nowMs) {
    drawTelemetryInline(2, 2, state, nowMs);
    if (state.muteAlarm) {
      drawMuteIcon(88, 2, SSD1306_WHITE, SSD1306_BLACK);
    }
    drawNetworkStatusIcon(state, nowMs);
    oled.drawFastHLine(0, 13, HardwareConfig::OLED_WIDTH, SSD1306_WHITE);
  }

  // Layar Idle: satu-satunya kondisi yang menampilkan Top Bar suhu & sinyal
  void drawIdleScreen(const SystemState& state, uint32_t nowMs) {
    drawIdleTopBar(state, nowMs);

    const FaceMood mood = state.rfidReady ? FaceMood::CALM : FaceMood::SWEAT;
    drawEmojiFace(10, 22, mood, nowMs, 0);

    if (!state.rfidReady) {
      oled.drawRoundRect(82, 24, 22, 15, 2, SSD1306_WHITE);
      oled.drawLine(84, 26, 102, 37, SSD1306_WHITE);
      oled.drawLine(102, 26, 84, 37, SSD1306_WHITE);
      if (((nowMs / 400UL) % 2UL) == 0UL) {
        oled.setCursor(78, 45);
        oled.print(F("!RC522"));
      }
    } else {
      drawRfidPulseIcon(82, 26, nowMs, false, true);
    }
  }

  // Layar Penuh Feedback Transaksi (Top Bar disembunyikan, fokus karakter + hasil)
  void drawFeedbackFullScreen(const SystemState& state, uint32_t nowMs) {
    const FaceMood mood = moodForFeedbackIcon(state.feedbackIcon);

    drawMarqueeText(49, 14, 125, state.feedbackTitle, nowMs, state.feedbackStartedAtMs);
    drawMarqueeText(49, 30, 125, state.feedbackDetail, nowMs, state.feedbackStartedAtMs);
    oled.drawFastHLine(49, 25, 75, SSD1306_WHITE);

    // Mask kiri agar teks marquee tidak pernah menabrak karakter emoji
    oled.fillRect(0, 0, 47, 48, SSD1306_BLACK);
    drawEmojiFace(4, 11, mood, nowMs, state.feedbackStartedAtMs);

    const int32_t remainMs = static_cast<int32_t>(state.feedbackExpiresAtMs - nowMs);
    const int32_t totalMs  = static_cast<int32_t>(state.feedbackExpiresAtMs - state.feedbackStartedAtMs);
    if (remainMs > 0 && totalMs > 0) {
      int16_t barW = static_cast<int16_t>((static_cast<int64_t>(remainMs) * 116LL) / totalMs);
      if (barW < 0) barW = 0;
      if (barW > 116) barW = 116;
      oled.fillRect(6, 54, barW, 3, SSD1306_WHITE);
    }
  }

  // Layar Penuh Sesi Pinjam 15 dtk (Top Bar disembunyikan)
  void drawSessionFullScreen(const SystemState& state, uint32_t nowMs) {
    const uint32_t elapsedMs = nowMs - state.sessionStartedAtMs;
    const uint32_t remainMs  = (elapsedMs < TimingConfig::BORROW_SESSION_MS)
                                 ? (TimingConfig::BORROW_SESSION_MS - elapsedMs)
                                 : 0UL;
    const uint32_t remainSec = (remainMs + 999UL) / 1000UL;

    drawMarqueeText(49, 12, 125, state.activeMemberName, nowMs, state.sessionStartedAtMs);
    oled.drawFastHLine(49, 23, 75, SSD1306_WHITE);

    oled.fillRect(0, 0, 47, 48, SSD1306_BLACK);
    drawEmojiFace(4, 10, FaceMood::ATTENTIVE, nowMs, state.sessionStartedAtMs);

    // Ikon buku kecil + sisa waktu
    oled.drawRoundRect(50, 28, 12, 14, 2, SSD1306_WHITE);
    oled.drawFastVLine(53, 29, 12, SSD1306_WHITE);
    char timerText[20] = {0};
    snprintf(timerText, sizeof(timerText), "%lu dtk", static_cast<unsigned long>(remainSec));
    oled.setCursor(67, 31);
    oled.print(timerText);

    const int16_t fillW = static_cast<int16_t>((static_cast<uint64_t>(remainMs) * 112ULL) / TimingConfig::BORROW_SESSION_MS);
    oled.drawRoundRect(6, 51, 116, 8, 3, SSD1306_WHITE);
    if (fillW > 0) {
      oled.fillRoundRect(8, 53, fillW, 4, 1, SSD1306_WHITE);
    }
  }

  // Layar Penuh Mode Registrasi (Top Bar disembunyikan)
  void drawRegistrationFullScreen(const SystemState& state, uint32_t nowMs) {
    drawEmojiFace(6, 14, FaceMood::CURIOUS, nowMs, 0);

    // Ikon '+' berkedip + judul ringkas di kanan atas
    if (((nowMs / 400UL) % 2UL) == 0UL) {
      oled.drawFastHLine(54, 13, 7, SSD1306_WHITE);
      oled.drawFastVLine(57, 10, 7, SSD1306_WHITE);
    } else {
      oled.drawRect(54, 10, 7, 7, SSD1306_WHITE);
    }
    oled.setCursor(64, 10);
    oled.print(F("REGISTRASI"));

    const bool isBook = (state.registrationTarget == RegistrationTarget::BOOK);
    drawRfidPulseIcon(72, 23, nowMs, isBook, true);

    oled.setCursor(70, 48);
    if (state.registrationTarget == RegistrationTarget::MEMBER) {
      oled.print(F("e-KTP"));
    } else if (state.registrationTarget == RegistrationTarget::BOOK) {
      oled.print(F("BUKU"));
    } else {
      oled.print(F("TAG"));
    }
  }

  // Layar Penuh Alarm Bahaya Lingkungan (Top Bar disembunyikan)
  void drawEnvAlertFullScreen(const SystemState& state, uint32_t nowMs) {
    if (((nowMs / 450UL) % 2UL) == 0UL) {
      oled.drawRoundRect(0, 0, HardwareConfig::OLED_WIDTH, HardwareConfig::OLED_HEIGHT, 4, SSD1306_WHITE);
    }

    drawEmojiFace(6, 15, FaceMood::OVERHEAT, nowMs, 0);

    drawBellIcon(52, 10, SSD1306_WHITE);
    oled.setCursor(64, 11);
    oled.print(F("BAHAYA"));
    if (state.muteAlarm) {
      drawMuteIcon(112, 10, SSD1306_WHITE, SSD1306_BLACK);
    }

    if (state.dhtValid) {
      drawThermometerIcon(52, 25, SSD1306_WHITE);
      drawTempCelsius(61, 25, state.temperature, SSD1306_WHITE);

      oled.drawBitmap(52, 38, ICON_DROPLET_8X8, 8, 8, SSD1306_WHITE);
      char humBuf[10] = {0};
      snprintf(humBuf, sizeof(humBuf), "%.0f%% RH", state.humidity);
      oled.setCursor(63, 38);
      oled.print(humBuf);
    }

    char limitBuf[24] = {0};
    snprintf(limitBuf, sizeof(limitBuf), "Max %.0fC/%.0f%%", state.tempThreshold, state.humidityThreshold);
    oled.setCursor(52, 51);
    oled.print(limitBuf);
  }

  // Layar Penuh Offline (Top Bar disembunyikan)
  void drawOfflineFullScreen(const SystemState& state, uint32_t nowMs) {
    const bool wifiMissing = !state.wifiConnected;
    const bool pulseFast   = ((nowMs / 350UL) % 2UL) == 0UL;

    oled.drawRoundRect(0, 0, HardwareConfig::OLED_WIDTH, HardwareConfig::OLED_HEIGHT, 4, SSD1306_WHITE);
    oled.fillRect(0, 0, HardwareConfig::OLED_WIDTH, 13, SSD1306_WHITE);
    oled.setTextColor(SSD1306_BLACK);

    if (pulseFast) {
      oled.fillTriangle(8, 2, 3, 10, 13, 10, SSD1306_BLACK);
      oled.drawFastVLine(8, 4, 3, SSD1306_WHITE);
      oled.drawPixel(8, 9, SSD1306_WHITE);
    } else {
      oled.drawTriangle(8, 2, 3, 10, 13, 10, SSD1306_BLACK);
    }

    oled.setCursor(18, 3);
    if (state.usingPlaceholderSecrets) {
      oled.print(F("ATUR SECRETS.H"));
    } else if (state.authError) {
      oled.print(F("API KEY SALAH"));
    } else if (wifiMissing) {
      oled.print(F("OFFLINE: NO WI-FI"));
    } else {
      oled.print(F("OFFLINE: WEB MATI"));
    }
    oled.setTextColor(SSD1306_WHITE);

    drawEmojiFace(6, 15, FaceMood::DIZZY, nowMs, 0);

    if (wifiMissing) {
      oled.drawRoundRect(54, 22, 22, 16, 2, SSD1306_WHITE);
      oled.setCursor(56, 26);
      oled.print(F("ESP"));

      if (pulseFast) {
        oled.drawLine(81, 27, 87, 33, SSD1306_WHITE);
        oled.drawLine(87, 27, 81, 33, SSD1306_WHITE);
      }

      const uint8_t sweep = static_cast<uint8_t>((nowMs / 240UL) % 4UL);
      for (uint8_t i = 0; i < 3; i++) {
        const int16_t h = 5 + static_cast<int16_t>(i) * 4;
        if (i < sweep) {
          oled.fillRect(96 + i * 7, 38 - h, 5, h, SSD1306_WHITE);
        } else {
          oled.drawRect(96 + i * 7, 38 - h, 5, h, SSD1306_WHITE);
        }
      }
    } else {
      for (uint8_t i = 0; i < 3; i++) {
        const int16_t h = 3 + static_cast<int16_t>(i) * 3;
        oled.fillRect(51 + i * 4, 34 - h, 3, h, SSD1306_WHITE);
      }
      oled.drawFastHLine(63, 30, 3, SSD1306_WHITE);

      oled.drawRoundRect(66, 22, 21, 15, 2, SSD1306_WHITE);
      oled.setCursor(68, 26);
      oled.print(F("ESP"));

      const int16_t dotOffset = static_cast<int16_t>((nowMs / 220UL) % 2UL);
      oled.fillRect(88 + dotOffset * 2, 29, 2, 2, SSD1306_WHITE);
      if (pulseFast) {
        oled.drawLine(92, 26, 97, 32, SSD1306_WHITE);
        oled.drawLine(97, 26, 92, 32, SSD1306_WHITE);
      }

      oled.drawRoundRect(101, 20, 21, 19, 2, SSD1306_WHITE);
      oled.drawFastHLine(104, 25, 15, SSD1306_WHITE);
      oled.drawFastHLine(104, 30, 15, SSD1306_WHITE);
      oled.drawFastHLine(104, 35, 9, SSD1306_WHITE);
      if (!pulseFast) {
        oled.fillRect(117, 32, 2, 4, SSD1306_WHITE);
      }
    }

    if (state.usingPlaceholderSecrets || state.authError) {
      oled.setCursor(52, 51);
      oled.print(F("Cek secrets.h"));
      return;
    }

    const int32_t signedRemain = msUntil(state.nextRetryAtMs, nowMs);
    const uint32_t remainMs    = (signedRemain > 0) ? static_cast<uint32_t>(signedRemain) : 0UL;
    const uint32_t periodMs    = (state.retryPeriodMs > 0)
                                   ? state.retryPeriodMs
                                   : (wifiMissing ? TimingConfig::WIFI_RECONNECT_MS : TimingConfig::SYNC_BACKOFF_MS);
    const uint32_t remainSec   = (remainMs + 999UL) / 1000UL;

    char retryBuf[16] = {0};
    if (remainMs == 0) {
      copySafe(retryBuf, sizeof(retryBuf), "...");
    } else {
      snprintf(retryBuf, sizeof(retryBuf), "%lus", static_cast<unsigned long>(remainSec));
    }
    oled.setCursor(6, 51);
    oled.print(retryBuf);

    oled.drawRoundRect(28, 51, 94, 7, 2, SSD1306_WHITE);
    uint32_t elapsedRetry = (periodMs > remainMs) ? (periodMs - remainMs) : periodMs;
    if (elapsedRetry > periodMs) elapsedRetry = periodMs;
    const int16_t fillW = static_cast<int16_t>((elapsedRetry * 90UL) / periodMs);
    if (fillW > 0) {
      oled.fillRect(30, 53, fillW, 3, SSD1306_WHITE);
    }
  }
}  // namespace

namespace DisplayOled {

bool init() {
  Wire.beginTransmission(HardwareConfig::I2C_ADDR_OLED);
  if (Wire.endTransmission() != 0) {
    oledInitialized = false;
    Serial.println(F("[OLED] Perangkat 0x3C tidak merespons di bus I2C (belum terpasang/cek kabel)."));
    return false;
  }

  // periphBegin = false agar pin I2C kustom (GPIO 27/14) dari Sensors::initI2CBus() tidak tertimpa.
  if (!oled.begin(SSD1306_SWITCHCAPVCC, HardwareConfig::I2C_ADDR_OLED, true, false)) {
    oledInitialized = false;
    Serial.println(F("[OLED] Gagal inisialisasi SSD1306 di alamat 0x3C!"));
    return false;
  }

  oledInitialized = true;
  hasSentCache    = false;
  oled.setTextWrap(false);
  oled.setTextSize(1);
  oled.setTextColor(SSD1306_WHITE);
  oled.clearDisplay();
  flushDisplayIfChanged(true);

  Serial.println(F("[OLED] Layar 0.96\" 128x64 siap pada alamat 0x3C."));
  return true;
}

void playBootSplash() {
  if (!oledInitialized) return;

  for (uint8_t frame = 0; frame < 6; frame++) {
    oled.clearDisplay();

    const int16_t spread = 4 + static_cast<int16_t>(frame) * 3;
    const int16_t cx = 64;
    oled.drawRoundRect(cx - spread, 12, spread, 18, 2, SSD1306_WHITE);
    oled.drawRoundRect(cx, 12, spread, 18, 2, SSD1306_WHITE);
    if (frame >= 2) {
      oled.drawFastHLine(cx - spread + 3, 18, spread - 6, SSD1306_WHITE);
      oled.drawFastHLine(cx + 3, 18, spread - 6, SSD1306_WHITE);
    }
    if (frame >= 3) {
      oled.drawFastHLine(cx - spread + 3, 22, spread - 6, SSD1306_WHITE);
      oled.drawFastHLine(cx + 3, 22, spread - 6, SSD1306_WHITE);
    }

    if (frame >= 1) oled.drawFastHLine(cx - 4, 8, 9, SSD1306_WHITE);
    if (frame >= 3) oled.drawFastHLine(cx - 8, 5, 17, SSD1306_WHITE);
    if (frame >= 5) oled.drawFastHLine(cx - 12, 2, 25, SSD1306_WHITE);

    oled.setTextSize(1);
    oled.setTextColor(SSD1306_WHITE);
    oled.setCursor(13, 36);
    oled.print(F("SMART LIBRARY IoT"));
    oled.setCursor(52, 48);
    oled.print(F("UMKT"));

    flushDisplayIfChanged(true);
    delay(70);
  }
}

void showBootProgress(uint32_t progressPct, bool wifiStage) {
  if (!oledInitialized) return;
  if (progressPct > 100UL) progressPct = 100UL;

  const uint32_t nowMs = millis();
  oled.clearDisplay();

  const FaceMood mood = (progressPct < 20UL) ? FaceMood::SLEEPY : FaceMood::CURIOUS;
  drawEmojiFace(18, 8, mood, nowMs, 0);

  if (wifiStage) {
    const uint8_t bars = static_cast<uint8_t>((nowMs / 160UL) % 4UL);
    for (uint8_t i = 0; i < 3; i++) {
      const int16_t h = 5 + static_cast<int16_t>(i) * 4;
      if (i < bars) {
        oled.fillRect(88 + i * 7, 32 - h, 5, h, SSD1306_WHITE);
      } else {
        oled.drawRect(88 + i * 7, 32 - h, 5, h, SSD1306_WHITE);
      }
    }
  } else {
    drawRfidPulseIcon(82, 14, nowMs, false, true);
  }

  oled.drawRoundRect(12, 48, 104, 8, 3, SSD1306_WHITE);
  const int16_t fillW = static_cast<int16_t>(progressPct);
  if (fillW > 0) {
    oled.fillRoundRect(14, 50, fillW, 4, 1, SSD1306_WHITE);
  }

  flushDisplayIfChanged(true);
}

void playBootReadyCue(bool operational) {
  if (!oledInitialized) return;

  for (uint8_t frame = 0; frame < 4; frame++) {
    oled.clearDisplay();
    const FaceMood mood = operational ? FaceMood::HAPPY : FaceMood::DIZZY;
    drawEmojiFace(18, 10, mood, millis(), 0);

    const int16_t cx = 92;
    const int16_t cy = 26;
    oled.drawCircle(cx, cy, 11, SSD1306_WHITE);
    if (operational) {
      oled.drawLine(cx - 5, cy, cx - 1, cy + 4, SSD1306_WHITE);
      oled.drawLine(cx - 5, cy + 1, cx - 1, cy + 5, SSD1306_WHITE);
      oled.drawLine(cx - 1, cy + 4, cx + 6, cy - 4, SSD1306_WHITE);
      oled.drawLine(cx - 1, cy + 5, cx + 6, cy - 3, SSD1306_WHITE);
    } else {
      oled.drawLine(cx - 4, cy - 4, cx + 4, cy + 4, SSD1306_WHITE);
      oled.drawLine(cx - 4, cy + 4, cx + 4, cy - 4, SSD1306_WHITE);
    }

    oled.drawRoundRect(12, 48, 104, 8, 3, SSD1306_WHITE);
    oled.fillRoundRect(14, 50, 100, 4, 1, SSD1306_WHITE);
    flushDisplayIfChanged(true);
    delay(110);
  }
}

void setFeedback(SystemState& state,
                 const char* title,
                 const char* detail,
                 uint32_t nowMs,
                 uint32_t holdMs,
                 OledIcon icon) {
  copySafe(state.feedbackTitle, sizeof(state.feedbackTitle), title);
  copySafe(state.feedbackDetail, sizeof(state.feedbackDetail), detail);
  state.hasFeedbackMessage  = true;
  state.feedbackIcon        = icon;
  state.feedbackStartedAtMs = nowMs;
  state.feedbackExpiresAtMs = nowMs + holdMs;
}

void update(uint32_t nowMs, SystemState& state, bool forceRedraw) {
  if (state.hasFeedbackMessage && msUntil(state.feedbackExpiresAtMs, nowMs) <= 0) {
    state.hasFeedbackMessage = false;
    forceRedraw = true;
  }

  if (!oledInitialized) return;

  if (!forceRedraw) {
    if (nowMs - lastRenderMs < TimingConfig::OLED_REFRESH_MS) {
      return;
    }
    // Tunda transfer I2C (~24 ms) saat buzzer sedang dalam pulsa bunyi pendek agar durasi bunyi presisi
    if (Actuators::isBuzzerPulseActive(nowMs, state)) {
      return;
    }
  }
  lastRenderMs = nowMs;

  oled.clearDisplay();
  oled.setTextSize(1);

  if (!state.isOperational()) {
    drawOfflineFullScreen(state, nowMs);
  } else if (state.hasFeedbackMessage) {
    drawFeedbackFullScreen(state, nowMs);
  } else if (state.hasActiveSession) {
    drawSessionFullScreen(state, nowMs);
  } else if (state.mode == DeviceMode::REGISTRASI) {
    drawRegistrationFullScreen(state, nowMs);
  } else if (state.envAlertActive) {
    drawEnvAlertFullScreen(state, nowMs);
  } else {
    drawIdleScreen(state, nowMs);
  }

  flushDisplayIfChanged(forceRedraw);
}

}  // namespace DisplayOled
