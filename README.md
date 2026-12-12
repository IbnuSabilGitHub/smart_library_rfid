# Sistem Otomatisasi Peminjaman dan Monitoring Buku Perpustakaan Berbasis RFID dan IoT

Project UAS Mata Kuliah **Internet of Things dan Implementasinya (`INF4323`)** — Program Studi Teknik Informatika, Fakultas Sains dan Teknologi, **Universitas Muhammadiyah Kalimantan Timur (UMKT)**.

**Studi Kasus:** Perpustakaan UMKT (Kelompok 21)

---

## Ringkasan Sistem

Sistem ini menggabungkan identifikasi anggota berbasis **UID fisik statis e-KTP (13,56 MHz)** yang dipetakan ke database web (`UID ↔ Nama & NIM`) dengan stiker/tag RFID pada koleksi buku, pemantauan suhu & kelembapan ruang penyimpanan buku, serta notifikasi dan kendali jarak jauh.

### Perangkat Keras & Platform
- **Mikrokontroler:** ESP32 DevKit
- **Sensor 1:** **RFID-RC522 / MFRC522** (13,56 MHz, SPI, **3.3V only**) — pembaca UID e-KTP (SAK bit `0x20`, 7-byte) & stiker RFID buku (SAK `0x00`, 7-byte)
- **Sensor 2:** **DHT11** (`GPIO 33`) — pemantau suhu & kelembapan ruang penyimpanan buku (interval `5 dtk`)
- **Aktuator:** **Buzzer 2-Pin** (`GPIO 32`, mendukung Active/Passive via `BUZZER_IS_PASSIVE`) — sinyal transaksi, tes remote, & alarm lingkungan (`>= 70% RH` atau `>= 35°C`, ambang batas dapat diatur dari dashboard)
- **Display & Indikator:** **OLED 0.96" SSD1306 I2C 128x64 (`0x3C`)** pada `GPIO 27/14` (`400 kHz`, tampilan adaptif berbasis emoji, animasi boot, & status offline) + **LED Merah (`GPIO 25`)** & **LED Hijau (`GPIO 26`)**
- **Platform Web:** **Next.js 16 + SQLite (`node:sqlite`, Schema v6)** dengan rute:
  - `/` (Beranda & Grafik Telemetri), `/peminjaman` (Peminjaman/Pengembalian/Perpanjangan, alias `/sirkulasi`), `/anggota` (Data & Pindai e-KTP), `/buku` (Katalog & Pindai Stiker), `/pengaturan` (Kebijakan Pinjam & Ambang Batas Sensor), dan `/teknis` (Diagnostik, Uji Alat, OLED Preview & Simulasi Overdue)
- **Notifikasi & Kontrol Jarak Jauh:** **Telegram Bot** (`sendMessage` & Long Polling `getUpdates` untuk perintah `/status`, `/mute`, `/unmute`, `/test`)

---

## Dokumentasi & Visual Perangkat

- [Panduan Firmware Modular ESP32](firmware/smart_library_esp32/README.md)
- [Skema Rangkaian EasyEDA Pro](docs/images/wiring-diagram-easyeda.png)
- [Foto Prototipe Fisik](docs/images/Rakit_fisik.jpg)

### Pemetaan Pin ESP32

| Komponen | Pin Komponen | Pin ESP32 | Tegangan / Catatan |
|---|---|---|---|
| RFID-RC522 (`U2`, SPI) | `3.3V` / `GND` | `3V3` / `GND` | **3.3V ONLY** (jangan ke `5V`!) |
| RFID-RC522 (`U2`, SPI) | `SDA (SS)` / `RST` | `GPIO 23` / `GPIO 4` | Chip Select & Reset |
| RFID-RC522 (`U2`, SPI) | `SCK` / `MOSI` / `MISO` | `GPIO 19` / `GPIO 18` / `GPIO 5` | SPI via GPIO Matrix |
| OLED 0.96" I2C (`0x3C`) | `SDA` / `SCL` | `GPIO 27` / `GPIO 14` | I2C `400 kHz` sisi kiri |
| DHT11 (`S1`) | `I/O` | `GPIO 33` | Single-wire (`3.3V`) |
| Buzzer 2-Pin (`BZ1`) | Kaki Panjang (`+`) / Pendek (`-`) | `GPIO 32` / `GND` | Via R `100 Ω` / driver NPN |
| LED Merah (`R1 220Ω`) | Anoda (`A`) | `GPIO 25` | Indikator gagal / bahaya / offline |
| LED Hijau (`R2 220Ω`) | Anoda (`A`) | `GPIO 26` | Indikator siap / sukses / pindai |

---

## Menjalankan Proyek Secara Lokal

### 1. Web Dashboard & API (`web/`)
```powershell
cd web
Copy-Item .env.example .env
# Isi DEVICE_API_KEY, TELEGRAM_BOT_TOKEN, dan TELEGRAM_CHAT_ID di .env
npm install
npm run db:inject
npm run dev
```

### 2. Firmware ESP32 (`firmware/smart_library_esp32/`)
```powershell
Copy-Item firmware/smart_library_esp32/secrets.example.h firmware/smart_library_esp32/secrets.h
# Isi WIFI_SSID, WIFI_PASSWORD, SERVER_BASE_URL (IP LAN server web), dan DEVICE_API_KEY
```
Buka `firmware/smart_library_esp32/smart_library_esp32.ino` di Arduino IDE (library: `MFRC522`, `Adafruit_SSD1306`, `Adafruit_GFX`, `DHT sensor library`, `ArduinoJson`), lalu upload ke ESP32 DevKit.

---

## Keamanan Kredensial

Sesuai ketentuan proyek, repositori ini **tidak menyimpan** kata sandi Wi-Fi, token Telegram Bot, maupun database runtime:
- Konfigurasi web/Telegram menggunakan `web/.env` (disalin dari `web/.env.example`, di-ignore `.gitignore`).
- Konfigurasi Wi-Fi & API ESP32 menggunakan `firmware/smart_library_esp32/secrets.h` (disalin dari `firmware/smart_library_esp32/secrets.example.h`, di-ignore `.gitignore`).

---

## Anggota Kelompok 21

| No | NIM | Nama |
|---|---|---|
| 1 | `2411102441070` | Dimas Firmansyah |
| 2 | `2411102441117` | Haekal Rizqi Ramadhan |
| 3 | `2411102441264` | Ibnu Shabill Al Zahari |
| 4 | `2411102441148` | Syovan Reviyadi |
