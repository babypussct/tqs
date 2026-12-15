# SMARTAI-MODULAR M2a.3 — Kiến Hùng

Phạm vi là hai canonical ID chia sẻ lựa chọn nhận bài gây sát thương hoặc rút bài, cùng contribution cho thứ tự kết toán `Damaged`. Nguồn luật chung là Hegemony pin `e8d93acd34a357f96b0105aef7d661708c211626`.

| Canonical ID | Rule và provenance | Dispatch cần giữ |
| --- | --- | --- |
| `hs__jianxiong` | `pkg/standard/skills/jianxiong.lua`, blob pin `214f1d0b409fe99f917529e78ced06a24435b455`, blob runtime `25c649ecc015407819428fbff92ed098a3e0d02a`. Runtime overlay thêm `addAI(InvokeStrategy)` luôn đồng ý, giữ nguyên rule. | `Damaged` dùng invoke mặc định, sau đó `on_use` mở `#hs__jianxiong` với wire skill name rỗng. Nhánh theo prompt ở `Trigger.choice` giữ precedence hiện tại. InvokeStrategy vẫn là owner của quyết định invoke. |
| `ofl_heg__jianxiong` | `pkg/offline_heg/skills/jianxiong.lua`, blob pin và runtime `a96381ae63e75c9991f50e97ae865569956ba84c`. | `Damaged` mở lựa chọn trong `on_cost` theo reason canonical, prompt rỗng. Lựa chọn nhận bài có prefix `ofl_heg__jianxiong_prey:::`. Fake skill có cờ reveal-after-cost và giữ precedence của accepted cost khớp skill/event. |

Hai handler cùng đọc public `Damage.card` qua parent event. Giữ lựa chọn lấy bài đầu tiên trong offer khi đạt ngưỡng và fallback `draw1` nếu được offer. Khi không có lựa chọn hợp lệ, giữ `nil` để cho phép fallback của request. Thứ tự Damaged chỉ chấm 90 khi card ở Processing và valuation đạt ngưỡng. `worthTakingDamageCard` còn ảnh hưởng thứ tự Thiên Đố tại FinishJudge, nên dùng chung policy và giữ công thức, guard và tie-break hiện hành. Hai canonical ID giữ riêng profile của từng bản; shared choice branch cần tiếp tục nhận cả hai định dạng option như hiện tại.

Fixture native dùng đúng Lua rule mỗi bản, tạo sát thương với bài đã vào Processing, kiểm bài giá trị cao được lấy và bài giá trị thấp còn ở Processing sau khi bot rút. Kiểm cả hai vị trí ở mỗi bản. Fixture này dùng tướng đã lộ. Kiểm reveal-after-cost và thứ tự với Tiết Mệnh/Di Kế qua regression riêng khi migration.

## Nghiệm thu

- Baseline M2a.2 HEAD `48ed5baa`, 53/53 file AI khớp SHA-256. Native 6/6, 36/36 fingerprint lặp lại theo slot, 24/24 effect. `scratch/evidence/smartai-modular-m2a3-baseline-5d13flwf/baseline-screening-thresholds.json` SHA-256 `c2a9883cad3281560d4d5777c9d885afd0acf30fa22828747fd44e2ec7c2d9ac`, chốt trước khi sửa runtime.
- Candidate `scratch/evidence/smartai-modular-m2a3-candidate-2296qo8m/`. Hai owner riêng và shared valuation. Registry dùng contextual prompt/reason đúng vị trí trước đó; điều phối Damage giữ comparator. [Ledger](SMARTAI_MODULAR_M2A3_AI_LEDGER.csv) ghi 5 file. SmartAI 17/17, Prompt4 5/5, audit exact candidate PASS với 233 tướng, 419 requests, 0 missing.
- Matched native 36/36 fingerprint, 24/24 effect trong bộ sáu lượt chính. Lượt tài nguyên bổ sung khớp thêm 6 fingerprint và 4 effect. 0 invalid/worker error, bounded GameOver và cleanup 7/7. G5 12/12 median đạt, đo từ ba lượt chính mỗi slot. Một lượt chủ có CustomDialog no_decision ngoài trace, chưa có nhóm baseline cùng mix; bổ sung một lượt chủ cùng mix, đạt RSS/CPU 6/6 trong nhóm so được. Giữ cả bảy lượt trong `comparison.json`.
- Tái dựng 5.588 file exact pin + delta đã review. Candidate và rollback khớp từng byte. Manifest 5.610/5.610, QA MD5 `acd3af3880746198c89d38c62ce6748b`; hai ZIP QA/release staging khớp 5.360/5.360 file mỗi gói, QA package vắng mặt. Digest và chuỗi delta trong `package-verification.json` và `reconstruction-ledger.json`.
- PASS phạm vi M2a.3. Native fixture kiểm hai rule Kiến Hùng đã lộ, theo dõi invoke/choice và kết quả draw/obtain. Fake metadata và precedence/ordering có coverage Wasmoon. Full-match và retarget toàn scope giữ ở M6.
