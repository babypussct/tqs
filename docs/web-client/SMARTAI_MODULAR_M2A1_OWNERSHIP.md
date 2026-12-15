# SMARTAI-MODULAR M2a.1 — Ownership Quỷ Tài, Quỷ Đạo và Thiên Đố

Baseline là working tree M1 tại HEAD `48ed5baa` với identity 47 file AI đã ghi ở checkpoint. Pin và rule blob lấy từ inventory M0, cột parity ghi `identical` cho ba rule file.

| Canonical ID | Package, rule path, pin và blob | Surface và owner |
| --- | --- | --- |
| `ex__guicai` | standard_ex, `pkg/general/skills/guicai.lua`, pin `b041d9d4151d436bb6c357f7b772fa2f1a040df0`, blob `90cdf0192e9359ef10329dc42176c340b126e3e4` | `AskForRetrial` → `AskForUseActiveSkill`, dashboard `choose_cards_skill`, prompt `#ex__guicai-ask`. `tqsvn/skills/ex__guicai.lua` đăng ký chọn bài và reveal-after-cost. |
| `guidao` | shzl, `pkg/wind/skills/guidao.lua`, pin `a6743be11ac36db4efb57c5c2546102e2be805a0`, blob `966df8570bf81344e5ab0b7c3951eb57570fa8eb` | Cùng event và dashboard, prompt `#guidao-ask`. `tqsvn/skills/guidao.lua` đăng ký chọn bài và reveal-after-cost. Rule lọc bài đen và xử lý exchange. AI tính credit cho bài phán xét. |
| `tiandu` | freekill-core, `standard/pkg/skills/tiandu.lua`, pin `3c40e0f8dc54608a3b862c0cfcad80e5e61f5e02`, blob `6ecc780334489e4da027779009bc8706b6bc0405` | `FinishJudge` → `AskForSkillInvoke`. `tqsvn/skills/tiandu.lua` đăng ký invoke Hegemony và điểm điều phối. Rule và skeleton `addAI(InvokeStrategy)` giữ nguyên. |

## Precedence và phạm vi ảnh hưởng

- `SmartAI` giữ mode guard, ghi nhận cost đã chấp nhận theo đúng skill/event, ưu tiên reveal cho fake skill đúng cost, rồi gọi `Trigger.invoke`. Trong Trigger, reveal-after-cost giữ điều kiện prompt rỗng và khớp tên cost skill, canonical hóa qua `main_skill`. Offered/contextual và profile tổng quát vẫn chạy trước invoke Thiên Đố. Invoke Thiên Đố trả `false` khi thiếu phán xét hợp lệ hoặc bài đã rời Processing. Owner vắng mặt trả `nil`, cho phép fallback skeleton.
- Registry chọn theo prompt tại đúng vị trí cũ trong nhánh `choose_cards_skill`, trước skeleton. Retrial trả chuỗi rỗng để từ chối và giữ tie-break card ID nhỏ hơn. Shared policy đọc pattern hiệu lực của Judge, Damage/CardEffect khi reason cần, Hongyan công khai và tập bài đã được dashboard cho phép. `resource_cost.lua` giữ nguyên công thức và lazy equipment replacement API. Cả caller phòng thủ/định giá nguyên liệu cũ trong Trigger lẫn retrial dùng cùng helper.
- Điều phối `FinishJudge` giữ canonical trigger key, khớp người phán xét và bài Processing. Thiên Đố chấm 80 hoặc 40 bằng valuation sẵn có. Đồn Điền chấm 60 khi reason là `tuntian`. So sánh nghiêm ngặt giữ thứ tự offer khi hòa điểm, và invoke Thiên Đố từ chối sau khi bài bị lấy.
- Wasmoon kiểm judgement patterns, chi phí cứu mạng, lọc đen, take/decline Thiên Đố và hai phía thứ tự Đồn Điền. Regression registry kiểm routing cả hai prompt, reveal metadata, chuỗi rỗng khi retrial từ chối, `false` so với `nil` và duplicate prompt. Native fixture M2a.1 đối chứng hành vi ở cả hai slot.

## Evidence và nghiệm thu

- Candidate tương ứng với bảy path trong [ledger M2a.1](SMARTAI_MODULAR_M2A1_AI_LEDGER.csv). Hai file AI overlay local thay đổi và năm module được thêm. Rule và pin giữ nguyên. Ledger reconstruction có đủ delta ở `scratch/evidence/smartai-modular-m2a1-candidate-5vrnldcg/reconstruction-ledger.json`.
- Matched native chủ/phó 6/6, 48/48 fingerprint, 24/24 effect, 36 accepted, 12 no_decision chủ đích, 0 invalid/worker error. Mix lệnh, bounded GameOver và cleanup khớp 6/6. `comparison.json` ghi trace comparison và G5 screening cùng ngưỡng đã chốt. Median chủ 415–1009 µs và phó 425–988 µs, 16/16 dưới ceiling riêng. RSS tối đa 93.011.968/93.028.352 byte và CPU tối đa 1,00/1,02 s theo thứ tự chủ/phó.
- SmartAI 17/17 và Prompt4 5/5. Audit đúng candidate PASS với 233 tướng, 399 pool IDs, 127 decision/127 handler, 406 references, 419 requests và 0 missing.
- Tái dựng từ 5.588 file pin đã kiểm SHA-256/blob và chuỗi delta M0/M1/M2a.1. Rollback khớp M1 baseline QA từng byte, candidate khớp runtime đã test. Native manifest 5.606/5.606, MD5 `bc68e01d4f8a2ab2aa131c0112644616`. Hai gateway ZIP QA và release staging cô lập khớp 5.356/5.356 mỗi gói, QA package vắng mặt và process đã dọn. Digest tree/ZIP ghi trong `package-verification.json`.
- PASS phạm vi M2a.1. Full-match G4/G5 và retarget G7 toàn scope theo M6. Release staging là kiểm tra đóng gói cục bộ.
