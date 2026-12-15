# SMARTAI-MODULAR M2b.2 — Phóng Quyền

Canonical `fangquan`, shzl `pkg/mountain/skills/fangquan.lua`, pin `a6743be11ac36db4efb57c5c2546102e2be805a0`, blob `e67d72faaab3813d839805b7095a1fca5db1b622`. Rule runtime trùng blob. Quốc Chiến gắn skill cho `hs__liushan`.

| Surface | Contract |
| --- | --- |
| Invoke bỏ Play | `EventPhaseChanging` → default trigger cost → `AskForSkillInvoke`. Chấp nhận khi có bài tay, pha Play yếu và có đồng minh khác đang ngửa với ít nhất hai lá. Giữ bool false để từ chối dứt khoát, guard mode, Marks và precedence hiện hành. |
| Chọn bài và người nhận | `TurnEnd` chỉ mở `ex__choose_skill` với prompt `#fangquan-choose` khi đã dùng skill trong lượt và còn bài tay. Hook hiện hành nhận theo prompt. Giữ selector hợp lệ theo keep value, chỉ dùng expendable và ưu tiên người đủ điều kiện có nhiều bài tay nhất. Tie-break target ID và chuỗi rỗng khi từ chối thuộc selector chung. |
| Kết toán | Rule bỏ bài rồi đưa người nhận vào hàng lượt phụ của server với reason `fangquan`. Lựa chọn đọc quan hệ phe, trạng thái ngửa và số bài công khai. Policy pha Play và chọn bài/người tiếp tục dùng chung với các caller hiện có. |

Fixture native chạy hai Turn thật với pha Play. Lượt đầu thiếu đồng minh đủ điều kiện nên vẫn thực hiện Play, giữ lá dùng cho fixture và giữ nguyên hàng lượt phụ. Lượt sau có đồng minh đủ hai lá, bỏ Play, trả một lá và xếp đúng người vào hàng lượt phụ. Fixture dừng sau khi xác minh hàng đợi. Wasmoon kiểm thêm từ chối khi pha Play vẫn có lợi.

## Nghiệm thu

- Baseline M2b.1, 66/66 AI identity. Sáu lượt chủ/phó, 18/18 fingerprint lặp lại theo slot, 12/12 effects. Smoke đầu cố định cost từ trước pha Play; Play đã thêm bài khiến giả định về lá bị bỏ sai. Fixture cuối chuẩn bị lại đúng một lá trước lượt Grant. Ngưỡng trước migration tại `scratch/evidence/smartai-modular-m2b2-baseline-lmavw3cn/baseline-screening-thresholds.json`, SHA-256 `7cea5b2a92fd21dafc9aaa4dd19b472a7fb5fb63c2e193109422a117654d89c0`.
- `tqsvn/skills/fangquan.lua` sở hữu cả invoke và joint, dùng lại shared play/target/card và giữ chung điều kiện chọn đồng minh. Registry giữ `false` dứt khoát và dispatch đúng prompt. [Ledger](SMARTAI_MODULAR_M2B2_AI_LEDGER.csv) ghi ba file. SmartAI 17/17, Prompt4 5/5, audit đúng candidate 233 tướng, 419 requests và 0 missing.
- Candidate `scratch/evidence/smartai-modular-m2b2-candidate-sepo2_0g/`: 6/6 lượt, 18/18 fingerprint và 12/12 effect, 12 accepted/6 no_decision chủ đích trong trace, 0 invalid/worker error. Bounded GameOver/cleanup 6/6. G5 6/6 median đạt và RSS/CPU 6/6 cùng command mix. `comparison.json` lưu kết quả và ngưỡng.
- Exact pin + delta từ 5.588 file tái dựng khớp runtime candidate và rollback. Manifest QA 5.621 entry, MD5 `9e015a58d9c25ae8f1757eb05d11bfd0`. Hai gateway ZIP QA/release staging khớp 5.371/5.371 file mỗi gói. `package-verification.json` và `reconstruction-ledger.json` ghi digest và chuỗi delta.
- PASS phạm vi M2b.2. Rule native xác nhận xếp lượt đúng người; lượt phụ hoàn chỉnh và full-match/retarget thuộc gate tích hợp M6.
