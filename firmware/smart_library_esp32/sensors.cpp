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
  uint32_t lastReadFailLogMs   = 0;

  constexpr MFRC522::PCD_RxGain RFID_GAIN_STEPS[] = {
    MFRC522::RxGain_38dB,  // Seimbang untuk stiker & e-KTP jarak normal
    MFRC522::RxGain_48dB,  // Sensitivitas maksimum untuk e-KTP lemah
    MFRC522::RxGain_33dB   // Anti-saturasi untuk stiker tipis jarak sangat rapat
  };
  constexpr uint8_t RFID_GAIN_COUNT = sizeof(RFID_GAIN_STEPS) / sizeof(RFID_GAIN_STEPS[0]);
  uint8_t currentGainIdx = 0;

  bool wakeupTag(MFRC522& reader) {
    byte bufferATQA[2];
    byte bufferSize = sizeof(bufferATQA);
    reader.PCD_WriteRegister(MFRC522::TxModeReg, 0x00);
    reader.PCD_WriteRegister(MFRC522::RxModeReg, 0x00);
    reader.PCD_WriteRegister(MFRC522::ModWidthReg, 0x26);
    const MFRC522::StatusCode status = reader.PICC_WakeupA(bufferATQA, &bufferSize);
    return (status == MFRC522::STATUS_OK || status == MFRC522::STATUS_COLLISION);
  }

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
  Serial.printf("[I2C] Memindai perangkat pada GPIO %u (SDA) / %u (SCL) @ %lu kHz...\n",
                Pins::I2C_SDA,
                Pins::I2C_SCL,
                static_cast<unsigned long>(HardwareConfig::I2C_CLOCK_HZ / 1000UL));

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

void holdRfidPowerDown() {
  pinMode(Pins::RFID_RST, OUTPUT);
  digitalWrite(Pins::RFID_RST, LOW);
  rfidInitialized = false;
}

bool initRfid() {
  SPI.begin(Pins::SPI_SCK, Pins::SPI_MISO, Pins::SPI_MOSI, Pins::RFID_SS);

  // Pegang pin RST secara aktif agar tidak mengambang dan reset hardware bersih
  pinMode(Pins::RFID_RST, OUTPUT);
  digitalWrite(Pins::RFID_RST, LOW);
  delay(10);
  digitalWrite(Pins::RFID_RST, HIGH);
  delay(50);

  if (rfidReader == nullptr) {
    rfidReader = new MFRC522(Pins::RFID_SS, Pins::RFID_RST);
  }

  rfidReader->PCD_Init();
  rfidReader->PCD_AntennaOn();
  currentGainIdx = 0;
  rfidReader->PCD_SetAntennaGain(RFID_GAIN_STEPS[currentGainIdx]);
  delay(10);

  const byte version = rfidReader->PCD_ReadRegister(MFRC522::VersionReg);
  const byte txCtrl  = rfidReader->PCD_ReadRegister(MFRC522::TxControlReg);
  const byte txAsk   = rfidReader->PCD_ReadRegister(MFRC522::TxASKReg);
  const byte rfCfg   = rfidReader->PCD_ReadRegister(MFRC522::RFCfgReg);

  if (version == 0x00 || version == 0xFF || (txCtrl & 0x03) != 0x03) {
    rfidInitialized = false;
    Serial.printf(
        "[RFID] RC522 tidak siap (Ver=0x%02X, TxCtrl=0x%02X, TxASK=0x%02X, RFCfg=0x%02X)! Cek kabel SPI (SDA=23, SCK=19, MOSI=18, MISO=5, RST=4) & daya 3.3V.\n",
        version, txCtrl, txAsk, rfCfg);
    return false;
  }

  Serial.printf("[RFID] Modul MFRC522 siap (Ver=0x%02X, TxCtrl=0x%02X, TxASK=0x%02X, RFCfg=0x%02X)\n",
                version, txCtrl, txAsk, rfCfg);

  rfidInitialized  = true;
  lastRfidHealthMs = millis();
  return true;
}

bool verifyRfidHealth() {
  if (!rfidInitialized || rfidReader == nullptr) {
    return initRfid();
  }

  const byte version = rfidReader->PCD_ReadRegister(MFRC522::VersionReg);
  if (version == 0x00 || version == 0xFF) {
    Serial.printf("[RFID] Koneksi RC522 terputus (VersionReg=0x%02X)! Menjadwalkan re-init.\n", version);
    rfidInitialized     = false;
    lastRfidRetryInitMs = millis();
    return false;
  }

  const byte txCtrl = rfidReader->PCD_ReadRegister(MFRC522::TxControlReg);
  const byte txAsk  = rfidReader->PCD_ReadRegister(MFRC522::TxASKReg);
  if ((txCtrl & 0x03) != 0x03 || txAsk != 0x40) {
    Serial.printf("[RFID] RC522 reset/antena mati (TxCtrl=0x%02X, TxASK=0x%02X)! Re-init...\n",
                  txCtrl, txAsk);
    return initRfid();
  }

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

  // Cek kesehatan koneksi SPI & antena RC522 secara berkala agar reset diam-diam terdeteksi
  if (nowMs - lastRfidHealthMs >= TimingConfig::RFID_HEALTH_CHECK_MS) {
    if (!verifyRfidHealth()) {
      return false;
    }
  }

  if (nowMs - lastRfidPollMs < TimingConfig::RFID_POLL_INTERVAL_MS) {
    return false;
  }
  lastRfidPollMs = nowMs;

  rfidReader->PCD_SetAntennaGain(RFID_GAIN_STEPS[currentGainIdx]);
  if (!wakeupTag(*rfidReader)) {
    currentGainIdx = (currentGainIdx + 1U) % RFID_GAIN_COUNT;
    return false;
  }

  bool readOk = rfidReader->PICC_ReadCardSerial();
  if (!readOk) {
    for (uint8_t attempt = 1; attempt < RFID_GAIN_COUNT && !readOk; attempt++) {
      rfidReader->PICC_HaltA();
      rfidReader->PCD_StopCrypto1();
      currentGainIdx = (currentGainIdx + 1U) % RFID_GAIN_COUNT;
      rfidReader->PCD_SetAntennaGain(RFID_GAIN_STEPS[currentGainIdx]);
      if (wakeupTag(*rfidReader)) {
        readOk = rfidReader->PICC_ReadCardSerial();
      }
    }
  }
  if (!readOk) {
    rfidReader->PICC_HaltA();
    rfidReader->PCD_StopCrypto1();
    if (lastReadFailLogMs == 0 || (nowMs - lastReadFailLogMs) >= 1000UL) {
      lastReadFailLogMs = nowMs;
      Serial.println(F("[RFID] Tag terdeteksi (ATQA OK), gagal baca UID — tahan kartu rata di antena."));
    }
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
