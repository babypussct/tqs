# Suchao — định giá hồi phục và phản kích (candidate)

## 15/12/2026 — Đóng phần logic

Điểm hấp hối kết hợp lợi ích kết liễu và trường hợp được cứu. Trọng số hỗ trợ bằng số bài công khai của mục tiêu (tối đa 4) cộng tối đa 3 mỗi đồng đội đã lộ cùng phe còn hoạt động, chia 12, chặn ở 0,75. Không suy đoán phe ẩn hay ghép các ghế wild. Điểm khi cứu dùng chi phí tài nguyên 18 theo thái độ phe và trừ nguy cơ phản kích. Đây là tham số heuristic chưa hiệu chỉnh. isEnemy đã loại counterweight. Với request tùy chọn, factory dùng 0 làm ngưỡng bỏ qua. Không khẳng định tỷ lệ thắng. Ledger ghi nối tiếp hai delta, hoàn tác theo thứ tự ngược. Không chạy thực nghiệm theo yêu cầu.


## 14/12/2026 — ticket chiến thuật sau migration M3a.4

Chỉ sửa `ol_heg__suchao.lua` và MD5 tương ứng trong runtime manifest. Với địch đã xác định, AI mô phỏng damage và hồi 1 HP nếu còn sống, trừ rủi ro Sát phản kích theo số bài công khai (giới hạn 6) và HP/giáp của chính AI. Giữ điểm ưu tiên sát thương có thể dẫn tới hấp hối, không giả định chắc chắn hạ gục. Từ chối đồng đội/đối tượng không xác định là địch. Không truy cập danh tính bài hoặc tướng ẩn của đối thủ; không sửa luật hay pin. Công thức rủi ro là heuristic, chưa được hiệu chỉnh bằng win rate.

- Regression SmartAI 16/17 trước sửa (assert mới thất bại đúng dự kiến), 17/17 sau sửa; test hồi máu, khiên, HP thấp, khả năng kết liễu, đồng đội và số bài công khai có guard truy cập ID. Prompt4 5/5; audit 127/127 decision registration, 419 request sites, 0 thiếu mapping; Lua 5.4 syntax PASS, git diff --check PASS.
- Native ARM64 A/B 4/4 bounded lifecycle PASS, 60 requests, 0 invalid, 0 worker errors, 15 fallback `no_decision`, shutdown/cleanup 4/4. Cả hai lane xuất phát từ M3a.4 frozen, candidate thay đúng một entry trên 5.679; reverse manifest map exact, working-tree MD5/SHA256 đúng ledger.

| Ca | Điểm cũ → mới | Mục tiêu | Sát thương / hồi HP / Sát phản kích |
| --- | ---: | ---: | --- |
| Địch sống | 582 → 0 | 3 → 0 | 3/3/3 → 0/0/0 |
| Có mục tiêu HP 1 | 667 → 267 | 3 → 1 | 3/3/3 → 1/1/1 |

Ở ca HP 1, cả hai lane thực sự chọn mục tiêu hấp hối tiềm năng nhưng mục tiêu được cứu, hồi HP và phản kích. Không khẳng định AI kết liễu thành công. Ca địch sống có cùng fingerprint input và 568 offers, khác fingerprint offer (dcf6437f → 201e5345). Ca HP 1 trùng input/offer. Không kết luận exact paired parity cho ca đầu.

| Ca | Decision CPU cũ → mới (µs) | CPU user/sys (s) | Peak RSS (byte) | Wall (s) |
| --- | ---: | --- | --- | --- |
| Địch sống | 22671 → 19361 | 0,73/0,38 → 0,59/0,33 | 98172928 → 92831744 | 17,75 → 10,19 |
| HP 1 | 24875 → 19429 | 0,75/0,41 → 0,62/0,36 | 99713024 → 95436800 | 19,78 → 14,23 |

Mỗi lane n=1; đo có trace overhead, workload thay đổi theo số lần đánh. Không suy diễn độ trễ phân vị, tương đương hiệu năng hoặc tỷ lệ thắng. Fixture dùng fixed hands/roster, extra Play phase và GameOver bounded. Hai attempt fixture trước bị lỗi Python indentation và Lua sandbox os.getenv; giữ log, sửa runner/fixture; lần thứ ba PASS. Chưa có full natural match, kiểm privacy toàn runtime, clean-pin reconstruction, retarget và rollback thực thi.

