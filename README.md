# AI News — Trình đọc & Tổng hợp tin AI / Công nghệ (Desktop & PWA)

**AI News** là ứng dụng tổng hợp tin tức AI, bán dẫn, robotics, khoa học, open-source và công nghệ Việt Nam theo khung thời gian tùy chọn (*24h, 3 ngày, 7 ngày, 14 ngày, 30 ngày hoặc khoảng ngày tùy chỉnh*). Ứng dụng sử dụng **Antigravity (`Gemini Helium Medium`)** kết hợp bộ nạp nguồn RSS / Hacker News / GitHub / X để đọc toàn văn bài báo, tổng hợp bản tin tiếng Việt có dẫn nguồn và ảnh minh họa.

## Tính năng chính
- **Tổng hợp sâu & không giới hạn số lượng tin mỗi mục:** Tự động gom nguồn RSS/HN/X, lọc trùng tiêu đề, đọc toàn văn bài gốc rồi tóm tắt bằng **Antigravity (`Gemini Helium Medium`)**.
- **Tab phải “Hỏi đáp Antigravity”:** Bấm **Hỏi Antigravity** ngay trên bất kỳ mẩu tin nào để mở luồng chat riêng (tự động đọc bài gốc, hiển thị popup ngữ cảnh thu gọn, tự đặt tên đoạn chat, lưu lịch sử theo từng tin).
- **Xuất báo PDF chuyên nghiệp:** Dàn trang một cột giống trải nghiệm đọc trong ứng dụng, sạch gọn (không kèm nội dung hỏi đáp).
- **Lưu trữ cục bộ & sao lưu JSON:** Toàn bộ lịch sử bản tin, mẩu tin đã lưu và ghi chú hỏi đáp được đồng bộ tại `data/store.json` (tuyệt đối không lưu API key hay token), kèm nút **Xuất / Nhập sao lưu JSON**.
- **Giao diện hiện đại & tùy chỉnh linh hoạt:** Chế độ sáng/tối, kéo chỉnh độ rộng 2 thanh bên, hỗ trợ cả Desktop Windows (WebView2 native) lẫn mobile PWA.

## Yêu cầu trên máy tính mới
- **Git** (`git`)
- **Node.js v20+** (không cần chạy `npm install` — chỉ dùng thư viện có sẵn của Node.js)
- **Antigravity** đã cài và đăng nhập trên máy (`agy` / `agy.exe`) để tổng hợp tin và dùng **Hỏi đáp Antigravity**

## 1. Cài thành App Desktop trên Windows (khuyên dùng)
Mở **PowerShell** và chạy lệnh:

```powershell
git clone https://github.com/heiung/ainews.git "$env:USERPROFILE\AINews"; cd "$env:USERPROFILE\AINews"; powershell -ExecutionPolicy Bypass -File .\install_windows_app.ps1
```

Script sẽ tự động:
1. Tải thư viện runtime `Microsoft.Web.WebView2` chính thức từ NuGet vào `%LOCALAPPDATA%\AINews\bin`.
2. Cài host desktop (`AINewsHost.ps1`, launcher ẩn cửa sổ console `AINewsLauncher.vbs`, icon `AI News`).
3. Tạo shortcut **AI News** trên **Desktop** & **Start Menu** và đăng ký mục gỡ cài đặt trong **Installed Apps**.

> Nếu bạn chưa có Antigravity trên máy mới, hãy cài và đăng nhập trước khi bấm tổng hợp tin.

## 2. Chạy nhanh qua trình duyệt (Windows / macOS / Linux)
```bash
git clone https://github.com/heiung/ainews.git
cd ainews
node preview_server.mjs
```
Sau đó mở `http://127.0.0.1:3077` trên Chrome hoặc Microsoft Edge.

Trên Windows, có thể chạy `node launch_app.mjs` hoặc nhấn đúp `AI News.bat` để mở dạng cửa sổ ứng dụng riêng.

## 3. Cập nhật phiên bản mới
```powershell
cd "$env:USERPROFILE\AINews"; git pull
```

## 4. Chuyển dữ liệu cũ sang máy mới
Dữ liệu cá nhân (`data/store.json`) được loại trừ khỏi Git qua `.gitignore` để bảo mật. Để chuyển lịch sử, mẩu tin đã lưu và các đoạn chat hỏi đáp:
1. Trên máy cũ: mở **Cài đặt → Kho dữ liệu cục bộ & Sao lưu JSON → Xuất sao lưu JSON**.
2. Trên máy mới: mở **Cài đặt → Nhập sao lưu JSON** và chọn tệp vừa xuất.
