#include "app_types.h"
#include <string.h>

BuzzerPattern parseBuzzerPattern(const char* raw) {
  if (!raw) return BuzzerPattern::NONE;
  if (strcmp(raw, "SHORT_1") == 0) return BuzzerPattern::SHORT_1;
  if (strcmp(raw, "SHORT_2") == 0) return BuzzerPattern::SHORT_2;
  if (strcmp(raw, "LONG_1") == 0)  return BuzzerPattern::LONG_1;
  if (strcmp(raw, "FAST_3") == 0)  return BuzzerPattern::FAST_3;
  return BuzzerPattern::NONE;
}

LedPattern parseLedPattern(const char* raw) {
  if (!raw) return LedPattern::OFF;
  if (strcmp(raw, "GREEN_BLINK") == 0) return LedPattern::GREEN_BLINK;
  if (strcmp(raw, "GREEN_SOLID") == 0) return LedPattern::GREEN_SOLID;
  if (strcmp(raw, "RED_BLINK") == 0)   return LedPattern::RED_BLINK;
  if (strcmp(raw, "RED_SOLID") == 0)   return LedPattern::RED_SOLID;
  return LedPattern::OFF;
}

ScanAction parseScanAction(const char* raw) {
  if (!raw) return ScanAction::UNKNOWN;
  if (strcmp(raw, "REGISTERED_UID") == 0)    return ScanAction::REGISTERED_UID;
  if (strcmp(raw, "WAIT_BOOK") == 0)         return ScanAction::WAIT_BOOK;
  if (strcmp(raw, "SUCCESS") == 0)           return ScanAction::SUCCESS;
  if (strcmp(raw, "RETURN_LATE") == 0)       return ScanAction::RETURN_LATE;
  if (strcmp(raw, "DENIED") == 0)            return ScanAction::DENIED;
  if (strcmp(raw, "SESSION_CANCELLED") == 0) return ScanAction::SESSION_CANCELLED;
  return ScanAction::UNKNOWN;
}

DeviceMode parseDeviceMode(const char* raw) {
  if (raw && strcmp(raw, "REGISTRASI") == 0) {
    return DeviceMode::REGISTRASI;
  }
  return DeviceMode::TRANSAKSI;
}

RegistrationTarget parseRegistrationTarget(const char* raw) {
  if (!raw) return RegistrationTarget::NONE;
  if (strcmp(raw, "MEMBER") == 0) return RegistrationTarget::MEMBER;
  if (strcmp(raw, "BOOK") == 0)   return RegistrationTarget::BOOK;
  return RegistrationTarget::NONE;
}
