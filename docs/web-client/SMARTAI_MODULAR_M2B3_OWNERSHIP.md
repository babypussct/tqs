# SMARTAI-MODULAR M2b.3 — Khiêu Biến

| Canonical ID | Provenance | Dispatch |
| --- | --- | --- |
| `qiaobian` | shzl `pkg/mountain/skills/qiaobian.lua`, pin `a6743be11ac36db4efb57c5c2546102e2be805a0`, blob `686bf6c40fbe1cabebc4580a256f7db1038de289`, runtime trùng blob. | `#qiaobian-invoke:::phase`, `#qiaobian-choose`, `#qiaobian-move` và reason `qiaobian`. |
| `jianan__qiaobian` | Hegemony `pkg/power/skills/qiaobian.lua`, pin `e8d93acd34a357f96b0105aef7d661708c211626`, blob `7edc95d007415f0bd9c4019ca2eb1539182d7930`, runtime trùng blob. Được cấp qua Kiến An `pkg/power/skills/jianan.lua`. | `#jianan__qiaobian-invoke:::phase`, `#jianan__qiaobian-choose`, `#jianan__qiaobian-move` và reason `jianan__qiaobian`. |

Hai rule dùng `EventPhaseChanging`. Hook `discard_skill` giữ điều kiện có bài phán xét ở Judge, hai đối thủ có bài ở Draw, bài tay > HP+2 ở Discard. Play trả chuỗi rỗng. Chọn cost qua selector chung với keep-value và expendable. Hook `choose_players_skill` chọn đối thủ theo số bài tay. Giữ cùng scorer cho các consumer Tập Kích trong target map chung, chỉ đọc số bài công khai.

`AskForCardChosen` đi qua generic SmartAI, lấy bài tay bằng opaque sentinel `-1`. `choose_players_to_move_card_in_board` và `AskForMoveCardInBoard` giữ owner generic trong SmartAI, dùng tính hợp lệ và giá trị của bài công khai. Native fixture chạy bốn pha thật cho mỗi canonical ID, sau đó mở hai request di chuyển bài bằng Room API riêng vì AI hiện từ chối bỏ Play. Fixture cấp bản Kiến An trực tiếp qua API engine để thử skill đã được cấp. Bước trao skill trong rule Kiến An thuộc scope riêng.

## Nghiệm thu

- Baseline M2b.2, 67/67 file AI trùng SHA-256. Sáu lượt chủ/phó, 108/108 fingerprint theo slot và 60/60 effects. Khi chạy hai biến thể liên tiếp, fixture ghi rõ owner nguồn để đưa bài phán xét từ người nhận lần trước về người chạy lần sau. Ngưỡng chốt trước sửa runtime tại `scratch/evidence/smartai-modular-m2b3-baseline-yzgur598/baseline-screening-thresholds.json` SHA-256 `09196766475c6054ee5fd9903ae081be9df9327b7246e2beb5172223392a5504`.
- Hai owner đăng ký discard/target riêng. Score số bài tay đối thủ dùng chung với Tập Kích. Giữ generic hidden-card/board-move và precedence của discard. [Ledger](SMARTAI_MODULAR_M2B3_AI_LEDGER.csv) ghi 5 file. SmartAI 17/17, Prompt4 5/5, audit đúng candidate 233 tướng, 419 requests và 0 missing.
- Candidate `scratch/evidence/smartai-modular-m2b3-candidate-wdcugz0i/`: sáu lượt chính 108/108 fingerprint, 60/60 effects, 96 accepted/12 no_decision chủ đích trong trace, 0 invalid/worker error. Ba lượt phó lặp thêm 54/54 fingerprint và 30/30 effects; GameOver/cleanup 9/9.
- G5 ban đầu 35/36 median, phó index 5 opaque card choice 536/534 µs. Ba lượt phó lặp độc lập cùng ngưỡng và candidate, index 5 median 447 µs, phó 18/18 đạt. Chủ 18/18 ở bộ chính. RSS/CPU đạt ở cả 9 lượt cùng command mix. Giữ `comparison.json` và `comparison-recheck.json`. G5 PASS kiểm lặp.
- Exact pin + delta từ 5.588 file tái dựng khớp candidate/rollback. Manifest QA 5.623 entry, MD5 `55214187c47e0f921ea5b0e6f5592c2b`. Hai gateway ZIP QA/release staging khớp 5.373/5.373 file mỗi gói. Xem `package-verification.json` và `reconstruction-ledger.json`.
