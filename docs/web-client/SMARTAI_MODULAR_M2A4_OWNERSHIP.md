# SMARTAI-MODULAR M2a.4 — Lưu Ly và Thiên Hương

| Canonical ID | Rule provenance | Surface cần giữ |
| --- | --- | --- |
| `liuli` | Core `standard/pkg/skills/liuli.lua`, pin `3c40e0f8dc54608a3b862c0cfcad80e5e61f5e02`, blob `af6eb1675b3c0a26bf7a2c04ace1f33c3d2c580b`, runtime trùng blob. | `TargetConfirming` → `AskForUseActiveSkill`, `ex__choose_skill` và `#liuli-target`, cần khớp `extra.skillName`. Giữ target/card feasibility, loại người đánh và target đã bị nhắm, giữ branch đồng minh trong tình huống chí mạng, chi phí Jink và tie-break card ID rồi target ID. |
| `hs__tianxiang` | Hegemony `pkg/standard/skills/tianxiang.lua`, pin `e8d93acd34a357f96b0105aef7d661708c211626`, blob `f430f6e2aedeaba258fe5b96801f266aec981b46`, runtime trùng blob. | `DetermineDamageInflicted` → `ex__choose_skill` và `#hs__tianxiang-choose`, sau đó `AskForChoices` với reason `hs__tianxiang` và prompt chứa người nhận. Giữ chi phí bài cơ, hai turn mark, projected HP/shield, cost material từ SkillEffect, bù bài và tie-break ưu tiên nhánh sát thương khi hòa. Contribution 30 cho ordering đúng event. |

SmartAI giữ mode guard, acceptedTriggerCost và validation. Dashboard hook chỉ nhận đúng surface. Giữ `nil` để các policy tiếp tục và chuỗi rỗng cho từ chối hợp lệ. Lưu Ly đọc bài của chính mình và dùng số bài công khai của đối phương. Thiên Hương mô phỏng Damage và LoseHp qua engine, giữ các điểm, guard và thứ tự iteration. `resourceCost` tiếp tục dùng chung với retrial. Tỷ trọng Thiên Hương ở chọn tướng thuộc `general_pair.lua` và là surface khác.

Native fixture dùng các rule thực. Lưu Ly chuyển đòn Slash, Thiên Hương giữ Đào khi sát thương chưa chí mạng, nhận cost từ Slash cơ và kết toán nhánh đã chọn. Wasmoon giữ regression cứu đồng minh, bypass shield, turn marks, fake reveal và downstream cost.

## Nghiệm thu

- Baseline M2a.3, 56/56 file AI identity. Native sáu lượt chủ/phó, 24/24 fingerprint lặp theo slot và 18/18 effects. Ngưỡng được chốt trước migration tại `scratch/evidence/smartai-modular-m2a4-baseline-u0aqrtn5/baseline-screening-thresholds.json` SHA-256 `94917666fa5ff028dad8f9fa7305ea25dc9418d37406687655ad1332fd2f5fa0`.
- Hai module riêng giữ joint prompt, Thiên Hương choice, contribution ordering; hai helper enemy/promptPlayer được tách để giữ nguyên API và logic cho caller cũ. [Ledger](SMARTAI_MODULAR_M2A4_AI_LEDGER.csv) ghi sáu file. SmartAI 17/17, Prompt4 5/5, audit exact candidate 233 tướng, 419 requests và 0 missing.
- Candidate `scratch/evidence/smartai-modular-m2a4-candidate-_09j1p4z/`. Sáu lượt chính matched 24/24 fingerprint và 18/18 effects. Ba lượt tài nguyên bổ sung khớp thêm 12 fingerprint và 9 effects. Bounded GameOver/cleanup 9/9, 0 invalid/worker error. G5 decision 8/8 median trong ngưỡng. G5 tài nguyên 6/6 cùng nhóm command metrics; ba lượt khác có thêm CustomDialog no_decision ngoài trace và được giữ trong evidence. Các median tính từ sáu lượt chính. Native kiểm tướng đã lộ; Wasmoon kiểm fake reveal, nhánh bypass shield và điều phối.
- Exact pin + delta từ 5.588 file cho candidate và rollback khớp byte với runtime đã dùng. QA manifest 5.614 entry, MD5 `10c21a6feb02d0319a06880e2eb1be44`. Hai ZIP QA/release staging khớp 5.364/5.364 file mỗi gói, QA package vắng mặt. Xem `comparison.json`, `package-verification.json`, `reconstruction-ledger.json`.
- PASS phạm vi M2a.4. Các gate full-match và retarget toàn scope giữ ở M6.
