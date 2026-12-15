# SMARTAI-MODULAR M2a.6 — Phóng Trục

Canonical `hs__fangzhu`, Hegemony `pkg/standard/skills/fangzhu.lua`, pin `e8d93acd34a357f96b0105aef7d661708c211626`, blob `16e8b7e9f31d7522f23a81e634f431adce77734a`. Runtime trùng blob.

| Surface | Contract |
| --- | --- |
| Chọn người | `Damaged` → `on_cost` → `AskForUseActiveSkill`, `choose_players_skill` với prompt `#hs__fangzhu-choose:::X`. Dispatch hiện hành theo phần đầu của prompt. Đồng minh đang úp nhận điểm 10. Đối thủ đang ngửa nhận điểm `3 - lostHp` nếu lost HP ≤2. Bộ điều phối giữ phạm vi target enabled, ngưỡng dương và tie-break ID. |
| Bỏ bài | `on_use` mở `discard_skill`, canonical `hs__fangzhu`, prompt `hs__fangzhu_ask:::X`. Bot bỏ bài khi đang ngửa, HP >2, và chỉ cần bỏ một lá. Giữ nguyên keep-value sort, feasibility và việc loại Đào, Tửu, Thiểm. `""` làm rule chuyển sang rút bài và lật tướng. `nil` cho request ngoài surface tiếp tục fallback. |
| Lộ tướng | Metadata reveal-after-cost theo canonical main skill. `SmartAI.acceptedTriggerCost` giữ ưu tiên xác nhận khi cùng effect và event. Giữ `Trigger.hasProfile` và `nil`/boolean của invoke. |

Rule và bộ điều phối chọn người nhận vẫn giữ thứ tự cũ. Selector bài và policy expendable có các consumer dùng chung, gồm Cương Liệt, Khiêu Biến và các discard khác. Module Phóng Trục dùng lại cùng selector và policy. Fixture native prelight Phóng Trục trước lần nhận sát thương đầu, kiểm cả nhánh giữ bài/rút/lật và bỏ bài/mất HP, rồi kiểm tướng Phóng Trục đã lộ.

## Nghiệm thu

- Baseline M2a.5, 61/61 file AI khớp SHA-256. Ba lượt mỗi slot, 24/24 fingerprint và 12/12 hiệu ứng. Ngưỡng trước migration tại `scratch/evidence/smartai-modular-m2a6-baseline-hnskia3q/baseline-screening-thresholds.json` SHA-256 `785fc25a6be60b9efa4dc8bfe06f28e5fa6f75cfd010dc6df7cf6e5239d93229`.
- Owner `tqsvn/skills/hs__fangzhu.lua` đăng ký target score, discard và metadata reveal-after-cost. Selector `tqsvn/shared/card_selection.lua` giữ nguyên logic và dùng chung cho caller cũ. [Ledger](SMARTAI_MODULAR_M2A6_AI_LEDGER.csv) ghi bốn file. SmartAI 17/17, Prompt4 5/5, exact audit 233 tướng, 419 requests, 0 missing.
- Native `scratch/evidence/smartai-modular-m2a6-candidate-tyvhbduu/`, matched 24/24 fingerprint, 12/12 hiệu ứng, 18 accepted/6 no_decision chủ đích, 0 invalid/worker error, bounded GameOver/cleanup 6/6. Lộ tướng xác minh qua effect thật; fixture không phát sinh request invoke riêng. Wasmoon kiểm metadata ở đúng canonical và phân biệt nil/chuỗi rỗng, chưa có ca native riêng invoke. G5 median 8/8 và tài nguyên 6/6 cùng mix.
- Exact pin + delta từ 5.588 file tái dựng khớp candidate và rollback. Manifest QA 5.617 entry, MD5 `2c4a359686af3b88bd18cb89066939cb`. Hai gateway ZIP QA và release staging khớp 5.367/5.367 file mỗi gói. Digest ở `comparison.json`, `package-verification.json` và `reconstruction-ledger.json`.
- PASS phạm vi M2a.6. Full-match và retarget toàn scope theo M6.
