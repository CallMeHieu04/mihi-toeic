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
