# Vận hành MiHi TOEIC

## Quản trị

Đăng nhập rồi mở menu tài khoản → Quản trị website hoặc /admin.html. Máy chủ xác nhận quyền trên từng yêu cầu. Lần đầu cập nhật, hệ thống gắn quyền vào tài khoản chủ hieumihi04 đã tồn tại. Trên máy chủ mới, đặt MIHI_ADMIN_ID bằng ID tài khoản được chọn rồi khởi động lại. Biến này ưu tiên hơn thiết lập ban đầu.

- Báo lỗi hiển thị các phản hồi mới nhất. Mở câu tương ứng, chỉnh và lưu trước khi đánh dấu đã xử lý.
- Kho đề hỗ trợ tạo đề Part 5 từ 1 đến 60 câu. Đề đã đăng nằm trong Luyện tập. Ẩn đề sẽ bỏ đề khỏi danh sách công khai, vẫn giữ đường dẫn để làm lại từ lịch sử.
- Các chỉnh sửa câu hỏi nằm trong database. Khôi phục bản gốc bỏ thay đổi của câu đó. Đổi đáp án ảnh hưởng lượt chấm sau này. Điểm đã lưu được giữ nguyên, phần xem lại sử dụng nội dung hiện hành.
- Tạm khóa tài khoản đăng xuất các thiết bị của tài khoản đó. Mở lại cho phép đăng nhập mới.
- Mặc định tối đa 100 yêu cầu AI mỗi ngày theo giờ Việt Nam và 30 lượt mỗi giờ. Mỗi yêu cầu mới được tính một lượt kể cả khi nhà cung cấp gặp lỗi. Lượt đọc bộ nhớ đệm được miễn. Hạn mức theo lượt không phải chi phí bằng tiền.

## Sao lưu và khôi phục

Khi chạy npm start, máy chủ kiểm tra sau 20 giây rồi mỗi giờ. Bản nén đã xác minh được lưu trong backups của MIHI_STATE_DIR, mặc định data/backups. Giữ bản gần nhất của 7 ngày có sao lưu. Trước khi công nhận bản mới, ứng dụng khôi phục vào PGlite tạm và kiểm tra số dòng của từng bảng. Có thể tạo bản thủ công trong Quản trị → Sao lưu.

Bản sao chứa hồ sơ, thông tin xác thực đã băm, tiến độ, nội dung quản trị và các bảng nghiệp vụ. Nó không chứa phiên đăng nhập, liên kết đặt lại mật khẩu, mã dự phòng, cấu hình dịch vụ hoặc kho đề gốc dạng tệp. Giữ riêng tệp cấu hình và kho đề gốc. Thư mục sao lưu cần ổ đĩa bền vững và quyền truy cập riêng. Bản sao cùng máy chủ không bảo vệ trước sự cố mất cả ổ đĩa.

Để phục hồi sang PGlite trong thư mục **chưa tồn tại**, chạy từ thư mục dự án và thay đường dẫn mẫu bằng bản đã chọn.

```powershell
node scripts/restore-backup.js "data/backups/<ten-ban-sao>.json.gz" ".state/restored"
```

Kiểm tra bản phục hồi trên cổng khác, dùng cùng phiên bản mã và dữ liệu đề. Đặt MIHI_STATE_DIR trỏ tới thư mục mới và bỏ DATABASE_URL trong môi trường kiểm tra để dùng PGlite. Tắt dịch vụ gửi tin khi kiểm tra. Giữ nguyên dữ liệu hiện tại cho đến khi xác nhận bản mới. Đăng nhập lại và tạo mã dự phòng mới sau khi chuyển đổi.

## Cài ứng dụng

Mở Cài đặt → Hồ sơ → Cài ứng dụng trên HTTPS hoặc localhost. Nếu trình duyệt không hiện hộp cài, dùng menu trình duyệt. Ứng dụng cần mạng để đăng nhập, tải đề và đồng bộ. Service worker chỉ lưu trang mất mạng và biểu tượng, không lưu phản hồi API cá nhân.

