# SMARTAI-MODULAR M2c.3 — Giám Thống và các route dùng chung

Giám Thống (`heg__jiantong`) thuộc Hegemony, `pkg/jin_zqdl/skills/jiantong.lua`, pin `e8d93acd34a357f96b0105aef7d661708c211626`, blob `1a4abcb5cad55390e79b826f35700e8f80b350b7`. File luật trong staging M2c.2 khớp blob tại pin, 77/77 AI Lua khớp staging trước khi dựng fixture.

| Surface | Owner và contract |
| --- | --- |
| `#heg__jiantong-choose` | Giám Thống. `Damaged.on_cost` mở `choose_players_skill` tùy chọn. AI chỉ định điểm cho đối thủ nếu bản thân có ít nhất một trang bị. Điểm là số lá trên tay mục tiêu. Giữ thứ tự chọn và tie-break của helper. |
| `AskForPoxi` type `heg__jiantong` | Giám Thống. `Damaged.on_use` cho đúng người ra quyết định xem nhóm bài tay và nhóm trang bị của họ. Chỉ định giá các lá được phép thấy. Giữ utility, tie-break, `method.feasible`, và cách upstream trao đổi bài. |
| Reveal sau cost | Giám Thống. Hook invoke chỉ dùng khi prompt rỗng, đang xác nhận cost của đúng fake skill. Giữa lúc chọn mục tiêu và lúc trao đổi, reveal vẫn dùng logic chung của engine. |
| `mandatoryDashboard` | Orchestration Hegemony dùng chung cho request có cờ cancelable đúng bằng `false`. Cả hai call site trong handler active giữ nguyên precedence. Sau khi không tìm được strategy hoặc các strategy lần lượt không chọn, fallback mới lấy min card/target bằng lựa chọn enabled. Với joint có `equal`, nâng cả hai min lên max. Không có canonical skill độc quyền. |
| Poxi fallback | Handler chung `HegemonyRequests.choosePoxi` xử lý `AskForCardsChosen` và `heg__zhefu`. Giữ precedence của route theo skill khi trả `""`, chỉ chuyển sang fallback khi trả `nil`. Hai type này chưa nằm trong batch Giám Thống. |

Giữ `mandatoryDashboard` ở lớp điều phối. Di chuyển cả target score, Poxi policy và reveal-after-cost của Giám Thống vào cùng descriptor. Dùng registry theo type chính xác cho Poxi. Registry giữ một hook ở vị trí dispatch hiện tại, và chỉ thiết lập metric skill khi handler đã trả giá trị khác `nil`.

Native pilot chủ tướng đã quan sát ba quyết định đúng thứ tự. Không có trang bị thì trả `no_decision`. Có trang bị thì chọn đối thủ và trao Crossbow lấy Peach + Jink qua Poxi. Fixture xác nhận quan hệ sở hữu bài sau kết toán. Cả hai tướng được lộ trước khi đo. Unit regression kiểm riêng fake reveal và các offer bị ẩn.

## Nghiệm thu candidate

- Sáu baseline tại `scratch/evidence/smartai-modular-m2c3-baseline-gqip8dnd/` có 18/18 dấu vân tay và 12/12 kết toán. G5 chốt trước migration tại `baseline-screening-thresholds.json`, SHA-256 `65ac2715159693e3a0385efcc012fefc01c108f96610ac8545864b6738de7d7b`. Candidate chính khớp 18/18 dấu vân tay và 12/12 kết toán. Tổng 6 lượt đều có 0 invalid/lỗi worker và bounded GameOver/cleanup. Xem `scratch/evidence/smartai-modular-m2c3-candidate-8j9w69ba/comparison.json`.
- G5 đạt 6/6 median và đủ ba mẫu tài nguyên cùng command mix mỗi vị trí. SmartAI 17/17, Prompt4 5/5. Audit candidate 419 requests và 0 missing. Test Wasmoon kiểm route fallback theo `nil`, từ chối offer ẩn và fake reveal của Giám Thống.
- Manifest QA 5.632 mục, MD5 `262dc54cbb144d2dfce2fea16894ed73`. Hai ZIP khớp 5.382/5.382 mỗi gói. Tái dựng từ 5.588 file exact pins và delta khớp candidate, cùng release staging. Xem `package-verification.json`, `reconstruction-ledger.json` và [ledger](SMARTAI_MODULAR_M2C3_AI_LEDGER.csv).
