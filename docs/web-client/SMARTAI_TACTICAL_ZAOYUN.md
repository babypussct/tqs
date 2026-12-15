# Zaoyun — cải thiện đánh giá chiến thuật

## 14/12/2026 — SMARTAI chiến thuật Zaoyun (candidate)

- Ticket riêng sau migration M3a.3: cộng tối đa 35 điểm, 35% lợi ích ước tính của một Sát còn trong tay, chỉ với địch đã xác định, HP > 1, còn sống/không removed, hiện chưa thể đánh và có thể đánh khi bỏ giới hạn khoảng cách. Không bypass số lần dùng, không đọc bài/tướng ẩn của đối thủ, không sửa luật/pin hay factory chung. Bonus là heuristic bảo thủ, chưa chứng minh cải thiện tỷ lệ thắng.
- Regression test theo Lua handler: trước sửa 16/17 (assert mới fail như dự kiến); lần đầu sau sửa vẫn fail tại assert so sánh tuyệt đối; chuyển sang dung sai số thực 0,001 và chạy lại **17/17 PASS**. Kiểm Sát giữ lại/bị bỏ, thiếu Sát, đã tới tầm, bị cấm, lợi ích âm, HP 1, đồng đội. Lua syntax PASS; Prompt4 5/5 và audit 127/127 decision registrations, 0 missing PASS sau thay đổi chiến thuật. git diff --check PASS, dist unchanged.
- Native A/B cô lập 2/2 lifecycle, mỗi lane 6 requests, 0 fallback/invalid, 0 worker errors, cleanup PASS. Cùng input/offer/output, score 135 → 170; cùng cost 1, damage 1, distance 2 → 1. Chưa thực hiện Sát tiếp theo trong fixture. CPU user/sys 0,60/0,36 → 0,61/0,34 s, RSS tổng hợp 91.095.040 → 91.389.952 B, không có decision timing và mỗi lane n=1. Không tuyên bố hiệu năng tương đương.
- Evidence `scratch/evidence/smartai-modular-m3a3-preflight/tactical-zaoyun-20261214/report.json` SHA256 `f79ac7d26a1a61e88c2bf9441e59189fa1ee1404af373688785de9b3e7c8cffd`; ledger `docs/web-client/SMARTAI_TACTICAL_ZAOYUN_LEDGER.csv`, exact migration bytes giữ riêng trong `simplified-20261214/migration-delta`. Manifest đã đối chiếu. Không phí mới, không commit/push/deploy.
- Tiếp theo: native case dùng Sát thực sau Zaoyun, thử tình huống lựa chọn khác nhau, rà inventory M2/M3 còn lại; full-match, latency, privacy, retarget/rollback vẫn mở.

## 14/12/2026 — SMARTAI Zaoyun: native dùng Sát thực sau kỹ năng

- 2/2 bounded native A/B PASS, cùng input/offer/output và effect Zaoyun, điểm 135 → 170. Cả hai lượt giữ Sát vật lý, ngoài tầm trước kỹ năng và hợp lệ sau kỹ năng; bot trả lời AskForUseCard, engine dùng Sát thực, tiêu hao bài và tăng lịch sử dùng Sát 1. Zaoyun gây 1 sát thương, distance 2 → 1; Sát sau đó không làm giảm HP/shield. Không kết luận nguyên nhân không gây sát thương.
- Mỗi lane 8 request, 0 invalid/worker error, 2/2 shutdown/cleanup PASS. Control fallback 0, candidate fallback 1 thuộc CustomDialog (no_decision); AskForUseCard 0 fallback/invalid ở cả hai lane. CPU follow-up request 12.521 → 12.878 µs (os.clock); native user/sys 0,64/0,36 → 0,66/0,36 s, RSS 92.127.232 → 92.143.616 B, wall 13,22 → 13,21 s.
- Evidence `scratch/evidence/smartai-modular-m3a3-preflight/tactical-zaoyun-chain-20261214/report.json` SHA256 `13979bdb83732914845bfcecc15a5825e76ced5561122a3507ca21574d4b2965`. Fixture QA prompt cố định mục tiêu, chưa kiểm tự chọn PlayCard hay trận tự nhiên đến thắng/thua; một mẫu/lane không đủ kết luận hiệu năng hoặc tỷ lệ thắng. Không sửa runtime, không chi phí mới, không commit/push/deploy.
- Tiếp theo: kiểm inventory M3 và các owner còn thiếu, thực hiện batch nhỏ theo rule pin; full-match, privacy, latency, rollback và retarget còn mở.

## Rollback

Khôi phục đúng file Zaoyun từ migration snapshot (SHA256 trước trong ledger) và cập nhật riêng MD5 tương ứng trong flist. Giữ nguyên sáu delta migration khác và thay đổi không liên quan. Chưa diễn tập rollback.
