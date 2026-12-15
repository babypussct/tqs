# SmartAI Quốc Chiến • Kế hoạch chiến thuật P0–P2 ngày 15/12/2026

Phạm vi local của new_heg_mode. Kế thừa [rà soát 82 tên bài](SMARTAI_DECK_REVIEW.md). [Ledger tích lũy](SMARTAI_HORIZON_LEDGER.csv) ghi 12 đường dẫn từ ZIP V2, trong đó 8 tệp thay đổi ở đợt này. Hai tệp mới của đợt này là horizon.lua và skills/hs__liegong.lua. Giữ nguyên luật và pin.

## P0 • Quyết định trong lượt

- Trượng Bát dùng cardFilter, viewAs và chi phí chuyển hóa hiện có của spear_skill&. Khi ô vũ khí trống và chưa có phương án Sát, xét tối đa bốn nguyên liệu ít giá trị và tám mô phỏng. Không tiêu Đào hoặc Sát, giữ Thiểm và Tửu khi HP không quá hai. Sau khi lắp, PlayCard phải tìm lại cặp lá qua giao diện kỹ năng. Không đổi phản hồi Sát bắt buộc.
- Phương Thiên dùng #sa__halberd_active. Cân nguy cơ Thiểm theo số lá tay, khả năng cứu và giá trị những mục tiêu đã chọn. Chỉ mở rộng sang địch còn một hoặc hai lá nếu có một địch gốc xác định và lợi ích dương. Tránh Bát Quái. Đọc lại mục tiêu được phép sau mỗi lần chọn rồi hoàn tác.
- So đổi vũ khí với chi phí mất vũ khí đang lắp. Giữ các đề nghị đổi có giá trị độc lập từ −60 để xét riêng, không đưa vào lịch dùng bài chung. So cơ hội dùng Thư Hùng hoặc Phi Long trước khi đổi Liên Nỏ. Sau lần Sát đầu, xét lại tối đa sáu đòn được mở nhờ Liên Nỏ. Bỏ giới hạn lượt hoặc tầm chỉ trong bản dự báo. Không đưa cờ dự báo vào trả lời.
- Khi HP còn một, ưu tiên Đào trong các đề nghị vật lý thông thường. Giữ ưu tiên cho Tư Mệnh Bút và phương án thắng bằng trang bị có điểm cao. Cho phép chuẩn bị Sát, mở tầm và phòng thủ, tránh sắp xếp lại các hành động độc lập ít cấp thiết.

## P1 • Quan hệ phe và kỹ năng

- Dùng tín hiệu kỹ năng đang có hiệu lực từ cả hai tướng, bỏ qua kỹ năng ẩn trong ước lượng. Xét Phản Quỹ, Gian Hùng, Cấp Cứu, Liệt Cung, Long Đảm, Thanh Quốc, Bào Hao và Kiêu Cơ. Chỉ dùng số lá của người khác và trang bị công khai.
- hs__liegong do tqsvn/skills/hs__liegong.lua đăng ký qua Registry.choice, trước xử lý lựa chọn chung trong AskForChoice. Prompt #hs__liegong-invoke::id của TargetSpecified, hegemony/pkg/standard/skills/liegong.lua tại pin e8d93acd34a357f96b0105aef7d661708c211626, blob 2e3a8c8333864a8a6fa52766bc46af73df4738f1. Chọn trong phương án được phép, ưu tiên khóa Thiểm khi cần bảo vệ đòn hoặc gặp giới hạn sát thương. Trả nil nếu prompt khác.
- Xét lợi ích Lục Kiếm khi mở được tầm cho đồng đội cùng phe và đánh giá cơ hội cứu địch theo số bài tay công khai, Cấp Cứu, phe và người đang hành động. Tính cả khiên và Tửu trong đánh giá mục tiêu.

## P2 • Hai vòng ghế

horizon.lua duyệt từ ghế kế tiếp qua hai vòng, bỏ ghế chết và bị loại tạm. So mức tổn thất dự kiến trước và sau từng phương án phát triển. Tiêu hao dự trữ phản hồi trong mô phỏng, giảm trọng số vòng hai còn 0,45. Xét áp lực từ phe địch, tầm đánh, phòng cụ, ngựa, Lạc Bất Tư Thục và Binh Lương Thốn Đoạn. Điều chỉnh hỗ trợ khi còn tối đa bốn người và phòng thủ khi ít đồng minh. Mỗi yêu cầu tính lại từ bàn thật, không lưu bài giả định.

Các trọng số là ước lượng thiết kế. Phạm vi gồm những phối hợp đã nêu, không bao phủ mọi cặp tướng, không dự báo chính xác bài ẩn hoặc mọi nhánh phản ứng. Hai vòng là dự báo tài nguyên và sát thương, không mô phỏng từng lá của tất cả người chơi. Chưa đánh giá sức mạnh qua đấu trận hay triển khai production.

## Kiểm tra và khôi phục

Các ca trong game/web/scripts/smart-ai-response.test.ts dựng từng trạng thái trước và sau hành động, gọi makeReply và kiểm tra kết quả. Trạng thái giữa các yêu cầu do fixture cập nhật. Kiểm tra chuyển hóa, đổi vũ khí nhiều bước, lựa chọn Liệt Cung, rủi ro Phương Thiên, giữ bài hồi phục, cứu viện và tầm đồng minh.

Bản kiểm tra ghép tệp từ ledger vào ZIP V2 lưu cục bộ. Để trở về V2 trong staging, phục hồi các tệp replace từ ZIP đúng hash và loại các tệp add của ledger, tái tạo manifest và đối chiếu trước khi dùng. Không thay dữ liệu phòng hoặc cấu hình native.
