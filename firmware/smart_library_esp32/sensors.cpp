#include "sensors.h"

#include <Wire.h>
#include <SPI.h>
#include <MFRC522.h>
#include <DHT.h>
#include <string.h>

namespace {
  // Pointer digunakan agar objek MFRC522 dibuat setelah SPI.begin() di setup()
  MFRC522* rfidReader = nullptr;
  DHT      dhtSensor(Pins::DHT_DATA, DHT11);

  bool     rfidInitialized     = false;
  uint32_t lastRfidPollMs      = 0;
  uint32_t lastRfidRetryInitMs = 0;
  uint32_t lastRfidHealthMs    = 0;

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
    static constexpr char HEX_DIGITS[] = "0123456789ABCDEF";
    size_t pos = 0;
    for (uint8_t i = 0; i < len && (pos + 2) < outSize; i++) {
      outHex[pos++] = HEX_DIGITS[(rawBytes[i] >> 4) & 0x0FU];
      outHex[pos++] = HEX_DIGITS[rawBytes[i] & 0x0FU];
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
  Serial.printf("[I2C] Memindai perangkat pada GPIO %u (SDA) / %u (SCL) @ 100 kHz...\n",
                Pins::I2C_SDA, Pins::I2C_SCL);

  uint8_t foundCount = 0;
  for (uint8_t addr = 0x08; addr < 0x78; addr++) {
    if (probeI2CAddress(addr)) {
      foundCount++;
      Serial.printf("[I2C] Terdeteksi alamat 0x%02X", addr);
      if (addr == HardwareConfig::I2C_ADDR_OLED) {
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
  SPI.begin(Pins::SPI_SCK, Pins::SPI_MISO, Pins::SPI_MOSI, Pins::RFID_SS);

  if (rfidReader == nullptr) {
    rfidReader = new MFRC522(Pins::RFID_SS, Pins::RFID_RST);
  }

  rfidReader->PCD_Init();
  delay(10);

  const byte version = rfidReader->PCD_ReadRegister(MFRC522::VersionReg);
  if (version == 0x00 || version == 0xFF) {
    rfidInitialized = false;
    Serial.printf("[RFID] RC522 tidak terdeteksi (VersionReg=0x%02X)! Cek kabel SPI (SDA=23, SCK=19, MOSI=18, MISO=5, RST=4) & daya 3.3V.\n",
                  version);
    return false;
  }

  // Maksimalkan gain penerima RC522 agar pembacaan UID e-KTP lebih stabil
  rfidReader->PCD_SetAntennaGain(MFRC522::RxGain_max);
  Serial.printf("[RFID] Modul MFRC522 terdeteksi (VersionReg=0x%02X, Gain=MAX 48dB)\n", version);

  rfidInitialized  = true;
  lastRfidHealthMs = millis();
  return true;
}

bool isRfidReady() {
  return rfidInitialized;
}

void initDht() {
  dhtSensor.begin();
  Serial.printf("[DHT11] Sensor diinisialisasi pada GPIO %u.\n", Pins::DHT_DATA);
}

// Mengklasifikasikan jenis tag RFID secara ketat berdasarkan SAK & panjang UID:
// - e-KTP Indonesia: ISO 14443-4 (bit 0x20 aktif) dan UID 7 byte -> "EKTP"
// - Stiker buku perpustakaan: NTAG/Ultralight (SAK 0x00) dan UID 7 byte -> "STICKER"
// - Kartu akses / MIFARE Classic 4-byte / tag lain di luar standar -> "UNKNOWN"
static const char* classifyTagType(uint8_t sak, uint8_t uidLength) {
  if ((sak & 0x20U) != 0 && uidLength == 7U) {
    return "EKTP";
  }
  if (sak == 0x00U && uidLength == 7U) {
    return "STICKER";
  }
  return "UNKNOWN";
}

bool pollRfidTag(uint32_t nowMs, RfidTagInfo& outTag) {
  memset(&outTag, 0, sizeof(outTag));

  // Bila RC522 sempat gagal saat boot/runtime, coba inisialisasi ulang tiap 5 detik
  if (!rfidInitialized) {
    if (nowMs - lastRfidRetryInitMs >= 5000UL) {
      lastRfidRetryInitMs = nowMs;
      if (initRfid()) {
        lastRfidHealthMs = nowMs;
      }
    }
    return false;
  }

  // Cek kesehatan koneksi SPI RC522 secara berkala agar kabel longgar terdeteksi
  if (nowMs - lastRfidHealthMs >= TimingConfig::RFID_HEALTH_CHECK_MS) {
    lastRfidHealthMs = nowMs;
    const byte version = rfidReader->PCD_ReadRegister(MFRC522::VersionReg);
    if (version == 0x00 || version == 0xFF) {
      Serial.printf("[RFID] Koneksi RC522 terputus (VersionReg=0x%02X)! Menjadwalkan re-init.\n", version);
      rfidInitialized     = false;
      lastRfidRetryInitMs = nowMs;
      return false;
    }
  }

  if (nowMs - lastRfidPollMs < TimingConfig::RFID_POLL_INTERVAL_MS) {
    return false;
  }
  lastRfidPollMs = nowMs;

  if (!rfidReader->PICC_IsNewCardPresent()) {
    return false;
  }

  if (!rfidReader->PICC_ReadCardSerial()) {
    return false;
  }

  const uint8_t uidLength = rfidReader->uid.size;
  const uint8_t sakByte   = rfidReader->uid.sak;
  if (uidLength < 4 || uidLength > 10) {
    rfidReader->PICC_HaltA();
    rfidReader->PCD_StopCrypto1();
    return false;
  }

  char candidateUid[24] = {0};
  formatUidHex(rfidReader->uid.uidByte, uidLength, candidateUid, sizeof(candidateUid));

  // Hentikan sesi kartu aktif agar komunikasi RF siap untuk pembacaan berikutnya
  rfidReader->PICC_HaltA();
  rfidReader->PCD_StopCrypto1();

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

  strncpy(outTag.uidHex, candidateUid, sizeof(outTag.uidHex) - 1);
  outTag.uidHex[sizeof(outTag.uidHex) - 1] = '\0';
  outTag.uidLength = uidLength;
  outTag.sak       = sakByte;
  strncpy(outTag.tagType, classifyTagType(sakByte, uidLength), sizeof(outTag.tagType) - 1);
  outTag.tagType[sizeof(outTag.tagType) - 1] = '\0';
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