## Giai đoạn 8

- Thay đổi cơ sở dữ liệu chỉ thêm mihi_devices và mihi_push_config. Khi khởi tạo lần đầu, ứng dụng nhập khóa và các thiết bị có chủ tài khoản từ tệp cũ nếu còn. Trình duyệt có khóa cũ cần mở lại trang, đăng nhập và cho phép thông báo. Bộ nhớ đệm lịch nhắc dành cho một tiến trình Render. Máy chủ ngủ có thể bỏ lỡ lịch.
- Từ Quản trị → Sao lưu, chọn Tạo và kiểm tra bản sao rồi Tải bản đã kiểm tra. Giữ tệp riêng ngoài máy chủ trên ổ đĩa được bảo vệ. Tệp định dạng 2 chứa cả khóa VAPID và thiết bị. Công cụ phục hồi vẫn đọc bản định dạng 1. Nén gzip không mã hóa. Tải xuống là thao tác thủ công, độc lập với việc tạo bản tự động trong máy chủ.
- Chạy npm run build:css khi thêm lớp Tailwind. Commit public/utilities.css cùng mã nguồn để Render không cần tải trình biên dịch trong lúc phục vụ.
- Giới hạn yêu cầu chạy trong bộ nhớ mỗi tiến trình. Khi RENDER=true ứng dụng tin một chặng proxy gần nhất. Kiểm tra lại số chặng khi thay đổi hạ tầng.
- Hỗ trợ tài khoản qua mihi@minhhieu04.com. Xác minh chủ tài khoản trước khi xử lý yêu cầu xóa, bao gồm việc quản lý các bản sao lưu.

## Sao lưu ngoài Render trên Windows

Tác vụ `MiHi TOEIC - Daily Neon Backup` chạy lúc 20 giờ theo đồng hồ máy và kiểm tra khi đăng nhập. Máy cần bật, có mạng, đăng nhập đúng tài khoản và giữ nguyên đường dẫn dự án cùng Node.js. Nếu hôm qua thiếu bản sao, lần đăng nhập trước 20 giờ sẽ lấy dữ liệu hiện tại cho hôm nay. Mỗi ngày chỉ tạo một bản. Khi lỗi, Windows thử lại tối đa 3 lần, cách nhau 30 phút.

Xem tệp ở `%LOCALAPPDATA%\MiHi-TOEIC\backups` và kết quả ở `status.log` trong thư mục cha. Lần bỏ qua vì đã có bản sao không ghi thêm nhật ký. Windows DPAPI bảo vệ kết nối trong `neon.dpapi`. Tệp gzip chứa dữ liệu riêng và khóa VAPID, cần bảo vệ riêng. Không đưa vào Git.

Chạy `scripts\daily-backup.ps1` để kiểm tra thủ công trên máy đã cấu hình. Tham số `-Install` đăng ký lịch khi chưa có tác vụ. Công cụ đọc Neon trong giao dịch chỉ đọc, thử khôi phục vào PGlite trong bộ nhớ rồi giữ 7 ngày có bản sao gần nhất. Trên máy khác có thể chạy `node scripts/backup-offsite.js` với DATABASE_URL qua TLS và MIHI_BACKUP_DIR dành riêng cho cơ sở dữ liệu này. Không ghi chuỗi kết nối vào tham số dòng lệnh.

## Telegram cho học viên

Xem [hướng dẫn giai đoạn 9](README.md) trước khi cập nhật Render. Chỉ bật TELEGRAM_REGISTER_WEBHOOK=1 trên dịch vụ chính. Khi thay token, cập nhật biến môi trường rồi kiểm tra log Telegram webhook ready và lệnh /help trong chat riêng. Nút kiểm tra bot chỉ kiểm tra token. Không yêu cầu học viên gửi mã liên kết hoặc Chat ID cho quản trị viên.
