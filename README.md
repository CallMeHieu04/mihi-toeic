# MiHi TOEIC 2026

**Thiết kế và phát triển bởi Minh Hiếu**

Ứng dụng luyện nghe, đọc, ngữ pháp và từ vựng TOEIC. Máy chủ dùng Node.js và Express. Giao diện dùng JavaScript và Tailwind CSS. Kho câu hỏi nằm trong dự án. Một số tệp âm thanh, hình ảnh, thư viện giao diện, dịch vụ từ điển và đăng nhập Google cần kết nối mạng.

[Chạy trên máy](#chạy-trên-máy) · [Sao lưu](#kiểm-tra-sao-lưu-hằng-ngày) · [Khôi phục](#thử-khôi-phục-khi-có-sự-cố) · [Cập nhật web](#khi-cập-nhật-website) · [OTP](#khôi-phục-mật-khẩu) · [Dữ liệu](#postgresql-và-dữ-liệu-tài-khoản)

## Bàn giao ngày 28/12/2026

**Giai đoạn 9–11 đã triển khai trên Render Free, mã chức năng đang chạy d8ad02b. Webhook Telegram đã đăng ký thành công trên tên miền TOEIC.** Khi quay lại dự án, hãy kiểm tra [trạng thái máy chủ](https://toeic.minhhieu04.com/api/health), ngày của bản sao gần nhất và nhánh Git đang dùng trước khi sửa dữ liệu.

| Cần tìm | Mở ở đâu | Ghi chú |
| --- | --- | --- |
| Website | [toeic.minhhieu04.com](https://toeic.minhhieu04.com) · [Quản trị](https://toeic.minhhieu04.com/admin.html) | Đăng nhập tài khoản có quyền quản trị. Xem [hướng dẫn quản trị](ADMIN.md). |
| Mã nguồn | [CallMeHieu04/mihi-toeic](https://github.com/CallMeHieu04/mihi-toeic) · nhánh `main` | Mốc Git giai đoạn 8 là `ae2206f`. Cài lịch Windows riêng trên máy sao lưu. |
| Máy chủ | [Render](https://dashboard.render.com/) | Xem Events để biết mã commit đang chạy, Logs để tìm lỗi và Environment để quản lý biến. |
| Tài khoản và tiến độ thật | [Neon](https://console.neon.tech/) · PostgreSQL · `neondb` | Đối chiếu máy chủ và nhánh với `DATABASE_URL` trên Render. Dữ liệu thử ở localhost có thể khác. |
| Email OTP | [Resend](https://resend.com/emails) · `mihi@minhhieu04.com` | Tên miền `minhhieu04.com` quản lý DNS tại IONOS. Đổi địa chỉ mặc định trong Lark Mail không đổi người gửi OTP trên web. |
| Bản sao ngoài Render | Windows · `%LOCALAPPDATA%\MiHi-TOEIC\backups` | Dán đường dẫn vào thanh địa chỉ File Explorer. Thư mục này nằm ngoài Git. |

**Kết quả kiểm tra ngày bàn giao.** Đã chạy `npm test` thành công 55/55 bài kiểm thử trên máy. Bản sao Neon đầu tiên có 16 bảng. Đã thử phục hồi vào bộ nhớ, chạy tác vụ Windows với mã kết quả 0 và kiểm tra giữ 7 bản bằng dữ liệu giả. Đây là mốc kiểm tra cục bộ. Khi cần biết tình trạng dịch vụ bên ngoài, kiểm tra trực tiếp trên từng trang quản lý.

### Cập nhật phòng thi và lời giải song ngữ

Đợt rà soát 28/12/2026 bao gồm 226 đề theo Part, 20 Mini Test và 21 Full Test. Part 1–2 căn đáp án và câu hỏi theo hàng. Part 3–4 tách lời giải riêng khỏi transcript chung. Part 6 có thể mở thêm bản dịch đoạn văn khi đề cung cấp. Với Part 5–7, chỉ tách lựa chọn thành hàng nếu các mốc trùng và nằm ở đầu dòng. Các phần dùng chung có thể thu gọn. Giữ nguyên nội dung và ngắt dòng trong thư.

Đã kiểm tra mẫu cả 7 Part trên Chrome, gồm thử nền tối và khung hẹp 335 px. Đối chiếu văn bản Anh–Việt và kết quả hiển thị khi luyện tập với khi xem lại cho 11.003 câu. Full Test 6, câu 141 vốn thiếu lời giải trong kho đề. Không tự bổ sung nội dung còn thiếu. Khi sửa [dữ liệu trả về sau khi chấm](lib/exams.js), chạy `npm test` để kiểm tra cả trường hợp lời giải riêng trùng với trường transcript của từng câu.

Thanh tiêu đề dùng logo lục giác [MiHi TOEIC](public/app-192.png). Trong [app.js](public/app.js), hàm `renderReadings` dàn transcript và bản dịch theo lượt nói, số câu hoặc lựa chọn khi các mốc hai bên trùng nhau. Nếu lệch mốc, mỗi bên giữ nguyên cả đoạn. [theme.css](public/theme.css) chuyển từ hai cột sang từng cặp Anh–Việt khi khung lời giải hẹp hơn 570 px.

Đã đối chiếu văn bản trong DOM mô phỏng của 1.232 cặp HTML với dữ liệu gốc. Phần 4 – Test 1, đoạn “Amy”, có 3 hàng Q1–Q3. Bản giao diện bắt đầu ở commit `4abffaa`. Đã kiểm tra bản xem thử trên Chrome với nền sáng, nền tối và khung hẹp 335 px. Khi phát hành, đối chiếu các tệp trên Render với nhánh main và kiểm tra lại cả khi làm bài và xem đáp án.

### Tìm chức năng cần sửa

| Chức năng đã có | Tệp nên mở trước |
| --- | --- |
| Tài khoản, đăng nhập Google, OTP, giới hạn yêu cầu | [server.js](server.js), [recovery.js](lib/recovery.js), [auth-limit.js](lib/auth-limit.js) |
| Thi, chấm điểm, tiếp tục bài, lịch sử và so sánh từng Part | [exams.js](lib/exams.js), [drafts.js](lib/drafts.js), [history.js](public/history.js), [studio.js](public/studio.js) |
| Lộ trình, sổ tay câu sai, bộ đề cá nhân, ghi chú và sổ từ | [learning.js](lib/learning.js), [notebook.js](lib/notebook.js), [studio.js](lib/studio.js) |
| Gia sư AI, giải thích đáp án, tạo bài luyện và kế hoạch | [tutor.js](lib/tutor.js), [coach.js](lib/coach.js) |
| Huy hiệu, bạn bè, bảng xếp hạng, báo cáo tuần và nhắc học | [achievements.js](lib/achievements.js), [community.js](lib/community.js), [push.js](push.js), [telegram.js](telegram.js), [telegram-service.js](lib/telegram-service.js) |
| Quản trị, báo lỗi câu hỏi, sửa đề, khóa tài khoản, sao lưu | [admin.js](public/admin.js), [operations.js](lib/operations.js), [database.js](lib/database.js), [backups.js](lib/backups.js) |
| Giao diện sáng/tối, chuyển động, cài ứng dụng trên điện thoại | [theme.css](public/theme.css), [motion.js](public/motion.js), [manifest.json](public/manifest.json), [sw.js](public/sw.js) |

### Kiểm tra sao lưu hằng ngày

Windows Task Scheduler chạy **MiHi TOEIC - Daily Neon Backup** lúc **20 giờ Việt Nam** theo múi giờ hiện tại của máy và kiểm tra thêm khi đăng nhập. Máy phải bật, có mạng và đăng nhập đúng người dùng Windows. Nếu bỏ lỡ hôm qua, lần chạy bù lấy dữ liệu hiện tại. Không thể tạo lại trạng thái của những ngày máy tắt. Khi đã có bản hôm nay, tác vụ bỏ qua, kể cả lúc 20 giờ. Khi lỗi, Windows thử lại tối đa 3 lần cách nhau 30 phút.

Chạy trong PowerShell để kiểm tra lịch, xem 7 tệp mới nhất và nhật ký. Kết quả tác vụ bằng 0 cũng có thể là lần bỏ qua hợp lệ, nên luôn xem ngày của tệp.

~~~powershell
$name = 'MiHi TOEIC - Daily Neon Backup'
$root = Join-Path $env:LOCALAPPDATA 'MiHi-TOEIC'
Get-ScheduledTaskInfo -TaskName $name | Select-Object LastRunTime, LastTaskResult, NextRunTime
Get-ChildItem "$root\backups\mihi-*.json.gz" | Sort-Object Name -Descending | Select-Object -First 7 Name, Length, LastWriteTime
Get-Content "$root\status.log" -Tail 10
~~~

- **Chạy thủ công** từ thư mục dự án bằng `powershell.exe -NoProfile -File .\scripts\daily-backup.ps1`. [Tác vụ Windows](scripts/daily-backup.ps1) gọi [công cụ sao lưu](scripts/backup-offsite.js) để đọc Neon qua TLS, thử phục hồi bằng PGlite và đếm số dòng từng bảng trước khi giữ lại bản mới nhất của 7 ngày có sao lưu.
- **Phân biệt hai nơi lưu.** Máy chủ còn tạo bản riêng ở `MIHI_STATE_DIR/backups`. Tệp trên ổ tạm của Render có thể mất sau khi triển khai lại. Nếu cần bản ngay trước khi nâng cấp, vào **Quản trị → Sao lưu → Tạo và kiểm tra bản sao → Tải bản đã kiểm tra** rồi lưu ở nơi riêng.
- **Phạm vi.** Bản nén có hồ sơ, mật khẩu đã băm, lịch sử và tiến độ trong `mihi_users`, bài dở, sổ tay, chỉnh sửa đề, khóa VAPID và thiết bị. Không có phiên đăng nhập, OTP, mã dự phòng, biến môi trường hay kho đề gốc dạng tệp. Giữ mã nguồn, kho đề và cấu hình dịch vụ riêng. Tệp gzip **chưa mã hóa**, không chia sẻ hoặc đưa lên Git.
- **Nếu đổi máy hoặc đổi mật khẩu Neon**, cần tạo lại `neon.dpapi` cho đúng người dùng Windows. Sao chép dự án không mang theo lịch, thông tin kết nối hoặc các bản sao. Kiểm tra đường dẫn Node.js trong script. Nếu chuyển thư mục dự án, sửa đường dẫn trong Actions của tác vụ hiện có.

### Cài lại lịch trên máy Windows mới

Dùng Windows PowerShell trong thư mục dự án sau khi chạy `npm ci`. Lấy chuỗi kết nối PostgreSQL trực tiếp qua TLS của đúng nhánh từ Neon, ưu tiên tài khoản chỉ có quyền đọc các bảng cần sao lưu. Nhập vào lời nhắc ẩn bên dưới. Không dán vào dòng lệnh, README hoặc tin nhắn. Đoạn này chỉ tạo cấu hình khi chưa có tệp.

~~~powershell
$root = Join-Path $env:LOCALAPPDATA 'MiHi-TOEIC'
New-Item -ItemType Directory -Path $root -Force | Out-Null
$file = Join-Path $root 'neon.dpapi'
if (Test-Path $file) { throw 'Đã có cấu hình. Kiểm tra trước khi thay thế.' }
Read-Host 'Kết nối Neon' -AsSecureString | ConvertFrom-SecureString | Set-Content -LiteralPath $file -Encoding ASCII -NoNewline
powershell.exe -NoProfile -File .\scripts\daily-backup.ps1
if ($LASTEXITCODE -ne 0) { throw 'Cần kiểm tra lại kết nối và nhật ký.' }
powershell.exe -NoProfile -File .\scripts\daily-backup.ps1 -Install
~~~

### Thử khôi phục khi có sự cố

Dừng các thay đổi dữ liệu nếu đang có sự cố. Giữ nguyên bản gốc và chọn bản sao **trước thời điểm lỗi**. Ví dụ dưới đây mặc định lấy tệp mới nhất và chỉ tạo PostgreSQL cục bộ trong một thư mục mới. Có thể thay `$copy` bằng `Get-Item` với đường dẫn tệp cụ thể.

~~~powershell
$copy = Get-ChildItem "$env:LOCALAPPDATA\MiHi-TOEIC\backups\mihi-*.json.gz" | Sort-Object Name -Descending | Select-Object -First 1
if (!$copy) { throw 'Không tìm thấy bản sao.' }
New-Item -ItemType Directory -Path .state -Force | Out-Null
$target = '.state\restore-' + (Get-Date -Format yyyyMMdd-HHmmss)
node scripts/restore-backup.js $copy.FullName $target
~~~

Lệnh thành công in `Restored` kèm thời gian UTC. [Công cụ phục hồi](scripts/restore-backup.js) không ghi vào Neon. Trước khi chạy web với bản phục hồi, dùng môi trường thử cô lập, kiểm tra cả `.env` và biến hệ thống, bỏ `DATABASE_URL`, tắt kết nối gửi thông báo ra ngoài và đặt `MIHI_STATE_DIR` thành đường dẫn tuyệt đối của thư mục vừa tạo. Đối chiếu tài khoản, lịch sử, bài dở và sổ tay. Muốn chuyển lại lên website thật cần bước nhập vào PostgreSQL trống và kiểm tra riêng trước khi đổi kết nối Render. Xem [quy trình khôi phục](ADMIN.md#sao-lưu-và-khôi-phục).

### Khi cập nhật website

1. Chạy `git status --short` và `git log -1 --oneline`. Nếu đang có thay đổi cục bộ, lưu lại trước khi đồng bộ với GitHub. Tạo bản sao ngoài Render trước mọi thay đổi dữ liệu.
2. Kiểm tra `.env` và biến môi trường trước khi chạy thử. Để thử độc lập trên máy, bỏ `DATABASE_URL` và dùng một `MIHI_STATE_DIR` riêng. Khi thêm lớp Tailwind, chạy `npm run build:css` và đưa cả `public/utilities.css` vào commit. Chạy `npm test`.
3. Xem lại `git diff`, chọn đúng tệp, commit và đẩy lên `main` khi sẵn sàng phát hành. Kiểm tra commit ở Render → Events. Nếu chưa tự triển khai, dùng Manual Deploy sau khi xác nhận đúng commit. Lịch Windows không cần triển khai Render.
4. Kiểm tra `/api/health` trả về `status: ok` và Logs có `PostgreSQL connected`. Đăng nhập tài khoản thử, mở lại bài đang làm, nộp bài và kiểm tra lịch sử, sổ tay. Nếu thấy thiếu tài khoản, kiểm tra nhánh Neon và kết nối trước khi nhập lại bất kỳ dữ liệu nào.
5. Ghi vào README ngày cập nhật, tính năng, commit đã triển khai, cấu hình mới, kết quả kiểm thử và phần còn phải làm. Chỉ ghi tên biến, tuyệt đối không ghi giá trị bí mật.

**Giới hạn khi dùng gói miễn phí.** Render ngủ có thể làm chậm lần truy cập đầu hoặc bỏ lỡ nhắc học. Lịch sao lưu Windows đọc trực tiếp Neon nên không cần Render thức. Đặt `MIHI_TUTOR_MODE=free` để loại OpenAI khỏi danh sách dự phòng. Vẫn cần theo dõi hạn mức ở Neon, Render, Resend, Gemini và Groq. Ứng dụng không tự kiểm soát hóa đơn của nhà cung cấp.

## Chạy trên máy

Dùng Node.js 22 trở lên và npm. Chạy các lệnh sau ở thư mục chứa `package.json`.

```sh
npm ci
npm test
npm start
```

Mở [http://localhost:3000](http://localhost:3000) hoặc đặt biến `PORT` để chọn cổng khác. Trên Windows có thể dùng `npm.cmd` trong PowerShell. Kiểm thử API chạy với tài khoản giả và thư mục tạm riêng.

## Học và thi

| Nội dung | Cách tính kết quả |
| --- | --- |
| 21 Full Test, mỗi đề 200 câu trong 120 phút | 100 câu Listening và 100 câu Reading |
| 20 Mini Test, mỗi đề 100 câu trong 60 phút | Tính riêng tỷ lệ đúng của Listening và Reading theo số câu thực tế của đề |
| 226 bài luyện Part 1–7 và 196 bài ngữ pháp | Tỷ lệ đúng trên tổng số câu, bao gồm câu bỏ qua |

Full Test và Mini Test dùng bảng quy đổi **ước tính** của ứng dụng. Mỗi kỹ năng có thang 5–495 điểm. Làm đúng 100/100 câu Mini Test được 990 điểm. Ví dụ, Mini Test 1 có 49 câu nghe và 51 câu đọc. Ứng dụng quy đổi riêng từng tỷ lệ về số câu đúng trên 100 rồi tra bảng. Kết quả đã lưu trước khi sửa vẫn được giữ nguyên.

- Chế độ thi thử đếm ngược theo thời lượng trên danh mục. Chế độ luyện tập đếm thời gian đã học và cho xem lời giải ngay.
- Khi đang nghe, có thể chọn đáp án và đánh dấu câu mà không phát lại âm thanh. Dùng A–D để chọn, phím mũi tên trái và phải để chuyển câu.
- Với 33 câu ngữ pháp chỉ có một đáp án mẫu, nhập câu trả lời bằng bàn phím. Hệ thống bỏ qua khác biệt về chữ hoa, khoảng trắng thừa và dấu chấm, chấm than, chấm hỏi cuối câu. Câu khác cách diễn đạt có thể bị chấm sai dù cùng nghĩa.
- Nếu nộp bài gặp lỗi mạng, kiểm tra trạng thái lưu dưới tên đề. Khi hết giờ, đáp án được khóa và có thể nộp lại.
- Flashcard hỗ trợ lật thẻ bằng Space hoặc F, đánh dấu bằng 1 và 2, nghe lại bằng R. Quiz hỗ trợ chuyển câu bằng phím mũi tên.
- Chuỗi ngày học tính theo giờ Việt Nam. Mục tiêu là 15 phút mỗi ngày trong 14 ngày đầu, 30 phút từ ngày 15 đến 28 và 60 phút từ ngày 29.

## Flashcard và thông báo

Thẻ đã thuộc, chưa thuộc và cờ đánh dấu được lưu theo bộ thẻ. Khi hai thiết bị thay đổi cùng một bộ thẻ, bản có thời điểm cập nhật mới hơn được ưu tiên.

Web Push lưu giờ nhắc theo thiết bị và tài khoản, dùng giờ Việt Nam. Các thiết bị đăng ký trước bản cập nhật cần mở lại web khi đã đăng nhập để liên kết với tài khoản. Nút gửi thử chỉ gửi đến thiết bị hiện tại. Khi đăng xuất, trình duyệt yêu cầu máy chủ bỏ liên kết thiết bị. Máy chủ cần chạy vào giờ đã chọn. Tác vụ định kỳ bên ngoài có thể gọi `/api/push/cron` mỗi phút. Tham số `force` và `type` yêu cầu phiên của tài khoản chủ.

### Giai đoạn 9 · Telegram cho từng học viên

Trong **Cài đặt → Nhắc học**, thông báo trình duyệt có lịch riêng theo thiết bị. Để dùng Telegram, chọn **Liên kết Telegram → Mở bot Telegram → Start**, nhập 6 số từ chat riêng vào website. Liên kết hết hạn sau 10 phút, tạo mới sẽ thay thế mã cũ. Sau 5 lần nhập sai phải tạo lại. Mỗi tài khoản gắn với một chat riêng và ngược lại. Chọn **Gửi thử** sau khi liên kết.

- Theo giờ Việt Nam, mặc định 08:00 nhắc học và ôn từ đến hạn, 20:00 nhắc nếu chưa giữ chuỗi, 21:00 nhắc nếu chưa đạt số phút trong lộ trình. Có thể đổi giờ hoặc tắt từng mục. Mục tiêu giữ chuỗi và số phút trong lộ trình được tính riêng.
- Bot gộp các mục cùng đến hạn, giới hạn nhắc tự động trong 30 phút và cho phép chủ động hoãn 15 hoặc 30 phút trong ngày. Nhắc sáng chỉ gửi trước 12 giờ. Khi đã đủ thời gian và hết từ cần ôn, bot bỏ qua lời nhắc.
- Gõ từ tiếng Anh để tra cứu, dùng `/random`, `/time`, `/streak`, `/help`. Lệnh `/stop` tắt nhắc hằng ngày. Báo cáo tuần bật riêng trong **Báo cáo tuần**. Lệnh `/unlink` hoặc nút **Ngắt liên kết** dừng cả hai kênh Telegram và giữ nguyên tiến độ.

**Triển khai trên Render Free**

1. Kiểm tra bản sao gần nhất. Với token từng xuất hiện trong ảnh, cấp lại token cho cùng bot qua [BotFather](https://t.me/BotFather). Đặt `TELEGRAM_BOT_TOKEN` trong Environment của dịch vụ. Không đưa token vào Git hoặc chat.
2. Đặt `TELEGRAM_WEBHOOK_SECRET` là chuỗi ngẫu nhiên riêng dài 32–256 ký tự gồm chữ cái ASCII, số, dấu gạch dưới hoặc gạch ngang. Đặt `TELEGRAM_REGISTER_WEBHOOK=1` trên duy nhất dịch vụ chính. Khi khởi động trên Render, máy chủ đăng ký [webhook](https://core.telegram.org/bots/api#setwebhook) tại `https://toeic.minhhieu04.com/api/telegram/webhook`, giữ các cập nhật chờ xử lý. Nếu đăng ký thất bại, liên kết mới sẽ bị khóa. Sửa cấu hình và khởi động lại.
3. Giữ `TELEGRAM_CHAT_ID` cũ nếu đó là chat riêng của tài khoản chủ hieumihi04. Khi chưa có hàng tương ứng, ứng dụng nhập cấu hình cũ nếu có. Sau khi ngắt liên kết, khởi động lại không tự kết nối lại. Học viên tự liên kết, không dùng Chat ID chung.
4. Sau khi triển khai, kiểm tra log `Telegram webhook ready`, thử `/help`, liên kết tài khoản thử, kiểm tra `/time`, **Gửi thử** và hoãn nhắc. Kiểm tra bot trong giao diện chủ chỉ xác thực token.
5. Bộ lập lịch chạy mỗi phút khi máy chủ hoạt động. [Render Free](https://render.com/docs/free) có thể ngủ khiến tin đến muộn hoặc qua khung giờ. Nếu có tác vụ ngoài, đặt `TELEGRAM_CRON_SECRET` độc lập theo cùng quy tắc với webhook, gọi `POST /api/telegram/cron` với header `Authorization: Bearer <secret>`. Không truyền khóa trên URL. Không cần đăng ký dịch vụ trả phí.

PostgreSQL lưu liên kết, lịch và trạng thái gửi trong `mihi_telegram`. Bản sao định dạng 3 bao gồm bảng này và vẫn đọc được bản 1, 2. Mã liên kết chờ xác nhận trong `mihi_telegram_links` không được sao lưu. Cập nhật cả mã trên máy sao lưu trước khi triển khai. Khi chưa nâng cấp Neon, tác vụ ngoài máy chủ vẫn đọc được lược đồ cũ.

## Dashboard và gia sư TOEIC

Dashboard tính 2 XP mỗi phút học, 1 XP mỗi câu đúng, 25 XP mỗi huy hiệu và 50 XP mỗi Mini hoặc Full Test ở chế độ thi khi trả lời đủ câu. Mỗi 500 XP tăng một cấp. Hạng tuần tính theo thời gian học từ thứ Hai theo giờ Việt Nam. Kết quả cũ thiếu thống kê từng Part không được tính vào thành tích làm bài.

Nhiệm vụ học theo thời lượng và các Part trong lộ trình cá nhân, kèm mục tiêu đúng 5 câu mỗi ngày. Nộp bài để cập nhật số câu đã làm.

Đặt GEMINI_API_KEY và GROQ_API_KEY trong tệp .env tại thư mục gốc rồi chạy npm.cmd start với Node.js 22+. Máy chủ ưu tiên Gemini (GEMINI_MODEL mặc định gemini-3.1-flash-lite), chuyển sang Groq (GROQ_MODEL mặc định openai/gpt-oss-20b) khi hết hạn mức hoặc gặp sự cố kết nối. Chỉ dùng dịch vụ đã có khóa. Đặt MIHI_TUTOR_MODE=free để tắt hẳn OpenAI kể cả khi thiếu cả hai khóa. Nếu không đặt chế độ này và không có hai khóa trên, máy chủ có thể dùng OPENAI_API_KEY như trước. Kiểm tra gói miễn phí và hạn mức trên từng tài khoản. Không đưa khóa vào Git hoặc public.

Gửi AI chuyển câu hỏi, tối đa 6 tin gần nhất và nội dung bài liên quan tới dịch vụ chính và có thể tới dịch vụ dự phòng. Tránh nhập thông tin cá nhân. Nút thử kết nối chỉ gửi câu mẫu. Giới hạn 30 lượt mỗi tài khoản mỗi giờ trên từng tiến trình. Tra cứu tại máy vẫn hoạt động khi mất kết nối.

Tài khoản chủ có thể vào **Cài đặt → Học tập → Thử AI với câu mẫu**. Mỗi lần bấm dùng một lượt hỏi với câu mẫu cố định và giới hạn kết quả 16 token. Kiểm tra này có thể phát sinh phí.

## Tiếp tục bài đang làm

Khi đăng nhập, trang chủ hiển thị **Bài đang làm**. Chọn **Tiếp tục làm bài** để khôi phục đáp án, cờ, câu đang xem, chế độ và đồng hồ. Có thể giữ nhiều lượt làm. **Bỏ bài** yêu cầu xác nhận và không tạo lịch sử. Khi nộp thành công, bài rời khỏi danh sách.

- **Đã lưu trên máy** nghĩa là trình duyệt giữ bản tạm. **Đã lưu** nghĩa là máy chủ đã nhận. Nếu chưa đồng bộ, hãy dùng lại cùng tài khoản trên cùng trình duyệt và giữ dữ liệu trang web. Cần kết nối máy chủ để tải đề. Tránh mở cùng lượt làm trên nhiều tab.
- Đồng hồ thi vẫn chạy khi đóng trang. Nếu quá giờ, bấm **Nộp bài đã hết giờ** để mở lại và gửi đáp án đã khóa. Bài luyện tập và bài mô phỏng đã nhấn tạm dừng sẽ loại trừ thời gian rời trang.
- Máy chủ lưu bài trong `mihi_drafts`. Khi kết thúc, máy chủ xóa nội dung và giữ mã lượt làm để bỏ qua lần lưu đến muộn.

## Khôi phục mật khẩu

Khi còn đăng nhập, vào **Cài đặt → Bảo mật** và nhập mật khẩu hiện tại để tạo mã dự phòng. Hãy lưu mã ở nơi riêng tư ngay khi tạo. Máy chủ chỉ lưu giá trị băm trong `mihi_backup_codes`. Mỗi mã chỉ dùng được một lần và bị vô hiệu khi tạo mã mới hoặc đổi mật khẩu. Muốn khôi phục, vào **Đăng nhập → Quên mật khẩu? → Mã dự phòng** rồi nhập mã và mật khẩu mới. Cách này hoạt động khi chưa cấu hình email.

Nếu đã bật gửi thư, vào **Đăng nhập → Quên mật khẩu? → Email** và nhập email đã đăng ký. Nhận mã OTP 6 số có hiệu lực 10 phút. Nhập đúng mã trên website sẽ mở bước đặt mật khẩu mới. Mã dùng một lần, tối đa 5 lần nhập sai. Có thể gửi mã mới sau một phút. Đổi thành công sẽ đăng xuất tất cả phiên của tài khoản đó và giữ nguyên tiến độ. Tài khoản chỉ dùng Google tiếp tục đăng nhập qua Google.

Để bật gửi thư qua Resend, đặt ba biến môi trường sau trên máy chủ rồi khởi động lại. Không đưa khóa vào mã nguồn hoặc Git.

| Biến | Nội dung |
| --- | --- |
| `RESEND_API_KEY` | Khóa gửi email của Resend |
| `MIHI_MAIL_FROM` | Địa chỉ người gửi đã xác minh |
| `MIHI_PUBLIC_URL` | `https://toeic.minhhieu04.com` trên Render hoặc `http://localhost:3000` để thử trên máy |

Nếu chưa xác minh tên miền, có thể dùng `MiHi TOEIC <onboarding@resend.dev>` làm `MIHI_MAIL_FROM` và đặt `MIHI_RESEND_TEST_EMAIL` đúng bằng email tài khoản Resend. Ứng dụng chỉ gửi đến địa chỉ này khi dùng tên miền thử. Khi triển khai cho học viên, hãy đổi sang địa chỉ thuộc tên miền đã xác minh, đặt `MIHI_PUBLIC_URL` thành địa chỉ HTTPS của website và khởi động lại máy chủ.

Khi chưa có dịch vụ gửi thư hoặc tài khoản chưa có email, chủ máy có thể tạo liên kết cục bộ cho tài khoản dùng mật khẩu. Chỉ dùng cách này với PGlite trên máy của mình. Dừng máy chủ, chạy `node scripts/local-recovery.js TEN_DANG_NHAP` trong thư mục dự án, sau đó chạy `npm start` và mở liên kết vừa in trên máy đó. Giữ riêng liên kết. Tạo liên kết không tự thay đổi mật khẩu. Không chạy hai tiến trình truy cập cùng thư mục PGlite.

## Lộ trình học và phân tích từng Part

Mở **Lộ trình học** trên trang chủ hoặc từ Dashboard. Mốc 650 điểm và 30 phút mỗi ngày là gợi ý ban đầu. Chọn điểm mục tiêu theo bước 5 và thời lượng 15, 30, 45 hoặc 60 phút. Mục tiêu được lưu theo tài khoản và không ảnh hưởng đến quy tắc giữ chuỗi ngày học.

- Mỗi 15 phút tương ứng một bài gợi ý, với mục tiêu trả lời tối đa 10 câu trong Part đó. Số câu đã trả lời của cùng Part trong mọi bài nộp hôm nay đều được tính. Nút **Luyện ngay** mở đề luyện đầy đủ.
- Kế hoạch hôm nay dựa trên kết quả trước hôm nay để danh sách bài không thay đổi giữa buổi. Các ngày tiếp theo cập nhật theo kết quả mới. Bài chưa làm trong khoảng phân tích được ưu tiên.
- Biểu đồ xét các lần nộp có thống kê từng Part trong 30 ngày theo giờ Việt Nam, trong phạm vi 300 hoạt động gần nhất. Lịch sử cũ thiếu số liệu từng Part được giữ nguyên và không dùng để suy đoán. Bài luyện ngữ pháp riêng không thuộc 7 Part.
- Tỷ lệ đúng của từng Part bằng số câu đúng chia cho số đã trả lời. Câu bỏ trống hiển thị riêng. Cần ít nhất 5 câu đã trả lời để xếp ưu tiên. Các mục tiêu dưới 550, từ 550, từ 700 và từ 850 lần lượt dùng ngưỡng gợi ý 60%, 70%, 80% và 90%. Đây là quy tắc gợi ý học tập của ứng dụng. Điểm tham chiếu lấy từ lần thi thử Mini hoặc Full gần nhất trong khoảng phân tích đã trả lời đủ câu.
- Lịch hiển thị số câu và từ đến hạn từng ngày. Các mục quá hạn chuyển vào hôm nay. Với quiz từ vựng, sai sẽ hẹn lại sau 1 ngày. Mỗi lần ôn đúng từ đã đến hạn sẽ tăng khoảng cách lên 3, 7, 14, 30 ngày rồi đưa từ ra khỏi danh sách. Ôn đúng trước hạn giữ nguyên lịch. Có thể tự đánh dấu đã thuộc. Các từ cũ giữ ngày hẹn trước đó.

## Sổ tay câu sai

Mở **Sổ tay câu sai** từ trang chủ, lịch sử hoặc kết quả. Mỗi lần nộp bài có đăng nhập, hệ thống lưu các câu trả lời sai theo tài khoản, mã đề và số câu. Bỏ trống không tính là sai. Lịch sử JSON cũ chỉ có điểm tổng nên sổ tay bắt đầu từ các bài nộp sau khi nâng cấp.

- Lọc theo Part, chuyên đề ngữ pháp, câu đến hạn hoặc đã thuộc. Chọn **Lời giải** để xem lựa chọn sai gần nhất, đáp án, giải thích và audio nếu có.
- **Làm lại** một câu hoặc **Luyện lại** tối đa 20 câu mỗi lượt. Sau khi sai, lịch ôn bắt đầu từ ngày hôm sau. Mỗi lần ôn đúng tăng khoảng cách lên 3, 7, 14 rồi 30 ngày. Đúng 5 lần liên tiếp sẽ chuyển vào mục Đã thuộc. Có thể tự đánh dấu và mở lại câu bất cứ lúc nào. Trang chủ hiện số câu đến hạn khi đăng nhập.
- Lần nộp đề mới có đáp án sai sẽ đưa câu đó trở lại mục Cần ôn. Thống kê số lần sai chỉ tính các lần nộp đề.

## PostgreSQL và dữ liệu tài khoản

Mặc định dùng PGlite, bản PostgreSQL nhúng trên máy, tại `data/postgres/`. Biến môi trường `MIHI_STATE_DIR` thay đổi thư mục cha của `postgres/` và các tệp phục vụ thông báo. Chạy một máy chủ cho mỗi thư mục PGlite. Dừng bằng Ctrl+C trước khi sao lưu toàn bộ thư mục này.

Lần đầu tạo database cục bộ, ứng dụng tự nhập `users.json`, `sessions.json` và `user_progress_*.json` từ thư mục trạng thái. Việc nhập chạy trong một giao dịch, giữ nguyên JSON gốc và không lặp lại ở các lần khởi động sau. Các tệp JSON cũ không chứa thay đổi mới. Dữ liệu chính nằm trong `mihi_users`, `mihi_sessions`, `mihi_errors` và `mihi_reviews`. Bảng `mihi_imports` ghi nhận lần nhập cũ.

### Kết nối Render với PostgreSQL trên Neon

1. Trước khi thay đổi cấu hình hoặc triển khai, sao lưu dữ liệu trên máy chủ đang chạy ra nơi riêng. Dữ liệu trên máy cá nhân có thể khác dữ liệu trên Render. Tạm dừng ghi trong lúc chuyển đổi.
2. Đặt `DATABASE_URL` trong biến môi trường của dịch vụ, trỏ đến PostgreSQL riêng có quyền tạo bảng và kết nối theo cấu hình TLS của nhà cung cấp. Khi có biến này, máy chủ dùng `pg` và không tự chuyển về PGlite nếu kết nối lỗi.
3. Để nhập từ bản JSON cũ vào PostgreSQL trống, đặt bản sao các tệp ở `MIHI_STATE_DIR` và bật `MIHI_IMPORT_JSON=1` cho lần khởi động đầu. Bỏ biến nhập sau khi xác nhận tài khoản và lịch sử. Nếu đã dùng PGlite, cần di chuyển bản database hiện tại để giữ tiến độ mới. Chỉ đổi `DATABASE_URL` sẽ không chuyển các dữ liệu đó.
4. Từ giai đoạn 8, khóa Web Push và thiết bị nằm trong `mihi_push_config` và `mihi_devices`. Các tệp Push cũ chỉ dùng để nhập ban đầu. Từ giai đoạn 9, lịch Telegram nằm trong PostgreSQL. Dùng biến môi trường cho thông tin bot trên Render và duy trì bản sao ngoài máy chủ.
5. Kiểm tra đăng nhập, lịch sử, sổ tay, từ vựng và tiến độ sau khi khởi động lại. Duy trì bản sao lưu cho đến khi đối chiếu xong.

Không đưa dữ liệu cá nhân, bản sao lưu, token hoặc khóa riêng vào Git. Việc bỏ theo dõi tệp không xóa bản đã có trong lịch sử Git. Nếu khóa hoặc token từng bị lộ, hãy thay chúng. Google Sign-In đọc Client ID công khai từ `GOOGLE_CLIENT_ID` hoặc `data/google_auth_config.json`.

## Cấu trúc chính

- `server.js` phục vụ giao diện, API tài khoản, tiến độ và nộp bài.
- `lib/catalog.js` đọc danh mục lúc khởi động. Khởi động lại sau khi cập nhật `data/tests_summary.json` hoặc `data/practice_summary.json`. Nội dung lý thuyết được tải khi mở bài qua `/api/topic/:id`.
- `lib/choices.js`, `choice_parser.py` chuẩn hóa lựa chọn khi đọc và nhập đề. `lib/exams.js` phân loại câu và tính điểm. Với Mini Test hiện có, bộ phân loại dựa trên nhóm câu có audio và cấu trúc từng nhóm. Khi thêm định dạng mới, hãy kiểm tra lại ranh giới từng Part.
- `lib/storage.js` quản lý đường dẫn và ghi JSON qua tệp tạm. `telegram.js` và `push.js` vẫn hỗ trợ đọc cấu hình cũ để chuyển đổi.
- `public/app.js`, `public/library.js` và `public/exam-session.js` xử lý giao diện, danh mục và phiên thi. `public/study.js` dùng chung quy tắc tính chuỗi ngày học và so khớp đáp án với máy chủ.
- `test/` kiểm tra kho đề, API và hành vi giao diện mô phỏng. Bài kiểm tra điểm dùng khóa đáp án có sẵn trong dữ liệu.

### Giai đoạn 10 · Học trực tiếp trong Telegram

Đã triển khai trong mã nguồn, chưa kiểm thử trên bot thật hoặc triển khai Render ở bước này. Dùng tài khoản đã liên kết ở giai đoạn 9. Các lệnh /today, /plan, /weak dùng chung lộ trình trên web. /score lấy bài thi mới nhất, /progress hiển thị thời gian trên web và số câu luyện trong chat riêng. /settings mở trang cài đặt, /help liệt kê lệnh.

- /quiz gửi một câu Part 5 có bốn lựa chọn, /review lấy câu sai đến hạn đủ nội dung văn bản. Câu có hình, âm thanh hoặc nội dung quá dài tiếp tục làm trên web. Bấm A/B/C/D để chấm và nhận lời giải. Mỗi tài khoản có một lượt đang làm trong bảng mihi_telegram_quiz, hết hạn sau 15 phút, câu mới thay câu cũ. Nút cũ, bấm lặp hoặc tài khoản khác không ghi kết quả. Lượt tạm không nằm trong bản sao lưu.
- Câu /quiz trả lời sai vào sổ tay hiện có. /review cập nhật lịch ôn và nhiệm vụ ôn như trên web. Thống kê telegramStudy nằm trong progress và được sao lưu cùng tài khoản. Câu chat không được quy đổi thành điểm thi TOEIC hay số phút học.
- /vocab cố định 5 từ cho tài khoản trong ngày Việt Nam từ từ điển TOEIC có sẵn, lưu telegramVocab trong progress. Gõ một từ riêng để tra và nghe phát âm.
- /ai theo sau bởi câu hỏi tối đa 800 ký tự, chỉ gọi Gemini/Groq đã cấu hình. Tối đa 6 yêu cầu mỗi giờ trên mỗi tiến trình, dùng chung giới hạn ngày PostgreSQL với website. Không gọi OpenAI, không tự nâng gói. Nhà cung cấp hết hạn mức sẽ báo thử lại. Không gửi email, tên hay lịch sử tài khoản vào yêu cầu AI.

Mã chính ở lib/telegram-learning.js. Giao diện Cài đặt → Nhắc học có bảng lệnh dùng trên điện thoại, nền sáng và nền tối. Khi phát hành, thử các lệnh bằng tài khoản đã liên kết, bấm lặp câu trả lời và đối chiếu sổ tay web. Chưa phát sinh chi phí dịch vụ mới.

Kiểm tra giai đoạn 10 trên máy gồm 60/60 bài kiểm thử toàn dự án. Bài mới dùng đề thật và PostgreSQL mô phỏng trong bộ nhớ để kiểm tra cách ly tài khoản, giữ từ trong ngày, chấm sau khởi động lại, chống bấm lặp, đưa câu sai vào sổ tay và tăng lịch ôn khi trả lời đúng. Chưa gửi tin Telegram thật.

### Giai đoạn 11 · Thông báo thông minh

Nhắc sáng hiển thị tên học viên, mục tiêu TOEIC, chuỗi ngày học, điểm Mini/Full Test hoàn chỉnh gần nhất và ngày thi. Bài luyện thử, bài bỏ câu và lịch sử chưa có điểm phù hợp không được dùng làm điểm tham chiếu. Tài khoản chưa có dữ liệu nhận lời giải thích tương ứng.

Checklist lấy từ cùng bộ lập lộ trình trên web, gồm từ đến hạn, câu sai đến hạn và số câu từng Part còn cần luyện. Không áp dụng các con số minh họa từ mẫu. Part có tỷ lệ đúng thấp nhất được chọn trong các Part dưới ngưỡng mục tiêu, có ít nhất 5 câu trả lời trong 30 ngày. Khi chưa đủ dữ liệu, bot gợi ý tiếp tục luyện.

Các nút mở lộ trình, ôn từ và tiến độ. Hai nút hoãn 15/30 phút vẫn giữ mã dùng một lần, có hiệu lực trong ngày. Khi hoãn sang buổi tối, thông báo kiểm tra lại mục tiêu và thời gian học. Nhắc tối vẫn chỉ gửi khi chưa đủ thời gian tương ứng. Buổi sáng có câu sai đến hạn vẫn nhắc dù đã đủ phút học. Không sử dụng AI để soạn nhắc học, không bổ sung dịch vụ trả phí hoặc đổi cấu trúc dữ liệu.

Cài đặt → Nhắc học → Telegram có nút Xem trước lời nhắc buổi sáng, dùng dữ liệu người đang đăng nhập và không gửi tin. Mẫu xem trước luôn hiện để kiểm tra kể cả khi đã hoàn thành mục tiêu. Tin tự động tuân thủ giờ nhắc và điều kiện hoàn thành. Phần xem trước hỗ trợ nền sáng, tối và điện thoại. Mã ở lib/telegram-notifications.js, tích hợp qua lib/telegram-service.js. Giai đoạn này chưa triển khai Render hoặc gửi tin thật.

### Rà soát phát hành giai đoạn 9–11

Đã bổ sung chặn update_id Telegram lặp trong PostgreSQL, giữ dấu nhận 7 ngày, kể cả khi máy chủ khởi động lại. Bảng mihi_telegram_updates chỉ lưu mã cập nhật và hạn dọn, không lưu nội dung chat, không cần khôi phục từ bản sao. Máy chủ ghi nhận trước khi xử lý để hạn chế gửi trùng. Nếu tiến trình dừng giữa chừng, người dùng có thể cần gửi lại lệnh. Câu luyện dài được gửi nguyên văn trong giới hạn chat, lời giải dài chia nhiều tin, bỏ qua câu có hình, âm thanh hoặc bảng cần xem trên web. /score phân biệt bài luyện với Mini/Full Test. Không sửa kho đề hoặc tài khoản cũ.

Trước phát hành đã tạo bản sao Neon riêng trong thư mục .state/before-telegram-release và thử khôi phục. Bản sao chứa 4 tài khoản và 4 bài làm dở. Không đưa thư mục này, khóa bot hoặc tệp env vào Git. Đã chuẩn bị các biến Telegram trong Render bằng Save only, giữ nguyên dịch vụ Free và DATABASE_URL Neon hiện có. Kiểm tra phần cập nhật bên dưới để biết kết quả triển khai thực tế.

Kiểm thử trước phát hành giai đoạn 9–11 đạt 62/62 bài trên máy, gồm câu hỏi dài, lời giải chứa ký tự HTML, cập nhật Telegram lặp qua lần khởi động lại, liên kết riêng, hết hạn và sao lưu tương thích. Trạng thái triển khai sẽ được ghi sau khi kiểm tra máy chủ thật.

Bản phát hành đầu 59c3b5c đã lên Render Free. Kiểm tra máy chủ thật phát hiện đăng ký webhook lúc khởi động có thể thất bại. Đã thêm tối đa 3 lần thử cho thao tác đăng ký có thể lặp an toàn và mã lỗi không chứa khóa bí mật. Không tự thử lại thao tác gửi tin khi kết quả mạng chưa rõ.

### Kết quả kiểm tra Telegram trên máy chủ thật

Bản mã d8ad02b chạy Live trên dịch vụ mihi-toeic, Render Free. Log xác nhận PostgreSQL connected và Telegram webhook ready. Webhook chính thức là https://toeic.minhhieu04.com/api/telegram/webhook, không còn cập nhật tồn đọng lúc kiểm tra.

Đã gửi 10 lệnh /today, /review, /vocab, /score, /progress, /weak, /plan, /settings, /quiz và /ai qua webhook thật đến chat riêng của chủ bot. Cả 10 yêu cầu trả HTTP 200. Trong lần đổi phiên Render có một phản hồi 502, sau triển khai gọi lại cùng update_id đã thành công. Sau đó đã mở Telegram Web và đọc trực tiếp câu trắc nghiệm, từ vựng, tiến độ, lộ trình, mẫu thông báo và phản hồi AI. Telegram xác nhận gửi thành công một bản thông báo thông minh bằng dữ liệu thật, message_id 224. Đã cập nhật danh sách lệnh trong menu bot. Đã bấm đáp án đúng của câu /quiz sau khi triển khai lại để xác minh lượt đang làm được giữ trong PostgreSQL. Sau kiểm tra đã xóa riêng bộ đếm QA khi giá trị khớp đúng 1 câu/1 đúng, không đụng vào thống kê khác và không tạo lỗi sai hoặc điểm thi giả. Lệnh /vocab bổ sung danh sách từ trong ngày, /ai dùng một lượt hạn mức của tài khoản.

Đã đối chiếu với bản sao trước triển khai, giữ đủ 4 tài khoản với nội dung profile không đổi, 4 bài làm dở, số câu sai và lịch ôn không đổi. Dữ liệu mới chỉ gồm cấu hình liên kết Telegram, dấu xử lý lệnh, câu luyện chờ trả lời và các lượt học được yêu cầu thử. Giao diện thật khi chưa đăng nhập mở đúng hộp đăng nhập từ liên kết nhắc học. Chưa kiểm tra trực quan trang cài đặt đã đăng nhập bằng tài khoản chủ, vì tài khoản này chưa gắn email Google và không có phiên đăng nhập trong Chrome. Giao diện cài đặt đã được kiểm tra bằng DOM mô phỏng, gồm xem trước và thao tác liên kết.

Không bật gói trả phí, giữ nguyên DATABASE_URL Neon hiện có. Render Free vẫn có thể ngủ khi không có truy cập nên nhắc hẹn giờ có thể đến muộn. Token bot hiện có từng xuất hiện trong ảnh trước đây, cần chủ bot cấp lại qua BotFather khi thuận tiện rồi cập nhật TELEGRAM_BOT_TOKEN và triển khai lại. Không lưu token hoặc webhook secret trong Git.

Đọc trực tiếp Telegram Web sau lần thử đã phát hiện /ai hiển thị [object Object] do chưa lấy thuộc tính answer từ kết quả {answer, provider}. Đã sửa luồng này, thêm kiểm thử gọi provider giả trả đúng cấu trúc thật, kiểm tra nội dung dài, ký tự HTML và hạn mức ngày. Kết quả triển khai bản sửa sẽ được xác nhận ở cuối ghi chú.

Kết quả cuối cùng, commit chức năng d8ad02b đã chạy Live, PostgreSQL connected và Telegram webhook ready. Bộ kiểm thử cuối đạt 63/63. Đã đọc phản hồi AI thật giải thích since/for trong Telegram Web, không còn [object Object] ở câu trả lời mới. Một lượt AI báo lỗi tạm thời, thử câu ngắn tiếp theo thành công. Đã bấm D ở câu thử, bot trả Chính xác và Đáp án D cùng lời giải. Lượt này giữ được qua lần triển khai, xác minh lưu phiên trong PostgreSQL hoạt động. Đã đối chiếu lần cuối 4 hồ sơ tài khoản giữ nguyên, 4 bài làm dở, 0 câu sai và 0 lịch ôn như trước thử, và dọn riêng số liệu trắc nghiệm QA. Đã có thêm bản sao sau triển khai được thử khôi phục trong .state/after-telegram-release. Các thư mục .state được bỏ qua bởi Git. Cập nhật README sau cùng chỉ là tài liệu, không thay đổi mã chức năng đang chạy.

### Đồng bộ nền trang thông tin

Trang thong-tin.html dùng cùng lựa chọn mihi_theme_mode_v1 với trang chủ, mặc định sáng. Đã bỏ tự chọn nền theo hệ điều hành gây lệch màu. Các mục Quyền riêng tư, Điều khoản, Hỗ trợ giữ nguyên nội dung. Đồng bộ lại khi trở về trang hoặc đổi lựa chọn trong tab khác.

Commit 17b8611 đã triển khai Live trên Render Free. Đã kiểm tra trực tiếp website, bật tối từ trang chủ rồi mở Quyền riêng tư thấy nền tối, chuyển sáng rồi mở Điều khoản và Hỗ trợ thấy nền sáng. Tải lại vẫn giữ nền và đổi nền ở tab trang chủ cập nhật ngay tab thông tin. Đã đối chiếu body text trước và sau sửa, giữ nguyên nội dung. Bản ghi kiểm tra này chỉ cập nhật tài liệu.
