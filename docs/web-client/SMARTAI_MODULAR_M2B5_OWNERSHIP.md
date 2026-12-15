# SMARTAI-MODULAR M2b.5 — Vấn Kế

Canonical `ld__wenji`, Hegemony `pkg/lord_ex/skills/wenji.lua`, pin `e8d93acd34a357f96b0105aef7d661708c211626`, blob `ef2b8a446bbcf77d863cd43c56a79deeca1017bc`. Rule runtime trùng blob. Lưu Kỳ `ld__liuqi` sở hữu skill.

| Surface | Contract |
| --- | --- |
| Chọn người | `EventPhaseStart` ở Play, prompt `#ld__wenji-choose` qua `choose_players_skill`. Đối thủ được 2 điểm, đồng minh khác có trên hai lá được 1 điểm. Guard hợp lệ, ngưỡng dương, tie-break ID và từ chối thuộc target selector chung. Chỉ đọc quan hệ và số bài công khai. |
| Giao và trả bài | `#ld__wenji-give::<recipient>` qua `choose_cards_skill`, phát từ `EventPhaseStart.on_use` và `CardUseFinished.on_use`. Cả hai dùng cùng policy chọn một lá enabled theo keep value. Rule cung cấp filter và quy định lần trả loại trừ lá vừa dùng. |
| Hiệu ứng luật | Engine gắn mark cho lá được giao, xử lý bypass distance/times, cấm phản hồi tại CardUsing, rồi giao lại một lá khác tại CardUseFinished. Giữ rule và mark hiện hành. |

Fixture native kiểm từ chối khi chỉ có đồng minh một lá, chọn đối thủ, nhận Slash có mark, dùng Slash đó khi đối thủ đang giữ Jink và trả lá thứ hai. Việc Slash gây sát thương và Jink vẫn còn trên tay xác nhận đường cấm phản hồi. Fixture dùng event pha Play và lượt dùng bài thật trong phòng QA giới hạn.

## Nghiệm thu

- Baseline M2b.4, 70/70 AI identity, 24/24 fingerprint và 18/18 effects theo slot. Ngưỡng chốt trước khi sửa runtime tại `scratch/evidence/smartai-modular-m2b5-baseline-urs21qy8/baseline-screening-thresholds.json`, SHA-256 `f6da93a8ee4f23e35e384f85cb5bd75d9fa570aeacde5c95ed3c1fc6c03d7e2c`.
- `tqsvn/skills/ld__wenji.lua` đăng ký target và shared selector cho cả giao lẫn trả sau CardUseFinished. [Ledger](SMARTAI_MODULAR_M2B5_AI_LEDGER.csv) ghi ba file. SmartAI 17/17, Prompt4 5/5, exact audit 233 tướng, 419 requests, 0 missing.
- Candidate `scratch/evidence/smartai-modular-m2b5-candidate-34evks0a/`: sáu lượt chính matched 24/24 fingerprint và 18/18 effects, 18 accepted/6 no_decision chủ đích. Ba lượt chủ lặp thêm 12/12 fingerprint và 9/9 effects. 0 invalid/worker error, bounded GameOver/cleanup 9/9.
- G5 bộ chính 8/8 median, 5/6 RAM/CPU vì một lượt chủ 0,98/0,97 giây CPU cùng mix. Ba lượt chủ kiểm lặp với ngưỡng cố định, CPU đo/ngưỡng tính bằng giây 0.96/0.99, 0.95/0.97, 0.96/0.97. G5 PASS. Giữ cả `comparison.json` và `comparison-recheck.json`.
- Tái dựng từ 5.588 file exact pin + delta, candidate/rollback khớp byte. Manifest QA 5.625 entry, MD5 `85ed201653524041a4a2ceff7a6f0285`. Hai gateway ZIP QA/release staging khớp 5.375/5.375 file mỗi gói. Digest ở `package-verification.json` và `reconstruction-ledger.json`. Full-match và retarget ở M6.
