# SMARTAI-MODULAR M2c.2 — Khiêm Huyễn

Canonical `qianhuan` thuộc Hegemony Formation, `pkg/formation/skills/qianhuan.lua`, pin `e8d93acd34a357f96b0105aef7d661708c211626`, blob `69b78bba31eebfd322d134c0bd7ee8ea681bbc07`. Blob của runtime staging M2c.1 khớp với pin. Cây AI Lua ở working tree khớp SHA-256 với staging đó trước khi chuẩn bị fixture.

| Caller upstream | Request và ownership hiện tại | Điều kiện đối chứng |
| --- | --- | --- |
| `Damaged` | `#qianhuan-dmg`, dashboard `choose_cards_skill`. `Trigger.dashboard` chọn đúng một lá theo keep value và bộ lọc expendable dùng chung với Tửu Thi. | Khi cùng phe chịu sát thương, ghi nhận chọn lá hợp lệ để thêm vào `yuji_sorcery` và từ chối khi chỉ còn lá được policy giữ. Luật upstream lọc chất đã có, cho phép equip và giới hạn bốn lá. |
| `TargetConfirming` | `#qianhuan-def`, cùng dashboard. Gate quan hệ phe rồi đọc `GameEvent.CardEffect` hiện hành hoặc ancestor, tiếp đến kiểm tên bài trì hoãn trong prompt. | Dùng lượt đánh lá singleton thật. Xác nhận event graph và quyết định baseline trước khi định kỳ vọng. Khi chấp nhận, pile giảm một và mục tiêu bị hủy. |
| `BeforeCardsMove` | Cùng `#qianhuan-def`. Prompt có id đích ở phần 3 và chuỗi tên bài công khai ở phần 4. Khi scorer không cho giá trị âm, policy tìm tên bản dịch của `indulgence`, `supply_shortage` hoặc `lightning` theo plain substring. | Chuyển bài trì hoãn thật vào Judge. Xác nhận pile giảm một, lá đi vào discard và Judge không đổi nếu chấp nhận. |
| Xác nhận lộ tướng sau cost | `Trigger.invoke` trả `true` cho fake skill sau khi đã trả cost. `Trigger.hasProfile` cũng đọc cùng khai báo. | Kiểm lộ tướng qua entry point thật với fake skill, cùng đường đã hiện tướng và kết quả từ chối cost. |

Đề xuất chuyển hai prompt sang `Registry.cards` và khai báo lộ tướng của riêng `qianhuan` trong cùng descriptor. Giữ điểm dispatch sau các nhánh ưu tiên của dashboard, giữ nguyên hành vi resource cost của `#ol_heg__jiushi-recast`. Giữ `nil` cho request ngoài ownership và `""` cho từ chối card dashboard. Dùng helper hiện có cho quan hệ phe, parse mục tiêu, event và chọn lá. Phạm vi đọc thẻ chỉ gồm lựa chọn đang enabled, dữ liệu card effect công khai và tên trong prompt.

Fixture cần phân biệt hai caller dùng chung prompt bằng tên case đóng dấu theo event. `TargetConfirming` có thể chạy trước khi có `CardEffect` cho chính lá đang xét. Ghi tình huống đó theo baseline thực tế để tránh đưa thay đổi chiến thuật vào migration. Chốt matched input/offers/output/outcome và ngưỡng G5 riêng theo chủ/phó trước khi sửa runtime.

## Baseline native và migration

- Baseline khớp 76/76 AI Lua theo SHA-256. Sáu lượt đóng đủ 24/24 trace quyết định, 24/24 kiểm luật và 6/6 bounded GameOver/cleanup, với 0 invalid và 0 lỗi worker. Mỗi lượt thêm một lá expendable, giữ lại Jink, từ chối bảo vệ Slash tại TargetConfirming, và tiêu một lá pile để chuyển Indulgence vào discard tại BeforeCardsMove.
- Hai lượt chẩn đoán dùng nguồn Slash có Mã Siêu đã làm Khiêm Huyễn bị vô hiệu trong cùng turn. Fixture dùng Triệu Vân và Trương Phi cho nguồn Slash để đo cả hai caller. Kết quả chẩn đoán được giữ ngoài sáu mẫu baseline.
- Ngưỡng G5 đã chốt trước migration tại `scratch/evidence/smartai-modular-m2c2-baseline-kxmv96z8/baseline-screening-thresholds.json`, SHA-256 `6f543d8531db5dc4cdb7a5ee9f98623730250e686d9a467c45940470b14638f1`. Tám ngưỡng quyết định nằm trong khoảng 450–1420 µs. RAM/CPU ghép theo vị trí và nhóm request.
- Candidate chuyển `#qianhuan-dmg`, `#qianhuan-def` và reveal-after-cost vào `tqsvn/skills/qianhuan.lua`, qua registry và route card dashboard hiện có. Luật upstream giữ pin. Candidate native, regression và reconstruction còn mở.

## Nghiệm thu candidate

- Matched native tại `scratch/evidence/smartai-modular-m2c2-candidate-4zliwddy/comparison.json`, 24/24 dấu vân tay và 24/24 case kết toán. Mỗi vị trí có 3 lượt, với 0 invalid/worker errors và 6/6 bounded GameOver/cleanup. G5 đạt 8/8 median và tài nguyên 6/6 cùng command mix.
- SmartAI 17/17, Prompt4 5/5, audit candidate 419 requests và 0 missing. Fake reveal, giá trị effect âm hoặc bằng 0, đích không có và tên bài trì hoãn được kiểm qua facade trong test Wasmoon.
- Manifest QA 5.631 mục, MD5 `a7ea8f0162ab16c68be591a1d5e0762c`. Hai ZIP QA/release khớp 5.381/5.381 mục mỗi gói. Tái dựng từ 5.588 file exact pins và chuỗi delta khớp candidate. Xem `package-verification.json`, `reconstruction-ledger.json` và [ledger batch](SMARTAI_MODULAR_M2C2_AI_LEDGER.csv).
