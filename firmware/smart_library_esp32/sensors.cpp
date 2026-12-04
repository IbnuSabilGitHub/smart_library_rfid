#include "sensors.h"

#include <Wire.h>
#include <Adafruit_PN532.h>
#include <DHT.h>
#include <string.h>

namespace {
  // Pointer digunakan agar konstruktor tidak memanggil pinMode(-1) sebelum setup()
  Adafruit_PN532* nfcReader = nullptr;
  DHT             dhtSensor(Pins::DHT_DATA, DHT11);

  bool     rfidInitialized     = false;
  uint32_t lastRfidPollMs      = 0;
  uint32_t lastRfidRetryInitMs = 0;

  // State proteksi kartu menempel & debounce tap ganda (3 detik)
  char     lastSightingUid[24] = {0};
  uint32_t lastSightingMs      = 0;
  char     lastAcceptedUid[24] = {0};
  uint32_t lastAcceptedMs      = 0;

  bool probeI2CAddress(uint8_t address) {
    Wire.beginTransmission(address);
    return (Wire.endTransmission() == 0);
  }

  void formatUidHex(const uint8_t* rawBytes, uint8_t len, char* outHex, size_t outSize) {
    size_t pos = 0;
    for (uint8_t i = 0; i < len && (pos + 2) < outSize; i++) {
      snprintf(outHex + pos, outSize - pos, "%02X", rawBytes[i]);
      pos += 2;
    }
    outHex[pos] = '\0';
  }
}  // namespace

