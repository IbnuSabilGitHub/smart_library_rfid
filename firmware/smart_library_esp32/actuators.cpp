#include "actuators.h"

namespace {
  // Satu langkah durasi (ms): indeks genap = ON, indeks ganjil = OFF
  struct ToneSequence {
    const uint16_t* stepsMs;
    uint8_t         count;
  };

  constexpr uint16_t SEQ_SHORT_1[]     = {110};
  constexpr uint16_t SEQ_SHORT_2[]     = {95, 85, 95};
  constexpr uint16_t SEQ_LONG_1[]      = {650};
  constexpr uint16_t SEQ_FAST_3[]      = {75, 65, 75, 65, 75};
  constexpr uint16_t SEQ_TEST_REMOTE[] = {130, 90, 130, 90, 260};

  // State internal sequencer Buzzer
  const uint16_t* activeSeqSteps   = nullptr;
  uint8_t         activeSeqCount   = 0;
  uint8_t         activeSeqIndex   = 0;
  uint32_t        seqStepStartMs   = 0;
  bool            buzzerIsOn       = false;

  // State alarm berkala lingkungan (bunyi 200 ms setiap 1500 ms saat bahaya & tidak mute)
  constexpr uint32_t ENV_BEEP_PERIOD_MS = 1500UL;
  constexpr uint32_t ENV_BEEP_ON_MS     = 200UL;

  // Pengingat berkala saat perangkat offline: ketukan ganda sangat singkat (40 ms) tiap 4,5 dtk agar lembut & tidak berisik
  constexpr uint32_t OFFLINE_BEEP_PERIOD_MS = 4500UL;
  constexpr uint32_t OFFLINE_TICK_MS        = 40UL;
  constexpr uint32_t OFFLINE_TICK2_START_MS = 140UL;

  // State internal LED transaksi sementara
  LedPattern transientLedPattern   = LedPattern::OFF;
  uint32_t   transientLedUntilMs   = 0;

  void writeBuzzerPin(bool turnOn, bool force = false) {
    if (!force && turnOn == buzzerIsOn) {
      return;
    }
    buzzerIsOn = turnOn;

    if (HardwareConfig::BUZZER_IS_PASSIVE) {
      if (turnOn) {
        tone(Pins::BUZZER, HardwareConfig::BUZZER_TONE_HZ);
      } else {
        noTone(Pins::BUZZER);
        digitalWrite(Pins::BUZZER, LOW);
      }
      return;
    }

    const uint8_t level = (turnOn == HardwareConfig::BUZZER_ACTIVE_HIGH) ? HIGH : LOW;
    digitalWrite(Pins::BUZZER, level);
  }

  void writeLeds(bool greenOn, bool redOn) {
    digitalWrite(Pins::LED_GREEN, greenOn ? HIGH : LOW);
    digitalWrite(Pins::LED_RED,   redOn   ? HIGH : LOW);
  }

  ToneSequence getSequenceFor(BuzzerPattern pattern) {
    switch (pattern) {
      case BuzzerPattern::SHORT_1:     return {SEQ_SHORT_1, 1};
      case BuzzerPattern::SHORT_2:     return {SEQ_SHORT_2, 3};
      case BuzzerPattern::LONG_1:      return {SEQ_LONG_1, 1};
      case BuzzerPattern::FAST_3:      return {SEQ_FAST_3, 5};
      case BuzzerPattern::TEST_REMOTE: return {SEQ_TEST_REMOTE, 5};
      case BuzzerPattern::NONE:
      default:                         return {nullptr, 0};
    }
  }

  void updateBuzzer(uint32_t nowMs, const SystemState& state) {
    // Prioritas 1: Pola suara satu kali (transaksi RFID atau /test remote)
    if (activeSeqSteps != nullptr && activeSeqIndex < activeSeqCount) {
      const uint16_t stepDuration = activeSeqSteps[activeSeqIndex];
      if (nowMs - seqStepStartMs >= stepDuration) {
        activeSeqIndex++;
        seqStepStartMs = nowMs;
        if (activeSeqIndex >= activeSeqCount) {
          activeSeqSteps = nullptr;
          activeSeqCount = 0;
          writeBuzzerPin(false);
          return;
        }
      }
      const bool shouldBeep = (activeSeqIndex % 2 == 0);
      writeBuzzerPin(shouldBeep);
      return;
    }

    // Prioritas 2: Pengingat lembut berulang saat perangkat OFFLINE (Wi-Fi atau Website putus)
    if (!state.isOperational()) {
      const uint32_t phase = nowMs % OFFLINE_BEEP_PERIOD_MS;
      const bool softTick =
          (phase < OFFLINE_TICK_MS) ||
          (phase >= OFFLINE_TICK2_START_MS && phase < (OFFLINE_TICK2_START_MS + OFFLINE_TICK_MS));
      writeBuzzerPin(softTick);
      return;
    }

    // Prioritas 3: Alarm lingkungan otomatis (hanya aktif bila sistem online/tersinkron & tidak di-mute)
    if (state.envAlertActive && !state.muteAlarm) {
      const uint32_t phase = nowMs % ENV_BEEP_PERIOD_MS;
      writeBuzzerPin(phase < ENV_BEEP_ON_MS);
      return;
    }

    writeBuzzerPin(false);
  }

