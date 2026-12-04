# Firmware ESP32 — Smart Library RFID & IoT (Perpustakaan UMKT)

Firmware modular berbasis **non-blocking `millis()`** untuk perangkat keras sirkulasi dan pemantauan ruang buku Perpustakaan UMKT (Kelompok 21).

---

## Struktur Modul

Setiap file memiliki satu tanggung jawab spesifik dan otomatis tampil sebagai *tab* terpisah saat dibuka di **Arduino IDE**:

| File | Tanggung Jawab |
|---|---|
| `smart_library_esp32.ino` | Entry point utama (`setup()` & `loop()`) yang mengoordinasikan alur sistem sesuai Flowchart Soal 5 |
| `config.h` | Konstanta terpusat: pemetaan pin GPIO, alamat & clock I2C (`100 kHz`), interval waktu, dan *default threshold* |
| `secrets.example.h` | Template kredensial Wi-Fi, URL server Next.js, dan `DEVICE_API_KEY` (salin menjadi `secrets.h`) |
| `app_types.h` / `app_types.cpp` | Definisi `enum`, `struct`, dan `SystemState` yang selaras dengan `web/lib/types.ts` |
| `actuators.h` / `actuators.cpp` | Sequencer pola bunyi **Active Buzzer** & kedipan **LED Hijau/Merah** tanpa `delay()` pemblokir |
| `sensors.h` / `sensors.cpp` | Diagnostik **I2C Scanner**, pembacaan UID 4–7 byte **PN532** (+ *debounce* 3 detik), serta bacaan **DHT11** & evaluasi histeresis lokal |
| `display_oled.h` / `display_oled.cpp` | Tata letak 3 zona pada layar **OLED 0.96" SSD1306 (`128x64`)** termasuk hitung mundur sesi pinjam `15 detik` |
| `api_client.h` / `api_client.cpp` | Auto-reconnect Wi-Fi non-blocking & klien HTTP REST (`GET /sync`, `POST /telemetry`, `POST /scan`) dengan header `X-API-Key` |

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
- `Adafruit PN532` (beserta `Adafruit BusIO`)
- `Adafruit SSD1306` & `Adafruit GFX Library`
- `DHT sensor library` & `Adafruit Unified Sensor`
- `ArduinoJson` (v7.x)

Instalasi cepat menggunakan **Arduino CLI**:

```powershell
arduino-cli lib install "Adafruit PN532" "Adafruit SSD1306" "Adafruit GFX Library" "DHT sensor library" "Adafruit Unified Sensor" "ArduinoJson"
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
3. Klik **Verify** lalu **Upload**, dan buka **Serial Monitor (`115200 baud`)** untuk melihat log diagnostik I2C Scanner, pembacaan sensor, serta status transaksi API.

---

## Catatan Penyesuaian Perangkat Keras Fisik

- **Polaritas Active Buzzer (`GPIO 25`):** Jika modul Active Buzzer 3-pin berbunyi terus saat diam (tipe *Active-LOW*), ubah `BUZZER_ACTIVE_HIGH` di `config.h` dari `true` menjadi `false`.
- **Mode I2C PN532 (`0x24`):** Pastikan DIP switch pada modul PN532 sudah diatur ke mode **I2C** sebelum menyalakan daya ESP32.