namespace Sensors {

void initI2CBus() {
  Wire.begin(Pins::I2C_SDA, Pins::I2C_SCL);
  Wire.setClock(HardwareConfig::I2C_CLOCK_HZ);
  delay(50);

  Serial.println(F("--------------------------------------------------"));
  Serial.println(F("[I2C] Memindai perangkat pada GPIO 21 (SDA) / 22 (SCL) @ 100 kHz..."));

  uint8_t foundCount = 0;
  for (uint8_t addr = 0x08; addr < 0x78; addr++) {
    if (probeI2CAddress(addr)) {
      foundCount++;
      Serial.printf("[I2C] Terdeteksi alamat 0x%02X", addr);
      if (addr == HardwareConfig::I2C_ADDR_PN532) {
        Serial.print(F(" -> PN532 NFC/RFID"));
      } else if (addr == HardwareConfig::I2C_ADDR_OLED) {
        Serial.print(F(" -> OLED 0.96\" SSD1306"));
      }
      Serial.println();
    }
  }

  if (foundCount == 0) {
    Serial.println(F("[I2C] PERINGATAN: Tidak ada perangkat I2C terdeteksi! Cek kabel SDA/SCL & 3V3."));
  }
  Serial.println(F("--------------------------------------------------"));
}

bool initRfid() {
  if (nfcReader == nullptr) {
    // Mode I2C 2-kabel (tanpa pin IRQ & RESET tambahan sesuai skema rangkaian)
    nfcReader = new Adafruit_PN532(static_cast<uint8_t>(-1), static_cast<uint8_t>(-1), &Wire);
  }

  if (!nfcReader->begin()) {
    rfidInitialized = false;
    Serial.println(F("[RFID] Gagal inisialisasi bus I2C PN532."));
    return false;
  }

  const uint32_t versionData = nfcReader->getFirmwareVersion();
  if (versionData == 0) {
    rfidInitialized = false;
    Serial.println(F("[RFID] PN532 tidak merespons! Pastikan DIP switch pada mode I2C (0x24)."));
    return false;
  }

  // Cetak identitas chip & versi firmware PN532 untuk bukti diagnostik
  Serial.printf("[RFID] Chip PN5%02X terdeteksi (Firmware v%u.%u)\n",
                static_cast<unsigned>((versionData >> 24) & 0xFF),
                static_cast<unsigned>((versionData >> 16) & 0xFF),
                static_cast<unsigned>((versionData >> 8) & 0xFF));

  nfcReader->SAMConfig();
  // Batasi jumlah retry aktivasi RF agar pembacaan selesai ~30-40 ms tanpa memblokir loop()
  nfcReader->setPassiveActivationRetries(HardwareConfig::PN532_MAX_RETRIES);

  rfidInitialized = true;
  return true;
}

void initDht() {
  dhtSensor.begin();
  Serial.printf("[DHT11] Sensor diinisialisasi pada GPIO %u.\n", Pins::DHT_DATA);
}

bool pollRfidUid(uint32_t nowMs, char* outUidHex, size_t outSize) {
  if (outUidHex == nullptr || outSize < 16) {
    return false;
  }

  // Bila PN532 sempat gagal saat boot, coba inisialisasi ulang tiap 5 detik
  if (!rfidInitialized) {
    if (nowMs - lastRfidRetryInitMs >= 5000UL) {
      lastRfidRetryInitMs = nowMs;
      initRfid();
    }
    return false;
  }

  if (nowMs - lastRfidPollMs < TimingConfig::RFID_POLL_INTERVAL_MS) {
    return false;
  }
  lastRfidPollMs = nowMs;

  uint8_t rawUid[10] = {0};
  uint8_t uidLength  = 0;

  const bool detected = nfcReader->readPassiveTargetID(
      PN532_MIFARE_ISO14443A,
      rawUid,
      &uidLength,
      TimingConfig::RFID_READ_TIMEOUT_MS);

  // Pastikan kecepatan I2C tetap terjaga di 100 kHz
  Wire.setClock(HardwareConfig::I2C_CLOCK_HZ);

  if (!detected || uidLength < 4 || uidLength > 10) {
    return false;
  }

  char candidateUid[24] = {0};
  formatUidHex(rawUid, uidLength, candidateUid, sizeof(candidateUid));

  // 1. Cegah pembacaan berulang selama kartu/buku yang sama masih menempel di atas reader
  const bool stillHoldingSameCard =
      (lastSightingUid[0] != '\0') &&
      (strcmp(candidateUid, lastSightingUid) == 0) &&
      (nowMs - lastSightingMs < TimingConfig::RFID_SAME_HOLD_MS);

  strncpy(lastSightingUid, candidateUid, sizeof(lastSightingUid) - 1);
  lastSightingUid[sizeof(lastSightingUid) - 1] = '\0';
  lastSightingMs = nowMs;

  if (stillHoldingSameCard) {
    return false;
  }

  // 2. Proteksi Debounce 3 Detik: tolak tap ulang UID yang sama dalam rentang < 3000 ms
  if ((lastAcceptedUid[0] != '\0') &&
      (strcmp(candidateUid, lastAcceptedUid) == 0) &&
      (nowMs - lastAcceptedMs < TimingConfig::RFID_DEBOUNCE_MS)) {
    Serial.printf("[RFID] Debounce aktif (< 3 dtk), abaikan UID ganda: %s\n", candidateUid);
    return false;
  }

  strncpy(lastAcceptedUid, candidateUid, sizeof(lastAcceptedUid) - 1);
  lastAcceptedUid[sizeof(lastAcceptedUid) - 1] = '\0';
  lastAcceptedMs = nowMs;

  strncpy(outUidHex, candidateUid, outSize - 1);
  outUidHex[outSize - 1] = '\0';
  return true;
}

bool readEnvironment(float& outTemperature, float& outHumidity) {
  const float humidity    = dhtSensor.readHumidity();
  const float temperature = dhtSensor.readTemperature();

  if (isnan(humidity) || isnan(temperature)) {
    return false;
  }

  // Validasi rentang fisik wajar sesuai kontrak backend (-20..80 C dan 0..100% RH)
  if (temperature < -20.0f || temperature > 80.0f || humidity < 0.0f || humidity > 100.0f) {
    return false;
  }

  outTemperature = roundf(temperature * 10.0f) / 10.0f;
  outHumidity    = roundf(humidity * 10.0f) / 10.0f;
  return true;
}

void evaluateLocalEnvironmentAlert(SystemState& state) {
  if (!state.dhtValid || isnan(state.temperature) || isnan(state.humidity)) {
    return;
  }

  const bool exceedsThreshold =
      (state.humidity >= state.humidityThreshold) ||
      (state.temperature >= state.tempThreshold);

  const bool belowHysteresis =
      (state.humidity < (state.humidityThreshold - ThresholdDefaults::HUMIDITY_HYSTERESIS)) &&
      (state.temperature < (state.tempThreshold - ThresholdDefaults::TEMP_HYSTERESIS));

  if (exceedsThreshold) {
    if (!state.envAlertActive) {
      Serial.printf("[ALARM] Bahaya terdeteksi! Suhu %.1f C / RH %.1f%% melewati batas.\n",
                    state.temperature, state.humidity);
    }
    state.envAlertActive = true;
  } else if (state.envAlertActive && belowHysteresis) {
    Serial.printf("[ALARM] Kondisi ruang kembali normal (Suhu %.1f C / RH %.1f%%).\n",
                  state.temperature, state.humidity);
    state.envAlertActive = false;
    // Bila sedang offline, reset flag mute lokal saat kondisi pulih
    if (!state.serverReachable) {
      state.muteAlarm = false;
    }
  }
}

}  // namespace Sensors
