# M3a.3 — active damage migration

## 14/12/2026 — SMARTAI M3a.3 migration theo kế hoạch tinh giản

- Tách 4 active profiles và shared active_damage theo ledger 7 file; giữ nguyên factory, công thức điểm và luật pin. SmartAI 17/17, Prompt4 5/5, audit 399 skills/127 decision registrations (0 missing), Lua syntax 7/7 PASS theo lượt chạy migration.
- Native bounded A/B 8/8 lifecycle PASS; 3/4 trace exact, 4/4 effect exact, 0 invalid và 0 worker errors. Zhuwei có offer fingerprint khác dù score/output/effect trùng. Mỗi fixture chỉ 1 lần/lane; chưa chứng minh full match, latency hoặc G5 tương đương.
- Evidence `scratch/evidence/smartai-modular-m3a3-preflight/simplified-20261214/report.json` SHA256 `32958acab8db691615b24da4dce23289b38baf46ae069f088ed0e8398712c275`. CPU user 0,58–0,65 s, sys 0,33–0,35 s; RSS tổng hợp 90,7–91,3 MB; wall có pacing. Không có decision latency samples.
- Candidate dùng frozen M3a.2 control + 7 delta; không đại diện mọi drift working tree/production. Giữ evidence P6/P7, không dùng làm điều kiện khóa theo quyết định 14/12. Chưa commit/push/deploy, không chi phí mới.
- Tiếp theo: ticket chiến thuật riêng Zaoyun, kiểm luật/own-hand/known enemy, rồi kiểm native; full natural match, privacy, latency, clean-pin retarget/rollback vẫn là gate thực tế.

## Provenance / rollback

Rule pin `e8d93acd34a357f96b0105aef7d661708c211626`; rule paths and hashes in SMARTAI_MODULAR_M3_OWNERSHIP.csv. AI overlay pin `3c40e0f8dc54608a3b862c0cfcad80e5e61f5e02`; exact before/after SHA256 in SMARTAI_MODULAR_M3A3_AI_LEDGER.csv. Restore only the two replaced files from frozen M3a.2 control and remove the five added files and corresponding manifest entries, retaining unrelated changes. Rollback recipe documented, not executed against working tree.
