# MiHi TOEIC 2026

**Thiết kế và phát triển bởi Minh Hiếu**

Ứng dụng luyện nghe, đọc, ngữ pháp và từ vựng TOEIC. Máy chủ dùng Node.js và Express. Giao diện dùng JavaScript và Tailwind CSS. Kho câu hỏi nằm trong dự án. Một số tệp âm thanh, hình ảnh, thư viện giao diện, dịch vụ từ điển và đăng nhập Google cần kết nối mạng.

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

Web Push lưu giờ nhắc theo thiết bị và tài khoản, dùng giờ Việt Nam. Các thiết bị đăng ký trước bản cập nhật cần mở lại web khi đã đăng nhập để liên kết với tài khoản. Nút gửi thử chỉ gửi đến thiết bị hiện tại. Khi đăng xuất, trình duyệt yêu cầu máy chủ bỏ liên kết thiết bị. Máy chủ cần chạy vào giờ đã chọn. Tác vụ định kỳ bên ngoài có thể gọi `/api/push/cron` mỗi phút. Tham số `force` và `type` yêu cầu phiên của tài khoản chủ, giống các chức năng quản lý Telegram.

Tại **Cài đặt → Nhắc học**, mỗi thiết bị có thể chọn giờ sáng và tối theo giờ Việt Nam. **Gửi thử** kiểm tra việc nhận thông báo. Chỉ tài khoản chủ có thêm phần Telegram. **Kiểm tra bot** xác thực token đã lưu mà không gửi tin nhắn. **Gửi thử** dùng Chat ID đã lưu. Chỉ nhập lại token hoặc Chat ID khi cần thay đổi. Biến môi trường `TELEGRAM_BOT_TOKEN` và `TELEGRAM_CHAT_ID` được ưu tiên nếu có. Khi tắt nhắc sáng Telegram, lời nhắc ôn từ sai tự động cũng tắt.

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
| `MIHI_PUBLIC_URL` | Địa chỉ gốc của ứng dụng, ví dụ `https://mihi-toeic.onrender.com` hoặc `http://localhost:3000` để thử trên máy |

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

### Kết nối PostgreSQL trên Render hoặc Supabase

1. Trước khi thay đổi cấu hình hoặc triển khai, sao lưu dữ liệu trên máy chủ đang chạy ra nơi riêng. Dữ liệu trên máy cá nhân có thể khác dữ liệu trên Render. Tạm dừng ghi trong lúc chuyển đổi.
2. Đặt `DATABASE_URL` trong biến môi trường của dịch vụ, trỏ đến PostgreSQL riêng có quyền tạo bảng và kết nối theo cấu hình TLS của nhà cung cấp. Khi có biến này, máy chủ dùng `pg` và không tự chuyển về PGlite nếu kết nối lỗi.
3. Để nhập từ bản JSON cũ vào PostgreSQL trống, đặt bản sao các tệp ở `MIHI_STATE_DIR` và bật `MIHI_IMPORT_JSON=1` cho lần khởi động đầu. Bỏ biến nhập sau khi xác nhận tài khoản và lịch sử. Nếu đã dùng PGlite, cần di chuyển bản database hiện tại để giữ tiến độ mới. Chỉ đổi `DATABASE_URL` sẽ không chuyển các dữ liệu đó.
4. Bật sao lưu database trên máy chủ. Giữ `MIHI_STATE_DIR` trên ổ bền vững riêng cho `telegram_config.json`, `push_subscriptions.json`, `vapid.json` và bản sao nhắc học của tài khoản chủ (`history.json`, `streak.json`, `study_time.json`, `wrong_vocab.json`). Không đặt trong `public/` hoặc gắn ổ đè lên kho đề.
5. Kiểm tra đăng nhập, lịch sử, sổ tay, từ vựng và tiến độ sau khi khởi động lại. Duy trì bản sao lưu cho đến khi đối chiếu xong.

Không đưa dữ liệu cá nhân, bản sao lưu, token hoặc khóa riêng vào Git. Việc bỏ theo dõi tệp không xóa bản đã có trong lịch sử Git. Nếu khóa hoặc token từng bị lộ, hãy thay chúng. Google Sign-In đọc Client ID công khai từ `GOOGLE_CLIENT_ID` hoặc `data/google_auth_config.json`.

## Cấu trúc chính

- `server.js` phục vụ giao diện, API tài khoản, tiến độ và nộp bài.
- `lib/catalog.js` đọc danh mục lúc khởi động. Khởi động lại sau khi cập nhật `data/tests_summary.json` hoặc `data/practice_summary.json`. Nội dung lý thuyết được tải khi mở bài qua `/api/topic/:id`.
- `lib/choices.js`, `choice_parser.py` chuẩn hóa lựa chọn khi đọc và nhập đề. `lib/exams.js` phân loại câu và tính điểm. Với Mini Test hiện có, bộ phân loại dựa trên nhóm câu có audio và cấu trúc từng nhóm. Khi thêm định dạng mới, hãy kiểm tra lại ranh giới từng Part.
- `lib/storage.js` quản lý đường dẫn và ghi JSON qua tệp tạm. `telegram.js` và `push.js` đọc dữ liệu nhắc học từ cùng thư mục.
- `public/app.js`, `public/library.js` và `public/exam-session.js` xử lý giao diện, danh mục và phiên thi. `public/study.js` dùng chung quy tắc tính chuỗi ngày học và so khớp đáp án với máy chủ.
- `test/` kiểm tra kho đề, API và hành vi giao diện mô phỏng. Bài kiểm tra điểm dùng khóa đáp án có sẵn trong dữ liệu.
