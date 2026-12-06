# PixelTrace

![Status](https://img.shields.io/badge/status-active-22D3EE)
![JavaScript](https://img.shields.io/badge/JavaScript-44.0%25-F7DF1E)
![HTML](https://img.shields.io/badge/HTML-34.6%25-E34F26)
![CSS](https://img.shields.io/badge/CSS-21.4%25-1572B6)

**PixelTrace** adalah aplikasi web forensik digital untuk menganalisis dokumen yang diduga mengalami tempelan atau manipulasi. Aplikasi ini membantu meninjau perubahan pada nomor, tanda tangan, meterai, tekstur kertas, dan batas potongan melalui berbagai metode pengolahan citra.

Proyek ini dibuat untuk memenuhi **UAP Mata Kuliah Pengolahan Citra Digital**.

## Fitur Utama

- Unggah dokumen dalam format PNG, JPG, atau JPEG.
- Membandingkan citra asli dan hasil pemrosesan secara berdampingan atau split view.
- Mendeteksi indikasi potensi tempelan pada dokumen.
- Menampilkan area anomali, koordinat, ukuran zona, dan skor indikasi.
- Mengekspor hasil citra dalam format PNG.
- Mengekspor laporan forensik dalam format JSON.
- Melihat riwayat sesi analisis yang tersimpan selama aplikasi berjalan.

## Metode Pengolahan Citra

PixelTrace menyediakan beberapa kategori pemrosesan:

### Point Processing

- Isolasi tinta dan kertas dengan threshold.
- Inversi citra.
- Penyesuaian kecerahan.
- Penyesuaian kontras.

### Image Enhancement

- Ekualisasi histogram.
- Koreksi gamma.

### Spatial Filtering

- Mean filter untuk meratakan tekstur dan noise.
- Median filter untuk meredam noise tanpa menghilangkan batas objek secara berlebihan.

### Edge Detection

- Operator Sobel.
- Operator Prewitt.
- Operator Laplacian.

### Noise Residual

- Ekstraksi residu berdasarkan perbedaan citra asli dengan hasil penyaringan.
- Pengukuran variansi residu dan perkiraan SNR.

### Analisis Tambahan

- Histogram kanal RGB.
- Histogram grayscale.
- Cumulative Distribution Function (CDF).
- Pemindaian perbedaan tekstur, saturasi warna, tepi tajam, kemiripan blok, dan copy-move.

## Struktur Proyek

```text
PixelTrace/
├── src/
│   ├── index.html    # Struktur antarmuka aplikasi
│   ├── styles.css    # Tata letak, tema, dan responsivitas
│   └── app.js        # Pemrosesan citra dan interaksi antarmuka
└── README.md
```

## Cara Menjalankan

### Menjalankan dengan Browser

1. Kloning repository:

   ```bash
   git clone https://github.com/fajrirrmdhn/PixelTrace.git
   ```

2. Masuk ke direktori proyek:

   ```bash
   cd PixelTrace
   ```

3. Buka file `src/index.html` langsung melalui browser, atau jalankan server lokal:

   ```bash
   cd src
   python -m http.server 8000
   ```

4. Akses aplikasi melalui:

   ```text
   http://localhost:8000
   ```

Tidak diperlukan instalasi package atau proses build karena aplikasi berjalan sepenuhnya pada sisi klien menggunakan HTML, CSS, dan JavaScript.

## Cara Menggunakan

1. Buka halaman **Analisis Dokumen**.
2. Unggah dokumen PNG, JPG, atau JPEG melalui dropzone atau tombol pemilihan berkas.
3. Pilih kategori dan metode pengolahan pada panel kontrol.
4. Sesuaikan parameter seperti threshold, kecerahan, kontras, gamma, atau gain.
5. Tekan **Apply** untuk memproses citra.
6. Gunakan **Compare View** untuk membandingkan citra asli dan hasil pemrosesan.
7. Tinjau zona indikasi pada panel identifikasi manipulasi.
8. Ekspor citra atau laporan JSON menggunakan tombol **Download Result**.

## Teknologi

- HTML5
- CSS3
- JavaScript
- Canvas API
- FileReader API
- Lucide Icons
- Google Fonts

## Catatan Forensik

Hasil deteksi pada PixelTrace merupakan **indikasi potensi tempelan atau inkonsistensi**, bukan bukti manipulasi yang mutlak. Hasil sebaiknya dikombinasikan dengan pemeriksaan visual, verifikasi sumber dokumen, dan metode forensik lainnya.

## Kontributor

- Kelompok 6

## Lisensi

Lisensi belum ditentukan. Tambahkan file lisensi jika proyek ingin digunakan atau didistribusikan secara terbuka.
