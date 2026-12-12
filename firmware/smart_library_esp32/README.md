# Firmware ESP32 — Smart Library RFID & IoT (Perpustakaan UMKT)

Firmware modular berbasis **non-blocking `millis()`** untuk perangkat keras sirkulasi dan pemantauan ruang buku Perpustakaan UMKT (Kelompok 21), menggunakan **RFID-RC522 (MFRC522 SPI 13,56 MHz)**, **OLED 0.96" I2C**, **DHT11**, **Active Buzzer**, dan **LED Hijau/Merah**.

---

## Struktur Modul

Setiap file memiliki satu tanggung jawab spesifik dan otomatis tampil sebagai *tab* terpisah saat dibuka di **Arduino IDE**:

| File | Tanggung Jawab |
|---|---|
| `smart_library_esp32.ino` | Entry point utama (`setup()` & `loop()`) yang mengoordinasikan alur sistem sesuai Flowchart Soal 5 |
| `config.h` | Konstanta terpusat: pemetaan pin GPIO (SPI RC522, I2C OLED `400 kHz`, DHT11, aktuator), interval waktu, dan *default threshold* |
| `secrets.example.h` | Template kredensial Wi-Fi, URL server Next.js, dan `DEVICE_API_KEY` (salin menjadi `secrets.h`) |
| `app_types.h` / `app_types.cpp` | Definisi `enum`, `struct`, dan `SystemState` yang selaras dengan `web/lib/types.ts` |
| `actuators.h` / `actuators.cpp` | Sequencer pola bunyi **Active Buzzer** & kedipan **LED Hijau/Merah** tanpa `delay()` pemblokir |
| `sensors.h` / `sensors.cpp` | Pembacaan UID 4–7 byte **RFID-RC522 (SPI)** (*debounce* 3 detik, gain adaptif `38/48/33 dB`, `verifyRfidHealth`), **I2C Scanner** OLED, serta bacaan **DHT11** & evaluasi histeresis lokal |
| `display_oled.h` / `display_oled.cpp` | Antarmuka adaptif berbasis emoji pada layar **OLED 0.96" SSD1306 (`128x64`)** (animasi boot, marquee teks, & hitung mundur sesi pinjam `15 detik`) |
| `api_client.h` / `api_client.cpp` | Auto-reconnect Wi-Fi non-blocking & klien HTTP REST (`GET /sync`, `POST /telemetry`, `POST /scan`) dengan header `X-API-Key` |

---

## Pemetaan Pin ESP32 DevKit (Bebas Konflik 30-pin & 38-pin)

> **PERINGATAN KERAS DAYA RC522:** Modul **RFID-RC522 WAJIB dihubungkan ke `3V3` (`3.3V`)**. Jangan pernah menyambungkan pin `3.3V` RC522 ke pin `5V`/`VIN` ESP32 karena dapat merusak chip MFRC522 dan mengganggu jalur logika `3.3V` ESP32.

| Komponen | Pin Komponen | Pin ESP32 | Jalur / Keterangan |
|---|---|---|---|
| **RFID-RC522 (SPI)** | `3.3V` | `3V3` | **WAJIB 3.3V ONLY** |
| | `GND` | `GND` | Ground bersama |
| | `SDA` (SS / CS) | `GPIO 23` | Chip Select SPI via GPIO Matrix |
| | `SCK` | `GPIO 19` | Clock SPI via GPIO Matrix |
| | `MOSI` | `GPIO 18` | Data Out ESP32 -> RC522 (SPI via GPIO Matrix) |
| | `MISO` | `GPIO 5` | Data In RC522 -> ESP32 (SPI via GPIO Matrix) |
| | `RST` | `GPIO 4` | Reset hardware RC522 |
| | `IRQ` | *(Tidak dipakai / `NC`)* | Biarkan kosong |
| **OLED 0.96" I2C** | `VCC` / `GND` | `3V3` / `GND` | Alamat I2C `0x3C` (cek urutan label PCB OLED!) |
| | `SDA` / `SCL` | `GPIO 27` / `GPIO 14` | Bus I2C Fast Mode `400 kHz` sisi kiri ESP32 (hindari `GPIO 12` & `GPIO 34–39`) |
| **Sensor DHT11** | `VCC` / `DATA` / `GND` | `3V3` / `GPIO 33` / `GND` | Tambah resistor pull-up `10 kΩ` bila 4-pin polos |
| **Active Buzzer 2-Pin** | `Kaki Panjang (+)` / `Kaki Pendek (-)` | `GPIO 32` / `GND` | Gunakan R seri `100 Ω` (aman untuk pin) atau transistor NPN + R `1 kΩ` |
| **LED Hijau** | `Anoda (+)` -> R `220 Ω` | `GPIO 26` / `GND` | Katoda (`-`) ke `GND` |
| **LED Merah** | `Anoda (+)` -> R `220 Ω` | `GPIO 25` / `GND` | Katoda (`-`) ke `GND` |

