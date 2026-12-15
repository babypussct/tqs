# SMARTAI-MODULAR M2c.5 — Chiêu Tâm và Tư Lương

Cả hai luật đã đối chiếu với pin Hegemony `e8d93acd34a357f96b0105aef7d661708c211626` và staging M2c.4. Staging trước baseline khớp 79/79 file AI Lua của working tree.

| Owner và provenance | Contract hiện tại |
| --- | --- |
| Chiêu Tâm `ld__zhaoxin`, `pkg/lord_ex/skills/zhaoxin.lua`, blob `3abd96d51c00be247ec5de3e70110a5fbf72ddb1` | `Damaged.on_cost` hỏi `#ld__zhaoxin-ask`. Policy yêu cầu đối thủ có cùng số lá tay, chủ có tối đa hai lá và không có Peach. `Damaged.on_use` công khai bài tay qua `player:showCards`, mở dashboard chọn mục tiêu bắt buộc `#ld__zhaoxin-choose`; điểm đối thủ bằng số bài tay cộng một. Luật upstream offer mục tiêu có số lá tay không vượt chủ, và thực hiện đổi cả hai tay. |
| Tư Lương `ziliang`, `pkg/formation/skills/ziliang.lua`, blob `d5ada6daa8c28213f8753a669636c1cd6e9453c6` | Kỹ năng giới hạn phó tướng. `Damaged.on_cost` mở `#ziliang-give` khi người cùng phe còn sống chịu sát thương và có Điền. AI chỉ chọn lá enabled từ pile `ld__dengai_field` khi mục tiêu là bạn. Luật thực hiện chuyển lá vào tay mục tiêu. |
| Xác nhận lộ tướng | Cả hai có khai báo reveal-after-cost. Giữ guard current cost skill + fake skill + prompt rỗng. |
| Dispatch dùng chung | Giữ precedence của invoke prompt và dashboard. Giữ `false` khi từ chối invoke, chuỗi rỗng khi hủy lựa chọn và `nil` khi không sở hữu request. Dùng helper chọn lá và chọn mục tiêu hiện có để giữ tie-break và fallback của dashboard bắt buộc. |

Fixture native cấp Chiêu Tâm cho robot qua API để cô lập hai request khỏi Tư Mã Chiêu phe Dã và Túc Trí. Hai lượt chủ/phó hoán đổi cặp tướng của robot này. Kết quả fixture chứng minh quyết định và kết toán của kỹ năng được cấp; vị trí tự nhiên của Chiêu Tâm nằm ngoài fixture. Tư Lương dùng Đặng Ngải phó tướng thật ở cả hai cấu hình. Fake reveal dự kiến kiểm riêng tại entry point Wasmoon.

## Phạm vi baseline

- Chạy đổi tay trước, sau đó chuẩn bị đúng hai lá mỗi bên cho nhánh giữ Peach. Pilot đổi đúng Slash và Jink, đồng thời ghi nhận hai request chọn mục tiêu mang cùng prompt. Fixture giữ cả hai trong chuỗi fingerprint và kiểm quyền sở hữu các lá đã định danh sau lượt.
- Đặt đúng một lá Điền từ chồng rút vào pile fixture. Chuyển lá qua tay Đặng Ngải trước khi đặt vào pile đã kích hoạt Đồn Điền trong pilot, làm offer Tư Lương có thêm lá ngoài case. Candidate tiếp tục dùng setup một lá Điền.
- Fingerprint offer mục tiêu dùng tập ghế đã sắp, vì request baseline trả danh sách theo thứ tự thay đổi giữa các lượt trong khi target score xử lý hòa điểm bằng ID người chơi. Giữ thứ tự của các quyết định và bài Điền.

## Nghiệm thu candidate

- Chiêu Tâm được cấp qua API trong fixture và kiểm cả hai request chọn mục tiêu đã quan sát. Tư Lương dùng Đặng Ngải phó tướng thật. Wasmoon kiểm fake reveal và chuỗi rỗng khi target ngoài offer.
- Sáu baseline tại `scratch/evidence/smartai-modular-m2c5-baseline-50kgwvy1/` có 30/30 dấu vân tay và 18/18 kết toán. G5 chốt trước migration tại `baseline-screening-thresholds.json`, SHA-256 `2240c20c79abf2990bb67ea13820bfbe3a0288c51444683f5989b88a979f7137`. Candidate chính khớp 30/30 dấu vân tay và 18/18 kết toán. Tổng 7 lượt đều có 0 invalid/lỗi worker và bounded GameOver/cleanup. Xem `scratch/evidence/smartai-modular-m2c5-candidate-el2sy2nk/comparison.json`.
- G5 đạt 10/10 median và đủ ba mẫu tài nguyên cùng command mix mỗi vị trí. Một lượt chủ có thêm fallback CustomDialog ngoài trace; dùng lượt bổ sung để kiểm tài nguyên. SmartAI 17/17, Prompt4 5/5. Audit candidate 419 requests và 0 missing. Test Wasmoon kiểm registration và fake reveal của Chiêu Tâm/Tư Lương.
- Manifest QA 5.635 mục, MD5 `c9ba8e3e1af164c6106cf148aee398ef`. Hai ZIP khớp 5.385/5.385 mỗi gói. Tái dựng từ 5.588 file exact pins và delta khớp candidate, cùng release staging. Xem `package-verification.json`, `reconstruction-ledger.json` và [ledger](SMARTAI_MODULAR_M2C5_AI_LEDGER.csv).
