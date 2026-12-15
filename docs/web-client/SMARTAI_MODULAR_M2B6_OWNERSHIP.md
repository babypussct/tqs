# SMARTAI-MODULAR M2b.6 — Thành Quân và Thức Nhân

Cả hai nguồn luật ở Hegemony pin `e8d93acd34a357f96b0105aef7d661708c211626`. Hai rule runtime khớp Git blob tại pin.

| Canonical | Rule | Surface và precedence |
| --- | --- | --- |
| `heg__chengguan` | `pkg/jin_zfxp/skills/chengguan.lua`, blob `0492060b20f84ea1a29967ef0570d94b7d1be4d6` | `Damaged` đầu tiên trong lượt mở `choose_players_skill`, `#heg__chengguan-choose`. Chỉ chấm điểm đối thủ sống có nhiều bài tay hơn bot, theo chênh lệch số bài. `Damaged` sau lần đầu hỏi người gây sát thương qua `AskForSkillInvoke`, `#heg__chengguan-invoke:<owner>`. Quyết định dựa trên số bài tay của owner so với người được hỏi. `false` là quyết định từ chối. |
| `heg__shiren` | `pkg/jin_zqdl/skills/shiren.lua`, blob `0383d4331bd4158245c3c7d6d80553c266db8b87` | `Damaged` của người khác chưa xác định thế lực mở `choose_cards_skill`, `#heg__shiren-invoke::<target>`. Kiểm `shouldProtect` trước khi tìm hai material hợp lệ qua selector chung. Giữ lọc `expendable`, thứ tự keep value, giới hạn hai lá và chuỗi rỗng từ chối. Rule trao bài kín và rút hai lá. |

Cả hai có metadata reveal-after-cost theo canonical. `SmartAI.acceptedTriggerCost` và mode guard giữ ở coordinator. Thành Quân có invoke theo prompt ngay cả khi người trả lời không sở hữu kỹ năng. Thức Nhân giữ chính sách quan hệ hiện có và không đọc trực tiếp tướng hoặc bài ẩn của mục tiêu. Khi tách module, kiểm cả hai nhánh Damaged của Thành Quân, nhánh bảo vệ hoặc từ chối của Thức Nhân và đường lộ tướng.

## Nghiệm thu

- Baseline M2b.5, 71/71 file AI khớp SHA-256, 18/18 fingerprint và 18/18 effect trong sáu lượt. Smoke đầu chạy ngoài Turn nên truy vấn HistoryTurn không thấy ca Damaged đầu. Fixture chính chạy trong Turn thật. Ngưỡng chốt trước khi sửa runtime tại `scratch/evidence/smartai-modular-m2b6-baseline-98e18xcj/baseline-screening-thresholds.json` SHA-256 `dc2fe39d9e75ddd16a7282d8780769f665aa8caf7286c0bdd57e45ea8c0d1554`.
- Hai module riêng đăng ký target score, invoke theo prompt hoặc material và reveal metadata. Giữ precedence tại Trigger, `false` của Thành Quân và chuỗi rỗng của Thức Nhân. [Ledger](SMARTAI_MODULAR_M2B6_AI_LEDGER.csv) ghi bốn file. SmartAI 17/17, Prompt4 5/5, audit đúng candidate 419 requests và 0 missing. Wasmoon kiểm nhánh Thức Nhân chọn hai Slash và giữ Đào khi `shouldProtect` trả true, cũng như metadata lộ tướng của hai kỹ năng.
- Candidate `scratch/evidence/smartai-modular-m2b6-candidate-urp8cgn7/`: native 6/6, matched 18/18 fingerprint, 18/18 effects, 12 accepted/6 no_decision chủ đích, 0 invalid/worker error, bounded GameOver/cleanup 6/6. Native kiểm hai lần đổi bài Thành Quân và Thức Nhân từ chối. Hiệu ứng native trao hai lá và lộ tướng của hai kỹ năng còn ngoài fixture.
- G5 6/6 median cùng 6/6 giới hạn CPU/RSS trong nhóm request trùng baseline. Tái dựng từ 5.588 file exact pins + delta khớp candidate/rollback. Native manifest 5.627 entry MD5 `b951b90d0d5b0ff085206fe01e586050`; hai ZIP QA/release staging khớp 5.377/5.377 file mỗi gói. Xem `comparison.json`, `package-verification.json` và `reconstruction-ledger.json`.