Evidence `scratch/evidence/smartai-tactical-suchao-20261214/native/report.json` SHA256 `af7b4924f108d7fad93a80f48874962924ee44be91e12f3a34532edf0636e727`. Ledger `SMARTAI_TACTICAL_SUCHAO_LEDGER.csv`, before/after snapshot riêng. Rollback chỉ khôi phục module từ before snapshot và MD5 của nó; không ghi đè các delta khác. Không phí mới, không commit/push/deploy.

## 14/12/2026 — Chi phí cứu mục tiêu 1 HP

Trên đúng hai manifest cuối của [đợt thử native](SMARTAI_NATIVE_FULLMATCH_20261214.md), chạy riêng 4 ca bounded (2 tình huống × 2 bản). Cả 4 hoàn tất, 72 yêu cầu, 50 được chấp nhận, 22 dự phòng, 0 invalid, 0 lỗi worker. Dùng đội hình và tay bài kiểm thử cố định, tất cả đã lộ tướng, thêm pha đánh và kết thúc bằng GameOver của fixture. AI tự trả lời. Ca thứ hai thay một lá của đồng đội mục tiêu bằng Đào, giữ số bài. Không thêm thông tin bài ẩn vào AI.

Cả bốn lần mục tiêu đều thực sự hấp hối, được cứu lên 1 HP, sau đó Suchao hồi thêm 1 HP cuối pha. Kết quả cuối là **2 HP, cao hơn 1 HP so với trước khi đánh**. Trong cả hai tình huống, bản cũ chọn 3 mục tiêu và nhận 3 lần Sát, bản mới chọn 1 và nhận 1 lần Sát. Điểm 667 → 267. Cùng dấu vân tay đầu vào và 568 lựa chọn, khác dấu vân tay danh sách lựa chọn giữa hai bản. Không ghi nhận cặp so sánh khớp hoàn toàn.

| Ca | Nguồn và chi phí hồi khi hấp hối | HP / bài trên tay của người dùng, cũ → mới | HP / bài trên tay của phe mục tiêu, cũ → mới |
| --- | --- | --- | --- |
| source | Phe thứ ba dùng 1 dấu `@!!companion` để tạo Đào ảo, không giảm số bài trên tay lúc cứu | −1 / −2 → 0 / −1 | +1 / −2 → +1 / −1 |
| ally | Đồng đội mục tiêu dùng 1 lá Đào thật, không tốn dấu | −1 / −2 → 0 / −1 | +1 / −3 → +1 / −2 |

Bảng ghi chênh lệch từ ngay trước đến sau pha kiểm thử, gồm cả phản kích. Tổng thay đổi HP và số bài trên tay của phe dùng Suchao trùng với thay đổi của người dùng trong các ca này. Chi phí cứu được ghi riêng từ lúc vào hấp hối đến khi hồi, không cộng thêm lần nữa vào chênh lệch cuối pha. Ca source không được tính là đồng đội cứu.

Bản mới bảo toàn thêm 1 HP và 1 lá cho người dùng, đồng thời để phe mục tiêu giữ thêm 1 lá so với bản cũ. Chưa biết dùng kỹ năng có lợi hơn bỏ qua. Hai tình huống cố định không cho phép ước lượng xác suất được cứu hay tỷ lệ thắng. Bước tiếp theo là so với lựa chọn bỏ qua trên trạng thái tương đương, tách cứu bởi đồng đội, phe thứ ba, tự cứu và không được cứu. Theo dõi sinh tồn đến lượt kế, chi phí hai phe và kết quả trận. Chỉ dùng tín hiệu công khai khi xây dựng heuristic.

Bằng chứng tại `scratch/evidence/smartai-fullmatch-20261214/{source,ally}-{control,candidate}-final.log`. Hai lần `rescue-*-01.log` trước đó chỉ phân loại nguồn cứu chung, không cộng vào 4 ca trên. Không thay đổi công thức điểm trong đợt này.
