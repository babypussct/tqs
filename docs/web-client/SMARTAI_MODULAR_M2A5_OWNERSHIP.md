# SMARTAI-MODULAR M2a.5 — Di Kế

Canonical `hs__yiji`, Hegemony `pkg/standard/skills/yiji.lua`, pin `e8d93acd34a357f96b0105aef7d661708c211626`, blob `eac8cf7be80bded202d72a0b866433ab35fe8889`. Rule runtime trùng blob. Giữ rule LOOP phân từng phần và cho người sở hữu lấy phần còn lại nếu từ chối.

| Surface | Contract |
| --- | --- |
| Invoke | `Damaged` dùng default trigger cost và `AskForSkillInvoke`. `Trigger.invoke` luôn đồng ý ở gain profile của canonical ID sau mode guard, accepted cost, Marks và prompt policy hiện hành. `Trigger.hasInvokeProfile` phục vụ inventory. |
| Joint card/target | `on_use` → `AskForUseActiveSkill`, dashboard `ex__choose_skill`, `extra.skillName = hs__yiji`, prompt `#yiji-give`. Chỉ chọn trong enabled cards thuộc `expand_pile` và target enabled. Chọn từng lá theo chính sách giữ rescue/defence, ưu tiên đồng minh thiếu bài; preserve tie-break card ID/target ID. Chuỗi rỗng yêu cầu rule giữ phần còn lại. Khi canonical ID khác, giữ `nil` để dashboard tiếp tục. |
| Ordering | Contribution 40 khi canonical effect là `Damaged` của người chịu sát thương, dùng cùng coordinator với Kiến Hùng, Tiết Mệnh và Quyền Kế. Giữ thứ tự và tie-break của danh sách offer. |
| Privacy | Được đọc bài tay của chính bot và hai lá mở cho chính người sở hữu qua request. Chỉ đọc HP, số bài và quan hệ phe của người nhận. Rule giữ `visible = false` khi trao bài. |

Fixture native tiêm vị trí bài bằng draw pile hợp lệ của worker cô lập. Hai ca kiểm đưa Đào cho đồng minh đang nguy cấp rồi giữ lá còn lại, và giữ cả Đào lẫn Thiểm khi người sở hữu còn 1 HP. Fingerprint ghi invoke, joint reply, offer và outcome bằng dữ liệu đã băm. Wasmoon kiểm thêm thứ tự kết toán với Kiến Hùng/Tiết Mệnh.

## Nghiệm thu

- Baseline working tree M2a.4, 60/60 file AI trùng SHA-256, 30/30 fingerprint và 12/12 effect qua 3 lượt chủ + 3 lượt phó. Ngưỡng trước migration tại `scratch/evidence/smartai-modular-m2a5-baseline-xtaoou4i/baseline-screening-thresholds.json`, SHA-256 `d8ca79bdee604afe635c67103bfb93bdedff31fab2b197ab1350ac9fc2bb6e62`.
- `tqsvn/skills/hs__yiji.lua` đăng ký invoke, joint và điểm 40 tại Damage ordering. Reuse registry và shared friend. Invoke vẫn sau prompt/Marks và không có specialized handler trùng canonical ID. [Ledger](SMARTAI_MODULAR_M2A5_AI_LEDGER.csv) ghi ba file. Wasmoon SmartAI 17/17, Prompt4 5/5, audit candidate 233 tướng, 419 requests và 0 missing.
- Candidate `scratch/evidence/smartai-modular-m2a5-candidate-617_g84p/`: 30/30 fingerprint và 12/12 effects, 18 accepted và 12 intentional no_decision được trace, 0 invalid và worker error, bounded GameOver/cleanup 6/6. Cùng command mix cả 6 lượt. G5 10/10 median dưới ngưỡng và RSS/CPU 6/6. Xem `comparison.json`.
- Tái dựng từ 5.588 file exact pin + delta, candidate/rollback khớp byte. Manifest QA 5.615 file MD5 `ebb7e977f00a7a939fba913910d7b557`. Hai gateway ZIP QA/release staging khớp 5.365/5.365 file mỗi gói. `package-verification.json` và `reconstruction-ledger.json` ghi digest. PASS phạm vi M2a.5; native fixture kiểm trigger riêng và Wasmoon kiểm ordering. Full-match và retarget toàn scope theo M6.