  void applyLedPattern(LedPattern pattern, uint32_t nowMs) {
    const bool blinkFast = ((nowMs / 220UL) % 2UL) == 0UL;
    const bool blinkSlow = ((nowMs / 350UL) % 2UL) == 0UL;

    switch (pattern) {
      case LedPattern::GREEN_SOLID:
        writeLeds(true, false);
        break;
      case LedPattern::GREEN_BLINK:
        writeLeds(blinkSlow, false);
        break;
      case LedPattern::RED_SOLID:
        writeLeds(false, true);
        break;
      case LedPattern::RED_BLINK:
        writeLeds(false, blinkFast);
        break;
      case LedPattern::OFF:
      default:
        writeLeds(false, false);
        break;
    }
  }

  void updateLeds(uint32_t nowMs, const SystemState& state) {
    // Prioritas 1: Umpan balik transaksi sementara (mis. hijau/merah 3 detik)
    if (transientLedPattern != LedPattern::OFF) {
      if (msUntil(transientLedUntilMs, nowMs) > 0) {
        applyLedPattern(transientLedPattern, nowMs);
        return;
      }
      transientLedPattern = LedPattern::OFF;
    }

    // Prioritas 2: Perangkat Offline (Wi-Fi atau Website putus) -> LED Merah menyala terus
    if (!state.isOperational()) {
      applyLedPattern(LedPattern::RED_SOLID, nowMs);
      return;
    }

    // Prioritas 3: Sesi peminjaman aktif (menunggu tap buku <= 15 detik)
    if (state.hasActiveSession) {
      applyLedPattern(LedPattern::GREEN_BLINK, nowMs);
      return;
    }

    // Prioritas 4: Peringatan bahaya suhu/kelembapan (tetap kedip merah meski suara di-mute)
    if (state.envAlertActive) {
      applyLedPattern(LedPattern::RED_BLINK, nowMs);
      return;
    }

    // Prioritas 5: Mode Registrasi aktif ditandai kedipan hijau pelan
    if (state.mode == DeviceMode::REGISTRASI) {
      const bool gentlePulse = ((nowMs / 600UL) % 2UL) == 0UL;
      writeLeds(gentlePulse, false);
      return;
    }

    writeLeds(false, false);
  }
}  // namespace

namespace Actuators {

void init() {
  // Set level mati terlebih dahulu sebelum mengaktifkan OUTPUT agar tidak glitch saat boot
  writeBuzzerPin(false, true);
  pinMode(Pins::BUZZER, OUTPUT);
  writeBuzzerPin(false, true);

  pinMode(Pins::LED_GREEN, OUTPUT);
  pinMode(Pins::LED_RED, OUTPUT);
  writeLeds(false, false);
}

void playBootCue(uint32_t nowMs) {
  transientLedPattern = LedPattern::GREEN_SOLID;
  transientLedUntilMs = nowMs + 600UL;
  writeLeds(true, false);
}

void playBuzzer(BuzzerPattern pattern, uint32_t nowMs) {
  const ToneSequence seq = getSequenceFor(pattern);
  activeSeqSteps = seq.stepsMs;
  activeSeqCount = seq.count;
  activeSeqIndex = 0;
  seqStepStartMs = nowMs;

  if (activeSeqSteps != nullptr && activeSeqCount > 0) {
    writeBuzzerPin(true);
  } else {
    writeBuzzerPin(false);
  }
}

void showTransactionLed(LedPattern pattern, uint32_t nowMs) {
  // Untuk WAIT_BOOK, kedipan hijau dikelola otomatis selama state.hasActiveSession == true
  if (pattern == LedPattern::OFF) {
    transientLedPattern = LedPattern::OFF;
    return;
  }

  const uint32_t holdDuration = (pattern == LedPattern::GREEN_BLINK)
                                  ? 1200UL
                                  : TimingConfig::LED_SOLID_HOLD_MS;
  transientLedPattern = pattern;
  transientLedUntilMs = nowMs + holdDuration;
}

bool isBuzzerPulseActive(uint32_t nowMs, const SystemState& state) {
  if (activeSeqSteps != nullptr && activeSeqIndex < activeSeqCount) {
    return true;
  }
  if (!state.isOperational()) {
    const uint32_t phase = nowMs % OFFLINE_BEEP_PERIOD_MS;
    return phase < (OFFLINE_TICK2_START_MS + OFFLINE_TICK_MS);
  }
  return false;
}

void update(uint32_t nowMs, const SystemState& state) {
  updateBuzzer(nowMs, state);
  updateLeds(nowMs, state);
}

}  // namespace Actuators
