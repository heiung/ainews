# AI News — Trình đọc & Tổng hợp tin AI / Công nghệ (Desktop & PWA)

**AI News** là ứng dụng tổng hợp tin tức AI, bán dẫn, robotics, khoa học, open-source và công nghệ Việt Nam theo khung thời gian tùy chọn (*24h, 3 ngày, 7 ngày, 14 ngày, 30 ngày hoặc khoảng ngày tùy chỉnh*). Ứng dụng sử dụng **Antigravity (`Gemini Helium Medium`)** kết hợp bộ nạp nguồn RSS / Hacker News / GitHub / X để đọc toàn văn bài báo, tổng hợp bản tin tiếng Việt có dẫn nguồn và ảnh minh họa.

## Tính năng chính
- **Tổng hợp sâu & không giới hạn số lượng tin mỗi mục:** Tự động gom nguồn RSS/HN/X, lọc trùng tiêu đề, đọc toàn văn bài gốc rồi tóm tắt bằng **Antigravity (`Gemini Helium Medium`)**.
- **Tab phải “Hỏi đáp Antigravity”:** Bấm **Hỏi Antigravity** ngay trên bất kỳ mẩu tin nào để mở luồng chat riêng (tự động đọc bài gốc, hiển thị popup ngữ cảnh thu gọn, tự đặt tên đoạn chat, lưu lịch sử theo từng tin).
- **Xuất báo PDF chuyên nghiệp:** Dàn trang một cột giống trải nghiệm đọc trong ứng dụng, sạch gọn (không kèm nội dung hỏi đáp).
- **Lưu trữ cục bộ & sao lưu JSON:** Toàn bộ lịch sử bản tin, mẩu tin đã lưu và ghi chú hỏi đáp được đồng bộ tại `data/store.json` (tuyệt đối không lưu API key hay token), kèm nút **Xuất / Nhập sao lưu JSON**.
- **Giao diện hiện đại & tùy chỉnh linh hoạt:** Chế độ sáng/tối, kéo chỉnh độ rộng 2 thanh bên, hỗ trợ cả Desktop Windows (WebView2 native) lẫn mobile PWA.

## 1. Cài thành App Desktop trên Windows — chỉ 1 lệnh (không cần cài Git hay Node.js)
Mở **PowerShell** và dán lệnh duy nhất này:

```powershell
irm https://raw.githubusercontent.com/heiung/ainews/main/setup.ps1 | iex
```

Lệnh sẽ tự động:
1. Tải mã nguồn mới nhất từ GitHub (không cần cài Git).
2. Tự tải **Node.js v22 LTS portable** (có kiểm tra SHA-256) vào `%LOCALAPPDATA%\AINews\node` nếu máy chưa có Node.js v20+.
3. Tải thư viện `Microsoft.Web.WebView2` chính thức từ NuGet vào `%LOCALAPPDATA%\AINews\bin`.
4. Tạo shortcut **AI News** có logo trên **Desktop** & **Start Menu**, đăng ký mục gỡ cài đặt trong **Installed Apps**, và tự mở ứng dụng.

> **Cập nhật phiên bản mới:** chạy lại đúng lệnh trên — toàn bộ lịch sử, mẩu tin đã lưu và ghi chú hỏi đáp trong `data/` đều được giữ nguyên.
>
> **Lưu ý:** chỉ cần máy đã cài và đăng nhập **Antigravity** để tổng hợp tin và dùng **Hỏi đáp Antigravity**.

## 2. Cách cài dành cho nhà phát triển (dùng Git)
```powershell
git clone https://github.com/heiung/ainews.git "$env:USERPROFILE\AINews"
cd "$env:USERPROFILE\AINews"
powershell -ExecutionPolicy Bypass -File .\install_windows_app.ps1
```

Hoặc chạy nhanh qua trình duyệt (Windows / macOS / Linux, yêu cầu Node.js v20+):
```bash
git clone https://github.com/heiung/ainews.git
cd ainews
node preview_server.mjs
```
Sau đó mở `http://127.0.0.1:3077`.

## 3. Chuyển dữ liệu cũ sang máy mới
Dữ liệu cá nhân (`data/store.json`) được loại trừ khỏi Git qua `.gitignore` để bảo mật. Để chuyển lịch sử, mẩu tin đã lưu và các đoạn chat hỏi đáp:
1. Trên máy cũ: mở **Cài đặt → Kho dữ liệu cục bộ & Sao lưu JSON → Xuất sao lưu JSON**.
2. Trên máy mới: mở **Cài đặt → Nhập sao lưu JSON** và chọn tệp vừa xuất.
