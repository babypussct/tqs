# SMARTAI-MODULAR M2b.1 — Thần Tốc

Canonical `hs__shensu`, Hegemony `pkg/standard/skills/shensu.lua`, pin `e8d93acd34a357f96b0105aef7d661708c211626`, blob `db130db5f369add389ccd52abd1c236a8349dee1`. Rule runtime trùng blob.

| Surface | Contract |
| --- | --- |
| `#hs__shensu1-choose` | `EventPhaseChanging`, pha Judge, dashboard `choose_players_skill`. Nếu có bài phán xét hoặc đối thủ 1 HP không có bài tay, định giá Slash theo public effect. Rule bỏ Judge và Draw, rồi đánh Slash. |
| `#hs__shensu2-choose` | Pha Play, dashboard `ex__choose_skill`. Kiểm pha Play yếu, duyệt equipment enabled theo keep value, chọn mục tiêu hợp lệ và trả đúng material. Rule bỏ Play, bỏ trang bị và đánh Slash. Chuỗi rỗng giữ nghĩa từ chối. |
| `#hs__shensu3-choose` | Pha Discard, dashboard `choose_players_skill`. HP >2, bài tay ít nhất HP+2, đối thủ ≤1 HP và giá trị Slash dương. Rule bỏ Discard, mất HP và đánh Slash. |
| Shared consumer | `m_heg__shensu`, Hegemony `pkg/mobile_heg/skills/shensu.lua`, cùng pin, blob `6db15624a21270e79a416b1f9c78323aaea15523`. Hai target prompt mobile dùng lại policy Judge/Play, giữ vị trí dispatch và skeleton fallback. Rule ở pin hiện tại chỉ phát request chọn người trong nhánh Judge. Native batch chạy ba prompt bản chuẩn. |

Coordinator giữ mode guard, fallback skeleton và validation. Target resolution giữ tie-break ID, giới hạn từ offer, `nil` và chuỗi rỗng. `weakPlayPhase`, `usefulSlash`, `selectTarget` và `chooseJoint` còn caller khác nên tách dùng chung, giữ logic và thứ tự iteration. Card cost chỉ đọc bài bot được phép chọn; đối thủ dùng dữ liệu công khai.

Fixture chạy `GameEvent.Turn` thật trong QA với bốn pha Judge/Draw/Play/Discard. Kiểm bốn cờ skip, bài phán xét còn nguyên, trang bị bị bỏ, bot mất đúng 1 HP và đối thủ chịu đủ ba Slash qua ba điểm shield.

## Nghiệm thu

- Baseline M2a.6, 63/63 file AI identity. Sáu lượt chủ/phó khớp 18/18 fingerprint và 18/18 effect theo slot. Hai smoke lỗi fixture: tên trang bị cố định chưa có trong draw pile; hook trace tìm Phase chưa được push khi `prepare` chạy. Dùng trang bị đang có và đọc phase index qua Turn. Ngưỡng chốt trước sửa runtime tại `scratch/evidence/smartai-modular-m2b1-baseline-o5uragua/baseline-screening-thresholds.json` SHA-256 `ddf145508d63cd08f06d619ce6b90e951d399e6e319de4b27ba54b5da1ac1692`.
- Owner `tqsvn/skills/hs__shensu.lua` đăng ký hai target scores và một joint handler. Mobile tiếp tục dispatch qua prompt map cũ và gọi cùng policy Judge/Play. Shared `play_policy` và `target_selection` giữ các caller đã có. [Ledger](SMARTAI_MODULAR_M2B1_AI_LEDGER.csv) ghi 5 file. SmartAI 17/17, Prompt4 5/5, audit đúng candidate 233 tướng, 419 requests, 0 missing. Wasmoon kiểm cả hai prompt mobile; native chỉ bản chuẩn.
- Candidate `scratch/evidence/smartai-modular-m2b1-candidate-u64mgh3o/`: 18/18 fingerprint và 18/18 effect trong sáu lượt chính, cộng 3/3 và 3/3 từ lượt tài nguyên bổ sung. 0 invalid/worker error, bounded GameOver/cleanup 7/7. G5 6/6 median đạt, tài nguyên 6/6 trong exact command mix. Một lượt phó có CustomDialog fallback ngoài trace nên giữ trong parity nhưng không đưa vào nhóm đối chứng RAM/CPU. Không đổi ngưỡng.
- Tái dựng từ 5.588 file exact pin + delta, candidate và rollback khớp từng byte. Manifest 5.620 file MD5 `1359d382bf7eb858b29b7956445fd8ca`; hai gateway ZIP QA/release staging khớp 5.370/5.370 file mỗi gói. Digest ở `comparison.json`, `package-verification.json` và `reconstruction-ledger.json`.
- PASS phạm vi M2b.1. Full-match và retarget toàn scope giữ ở M6.
