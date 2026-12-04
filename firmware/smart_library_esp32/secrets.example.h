#pragma once

// ============================================================================
// TEMPLATE KREDENSIAL JARINGAN & SERVER (JANGAN ISI PASSWORD ASLI DI FILE INI)
// ----------------------------------------------------------------------------
// Cara pakai:
// 1. Duplikat file ini di folder yang sama dengan nama: secrets.h
// 2. Isi WIFI_SSID, WIFI_PASSWORD, SERVER_BASE_URL, dan DEVICE_API_KEY asli
//    di dalam secrets.h (file secrets.h otomatis diabaikan oleh .gitignore).
// ============================================================================

// Nama & password Wi-Fi 2.4 GHz (gunakan Hotspot HP yang sama dengan laptop)
#define WIFI_SSID        "GANTI_DENGAN_NAMA_WIFI"
#define WIFI_PASSWORD    "GANTI_DENGAN_PASSWORD_WIFI"

// Alamat IP laptop yang menjalankan server Next.js (tanpa garis miring di akhir)
// Contoh: "http://192.168.43.100:3000"
#define SERVER_BASE_URL  "http://192.168.43.100:3000"

// Kunci otorisasi perangkat — harus sama persis dengan DEVICE_API_KEY di web/.env
#define DEVICE_API_KEY   "umkt-smart-library-dev-key"