---

## Persiapan & Konfigurasi (`secrets.h`)

1. Salin `secrets.example.h` menjadi `secrets.h` di dalam folder ini (`secrets.h` otomatis diabaikan oleh `.gitignore`):
   ```powershell
   Copy-Item firmware/smart_library_esp32/secrets.example.h firmware/smart_library_esp32/secrets.h
   ```
2. Sesuaikan isi `secrets.h` dengan Hotspot HP 2.4 GHz dan alamat IPv4 laptop yang menjalankan server `web/`:
   ```cpp
   #define WIFI_SSID        "NamaHotspotHP"
   #define WIFI_PASSWORD    "PasswordHotspot"
   #define SERVER_BASE_URL  "http://192.168.43.100:3000"
   #define DEVICE_API_KEY   "umkt-smart-library-dev-key"
   ```
3. Pastikan nilai `DEVICE_API_KEY` sama persis dengan yang tertulis di `web/.env`.

---

## Kebutuhan Library (Arduino IDE / Arduino CLI)

Board Core: **`esp32:esp32`** (Espressif Systems).

Library yang digunakan:
- `MFRC522` (by GithubCommunity / Miguel Balboa)
- `Adafruit SSD1306` & `Adafruit GFX Library` (beserta `Adafruit BusIO`)
- `DHT sensor library` & `Adafruit Unified Sensor`
- `ArduinoJson` (v7.x)

Instalasi cepat menggunakan **Arduino CLI**:

```powershell
arduino-cli lib install "MFRC522" "Adafruit SSD1306" "Adafruit GFX Library" "DHT sensor library" "Adafruit Unified Sensor" "ArduinoJson"
```

---

## Kompilasi & Upload ke ESP32

### Opsi A — Menggunakan Arduino CLI
```powershell
# 1. Cek port serial ESP32 yang terhubung (mis. COM3 / COM5)
arduino-cli board list

# 2. Kompilasi firmware
arduino-cli compile --fqbn esp32:esp32:esp32 firmware/smart_library_esp32

# 3. Upload ke board ESP32 (ganti COM3 sesuai port aktual)
arduino-cli upload -p COM3 --fqbn esp32:esp32:esp32 firmware/smart_library_esp32
```

### Opsi B — Menggunakan Arduino IDE 2.x
1. Buka file `firmware/smart_library_esp32/smart_library_esp32.ino` (seluruh modul `.h`/`.cpp` akan terbuka otomatis sebagai *tab*).
2. Pilih board **ESP32 Dev Module** dan port COM yang sesuai.
3. Klik **Verify** lalu **Upload**, dan buka **Serial Monitor (`115200 baud`)** untuk melihat log diagnostik `VersionReg` MFRC522, I2C Scanner OLED `0x3C`, pembacaan sensor, serta status transaksi API.

---

## Catatan Penyesuaian Perangkat Keras Fisik

- **Buzzer 2-Pin (Aktif vs Pasif) pada `GPIO 32`:** Secara default firmware mengatur `BUZZER_IS_PASSIVE = false` (untuk Active Buzzer 2-pin yang langsung berbunyi saat diberi `3.3 V`). Jika saat diuji buzzer 2-pin hanya terdengar bunyi *klik* pelan (tipe Passive Buzzer), ubah `BUZZER_IS_PASSIVE` di `config.h` menjadi `true` agar firmware membangkitkan nada lewat `tone()`.
- **Pembacaan e-KTP & Stiker RFID pada RC522:** Firmware menahan RC522 dalam mode *hard power-down* selama kalibrasi Wi-Fi (`11 dBm`) untuk mencegah *brownout* pada rel `3.3V`, lalu menerapkan rotasi gain antena adaptif (`38 dB` → `48 dB` → `33 dB`) dan `PICC_WakeupA` agar tag e-KTP maupun stiker tipis lebih stabil terbaca. Tempelkan kartu/stiker rata pada area kumparan antena RC522 hingga buzzer berbunyi.
