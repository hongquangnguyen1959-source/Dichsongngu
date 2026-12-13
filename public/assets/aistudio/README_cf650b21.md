# Hai chiều — Ứng dụng Web Dịch Trực Tiếp Song Ngữ

**Hai chiều** là ứng dụng web dịch ngôn ngữ trực tiếp theo thời gian thực giữa **5 ngôn ngữ**:
**Tiếng Việt (`VI`) · Tiếng Anh (`EN`) · Tiếng Trung (`ZH` Giản/Phồn) · Tiếng Nhật (`JA`) · Tiếng Hàn (`KO`)**.

---

## Tính năng nổi bật

1. **Nhận diện giọng nói 2 chiều rõ nét (Hybrid Cloud + AI Whisper Small)**:
   - Chế độ mặc định **Song ngữ** kết hợp **Google/Browser Cloud Speech** (bắt dấu tiếng Việt và câu nói nhanh cực chuẩn, phản hồi tức thì 0 giây) cùng **AI Whisper Small** (`WebGPU / WASM` trong `whisper-worker.js`) với bộ lọc chống răng cưa âm thanh 16kHz & chuẩn hóa biên độ tự động để nghe đồng thời cả 2 ngôn ngữ mà không cần bấm đổi bên.
   - Tích hợp thêm chế độ **Google Chuẩn** trong Cài đặt nếu muốn khóa riêng 1 kênh nhận diện siêu nét (chạm vào mã ngôn ngữ trên cùng để đổi chiều nghe khi cần).
2. **Tốc độ dịch siêu nhanh**:
   - Đấu nối song song 2 nguồn dịch (`translate.googleapis.com` & `clients5.google.com`) bằng `Promise.any`, hiển thị bản dịch ngay khi nguồn nhanh nhất trả về.
   - Bộ nhớ đệm LRU + `sessionStorage` giúp dịch lại tức thì (~0ms), kèm làm nóng cache khi đang gõ và dịch nháp trực tiếp ngay khi đang nói.
3. **Đầy đủ Tiếng Việt · Anh · Trung · Nhật · Hàn & Phiên âm**:
   - Tự động hiển thị **Pinyin** (Tiếng Trung), **Romaji** (Tiếng Nhật) và **Romanization** (Tiếng Hàn), bật/tắt nhanh qua nút ngôi sao lấp lánh `✨`.
   - Hỗ trợ đọc phát âm (`Speech Synthesis`) và giao diện Kem sáng / Tối tối giản, tập trung trọn vẹn vào luồng dịch trực tiếp.
4. **Sẵn sàng cài đặt PWA & chạy độc lập**:
   - Kèm `manifest.webmanifest`, `sw.js`, biểu tượng `icons/`, và bản đóng gói 1 tệp duy nhất `dich-hai-chieu-standalone.html`.

---

## Hướng dẫn tải lên GitHub & bật link Web (GitHub Pages)

### Cách 1: Tải trực tiếp trên trình duyệt (Không cần dòng lệnh)
1. Giải nén tệp `Dichhaichieu-web.zip` trên máy của bạn (hoặc lấy toàn bộ tệp trong thư mục `web/`).
2. Vào **GitHub.com** → nhấn dấu **`+`** góc trên bên phải → **New repository** → đặt tên ví dụ `Dichhaichieu` → chọn **Public** → **Create repository**.
3. Trong repo vừa tạo, nhấn **uploading an existing file** (hoặc **Add file → Upload files**).
4. Kéo thả toàn bộ các tệp và thư mục (`index.html`, `styles.css`, `app.js`, `whisper-worker.js`, `manifest.webmanifest`, `sw.js`, `.nojekyll`, `README.md`, `LICENSE`, `icons/`, `.github/`, `dich-hai-chieu-standalone.html`) vào khung upload → nhấn **Commit changes**.
5. Vào tab **Settings → Pages**:
   - Ở mục **Build and deployment → Source**, chọn **Deploy from a branch**, nhánh **`main`**, thư mục **`/ (root)`** → nhấn **Save**.
   - (Hoặc chọn **GitHub Actions** vì repo đã kèm sẵn `.github/workflows/pages.yml`).
6. Đợi 1–2 phút, GitHub sẽ cấp link trang web của bạn tại:
   `https://<tên-tài-khoản>.github.io/Dichhaichieu/`

### Cách 2: Đẩy bằng Git CLI
```bash
git init -b main
git add .
git commit -m "feat: Hai Chieu dual-language live translator"
git remote add origin https://github.com/<tên-tài-khoản>/Dichhaichieu.git
git push -u origin main
```

---

## Cấu trúc thư mục

- `index.html` — Giao diện chính (Home, Luồng hội thoại song ngữ, Menu & Cài đặt).
- `styles.css` — Hệ giao diện tối giản kem sáng / tối đáp ứng trên điện thoại & máy tính.
- `app.js` — Bộ xử lý dịch song song, kết hợp Cloud Speech + AI Whisper, lọc âm 16kHz chống răng cưa & điều khiển luồng.
- `whisper-worker.js` — Web Worker chạy Whisper (`small` / `base`, `WebGPU -> WASM`) nhận diện & đối chiếu âm học song ngữ.
- `manifest.webmanifest`, `sw.js`, `icons/` — Cấu hình PWA & Service Worker.
- `dich-hai-chieu-standalone.html` — Bản đóng gói hoàn chỉnh chỉ gồm 1 file HTML duy nhất (tích hợp sẵn Inline Blob Worker).
- `.github/workflows/pages.yml`, `.nojekyll` — Tự động phát hành lên GitHub Pages.
