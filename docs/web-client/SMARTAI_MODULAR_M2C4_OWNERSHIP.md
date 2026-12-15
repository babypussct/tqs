# SMARTAI-MODULAR M2c.4 — Diệt Dực

Canonical `heg__mieyi` thuộc Hegemony, `pkg/jin_zfxp/skills/mieyi.lua`, pin `e8d93acd34a357f96b0105aef7d661708c211626`, blob `b63dc102d7a9f97f8edffabd834165c02db60b2c`. Staging M2c.3 khớp blob luật và 78/78 file AI Lua của working tree trước baseline.

| Surface | Ownership và điều kiện giữ nguyên |
| --- | --- |
| `#heg__mieyi-invoke` | Policy riêng của Diệt Dực tại `Damaged.on_cost`. Dùng bài tay của chính AI, tạo `befriend_attacking` với toàn bộ lá gây sát thương làm subcard. Chấp nhận khi có tối đa một lá gây sát thương và một mục tiêu hợp lệ theo `canUseTo`. Giữ giá trị `false` khi từ chối. |
| Fake reveal sau cost | Khai báo riêng của Diệt Dực. Giữ guard đúng current cost skill, fake skill và prompt rỗng của facade. |
| `#heg__mieyi-use` | `Damaged.on_use` công khai bài tay, chuyển các lá gây sát thương thành Viễn Giao Cận Công và mở dashboard bắt buộc `virtual_viewas`. AI chọn qua `SmartAI:tryOfferedVirtualCard` và strategy của lá đã offer, theo utility, cost, target selection và replay chung. Giữ handler dùng chung tại lớp điều phối. |

Fixture native chạy hai lần sát thương trong mỗi vị trí. Lần đầu giữ hai Slash và xác nhận từ chối. Lần sau bỏ một Slash trước khi kích hoạt, đối chứng invoke và request virtual, xác nhận nguyên liệu vào discard và kết toán rút ba lá cho người dùng, một lá cho mục tiêu. Bài test Wasmoon sẽ kiểm riêng fake reveal. Chốt G5 trước khi chuyển invoke/reveal vào descriptor.

## Lỗi V1 tách sang M4

Control nguyên bản dừng ở `lua/server/card_wire_projection.lua:26` vì luật gọi `room:showCards(player:getCardIds("h"))` thiếu source. Fixture đối chứng truyền chính người sở hữu tại call đó, do vậy route công khai bài và toàn bộ AI vẫn chạy. `pkg/jin_jyzs/skills/bingxin.lua` có cùng dạng call ở source. Cần rà thêm caller này khi sửa V1. Lượt native Diệt Dực chưa xác minh Băng Tâm.

## Nghiệm thu candidate

- Các lượt matched dùng fixture V1 cung cấp source đúng cho `showCards`. Lượt control nguyên bản tái hiện tuple thưa; M4 còn OPEN để sửa và nghiệm thu native V1 không dùng fixture bổ sung.
- Sáu baseline tại `scratch/evidence/smartai-modular-m2c4-baseline-y0s1gjm3/` có 18/18 dấu vân tay và 12/12 kết toán. G5 chốt trước migration tại `baseline-screening-thresholds.json`, SHA-256 `f091165680bfdd1c383ce2671c12bd2db5025d1e320480071d702696b787f37a`. Candidate chính khớp 18/18 dấu vân tay và 12/12 kết toán. Tổng 6 lượt đều có 0 invalid/lỗi worker và bounded GameOver/cleanup. Xem `scratch/evidence/smartai-modular-m2c4-candidate-t46x3a6x/comparison.json`.
- G5 đạt 6/6 median và đủ ba mẫu tài nguyên cùng command mix mỗi vị trí. SmartAI 17/17, Prompt4 5/5. Audit candidate 419 requests và 0 missing. Test Wasmoon kiểm điều kiện mục tiêu hợp lệ, giá trị `false` và fake reveal của Diệt Dực.
- Manifest QA 5.633 mục, MD5 `6050cd4b59241c6f78276f1b66b17267`. Hai ZIP khớp 5.383/5.383 mỗi gói. Tái dựng từ 5.588 file exact pins và delta khớp candidate, cùng release staging. Xem `package-verification.json`, `reconstruction-ledger.json` và [ledger](SMARTAI_MODULAR_M2C4_AI_LEDGER.csv).
