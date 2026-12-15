# SMARTAI-MODULAR M2c.6 — Tửu Thi

Canonical `ol_heg__jiushi` thuộc Hegemony Online, `pkg/online_heg/skills/jiushi.lua`, pin `e8d93acd34a357f96b0105aef7d661708c211626`, blob `9a06504b6cad26c2a24a4cad2e067c78b5138938`. Staging M2c.5 khớp blob luật và 81/81 file AI Lua của working tree trước baseline.

| Surface | Contract |
| --- | --- |
| `#ol_heg__jiushi-invoke` | `GeneralRevealed.on_cost` hỏi khi người đang có lượt được phép dùng Tửu. AI đọc người đích ở phần 3 của prompt và chỉ chấp nhận nếu là bạn, gồm bản thân. `GeneralRevealed.on_use` dùng Tửu ảo qua luật upstream. |
| `#ol_heg__jiushi-recast` | `Damaged.on_cost` hỏi dashboard chọn bài khi cả hai tướng đã lộ. Upstream offer bài tép trên tay hoặc trang bị. AI chọn một lá enabled theo keep value có lọc expendable, giữ Peach, Tửu và Jink. Khi chấp nhận, luật recast rồi úp đúng tướng sở hữu. |
| Fake reveal sau cost | Khai báo thuộc Tửu Thi. Giữ guard current cost skill, fake skill và prompt rỗng của facade. |
| Dispatch | Tách cả hai prompt và reveal vào descriptor. Giữ `false` khi từ chối invoke, `""` khi bỏ recast và `nil` khi không có ownership. Giữ shared friend, prompt player và card selector. |

Fixture dùng Tào Thực ở đúng chủ hoặc phó tướng. Khi lộ Tào Thực trong lượt đối thủ, xác nhận người có lượt không được Tửu. Khi lộ tướng còn lại trong lượt chủ kỹ năng, xác nhận hiệu ứng Tửu. Sau đó chịu sát thương với Tửu tép và kiểm từ chối recast, rồi thêm Slash tép và kiểm recast đúng lá, rút bù một lá và úp đúng Tào Thực. Lượt chẩn đoán đầu dùng Jink tép, không có lá này trong bộ bài staging nên loại khỏi baseline.

## Evidence và gate batch (03/12/2026)

- Baseline `scratch/evidence/smartai-modular-m2c6-baseline-99948i12/`: 81/81 AI Lua khớp working tree; 6/6 native chủ/phó, 24/24 fingerprint, 24/24 hiệu ứng. Fixture chẩn đoán thay số bài tay hardcode bằng số bài ngay trước recast; giữ kiểm tra discard, Tửu, úp đúng slot và rút bù. Dùng cùng fixture cho candidate. AI giữ lựa chọn một lá tép theo policy cũ dù luật cho phép nhiều lá; không thay chiến thuật.
- Freeze `baseline-screening-thresholds.json` SHA256 `24e9146a3b9d52388040df28221dca70294be5f747ecfa5b40b042dfc28c0459`; native SHA256 `6432e4d7a05067ecf885c3d58c63f4f8bc8916c8ef92126a54b05ecd65b5cb0e`.
- Candidate `scratch/evidence/smartai-modular-m2c6-candidate-esvrhre4/`: SmartAI 17/17, Prompt4 5/5, Lua 5.4 syntax 3/3, exact audit PASS 419 requests, 0 missing/failures. Native 6/6, fingerprint/effects 24/24 mỗi loại; 0 invalid/worker error; bounded GameOver và independent cleanup 6/6. G5 8/8 median: chủ 232/354, 142/249, 636/704, 677/745 µs; phó 221/332, 140/250, 617/857, 619/726 µs (median/ceiling); tài nguyên 6/6 cùng command mix. Xem `comparison.json`.
- Tái dựng candidate/rollback từ 5.588 file exact pin + ledger PASS; QA manifest 5.636 entry MD5 `18355dcb80cd279deba3654853b37a22`; QA/release bundle khớp 5.386/5.386 file từng gói. Candidate tree SHA256 `fad15071da74463a702c1bac265a3be490170d4961de24e21b3b7b3f27bfcf5d`; release tree SHA256 `01f9892952738d9c8abf58c217c663b0220f8409de4f8d0f638b389517712b92`. Xem `package-verification.json` và [ledger](SMARTAI_MODULAR_M2C6_AI_LEDGER.csv).
- GO M2d sau khi review nhóm simple gain/retaliation/enemy/friend theo canonical owner và precedence. Kết quả bounded không đóng G5 toàn ván/G7 M6. Pin giữ nguyên.
