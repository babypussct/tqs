# SMARTAI-MODULAR M2b.4 — Chính Bị

Canonical `ld__zhengbi`, Hegemony `pkg/power/skills/zhengbi.lua`, pin `e8d93acd34a357f96b0105aef7d661708c211626`, blob `80c2c24c312b7c414ac8797f6dc16912bd8d1f85`. Rule runtime trùng blob. Chủ tướng được gắn skill qua `ld__cuiyanmaojie`, skill hợp lệ ở cả hai vị trí.

| Surface | Contract |
| --- | --- |
| Invoke | `EventPhaseStart` ở Play, trigger cost mặc định. Giữ policy có hơn một lá bài tay. Lựa chọn `false` từ chối dứt khoát. |
| Choice | `AskForChoices` dùng canonical reason. Ưu tiên `zhengbi_useCard` khi được offer. Khi trả bài, chọn option prefix `zhengbi_nobasic-back:`. `nil` cho phép fallback với offer còn lại. Rule có thể xử lý một option trực tiếp. |
| Target | `#ld__zhengbi_choose` qua dashboard `choose_players_skill`, score `2 - factionAttitude`. Rule đánh dấu người còn ẩn, cấp bypass distance/times và xóa mark khi người đó lộ tướng. |
| Joint | `ex__choose_skill` cho trao bài cơ. Dispatch theo `extra.skillName`, vì rule pin truyền field `propmt` nên wire prompt rỗng. Giữ vị trí sau các nhánh dùng prompt và dùng cùng selector, score `target:getHandcardNum() + 1`. |
| Card | `#ld__zhengbi-give1` và `#ld__zhengbi-give2` ở dashboard `choose_cards_skill`. Chọn `extra.min_num` bằng shared selectCards; dùng filter của rule và chỉ duyệt bài hợp lệ trong request. |

Fixture native gọi event bắt đầu Play với đúng payload và rule. Ba ca xác minh đánh dấu rồi xóa mark khi lộ tướng, trao bài và nhận lại một lá phi cơ, trao bài và nhận lại hai lá cơ. Trace chỉ băm semantic material, target seat và branch; ID người chơi trong option được chuẩn hóa. Bỏ qua những pha tiếp theo trong fixture giới hạn.

## Nghiệm thu

- Baseline M2b.3, 69/69 file AI khớp SHA-256; sáu lượt chủ/phó khớp 60/60 fingerprint và 18/18 effects. Ngưỡng chốt trước sửa runtime tại `scratch/evidence/smartai-modular-m2b4-baseline-g075yach/baseline-screening-thresholds.json`, SHA-256 `1b47404347e46ee6e8b4c0119c7e37453dd9f6c159caba42b4042a2245b4353c`.
- `tqsvn/skills/ld__zhengbi.lua` sở hữu invoke, choice, target, joint theo canonical và hai card prompt. Giữ rule prompt rỗng, precedence với hook prompt-specific, selector dùng chung và fallback. [Ledger](SMARTAI_MODULAR_M2B4_AI_LEDGER.csv) ghi ba file. SmartAI 17/17, Prompt4 5/5, audit exact candidate 233 tướng, 419 requests, 0 missing.
- Candidate `scratch/evidence/smartai-modular-m2b4-candidate-9zr6v7r9/`: 60/60 fingerprint và 18/18 effects trong sáu lượt chính, bổ sung thêm 10/10 và 3/3. 0 invalid/worker error; bounded GameOver/cleanup 7/7. G5 20/20 median của bộ chính đạt, RSS/CPU 6/6 cùng nhóm command mix. Một lượt phó có thêm fallback CustomDialog ngoài trace; giữ bằng chứng trong `comparison.json`.
- Exact pin + delta từ 5.588 file tái dựng khớp candidate và rollback. Native manifest 5.624 entry, QA MD5 `dadb52b20306d200962aed5cf529db66`. Hai ZIP QA/release staging khớp 5.374/5.374 file mỗi gói. Digest ở `package-verification.json` và `reconstruction-ledger.json`. PASS phạm vi M2b.4; full-match và retarget giữ ở M6.
