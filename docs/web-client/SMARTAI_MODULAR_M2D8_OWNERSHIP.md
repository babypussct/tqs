# SMARTAI-MODULAR M2d.8 — Trạng thái công khai của mục tiêu

Bốn owner đăng ký exact prompt trong early Registry, giữ boolean kết thúc dispatch và thứ tự trước contextualOffer. Canonical invoke/reveal profile, đường xử lý board choice, discard và generic follow-up giữ như trước.

| Canonical | Exact invoke prompt | Predicate giữ nguyên |
| --- | --- | --- |
| `jianchu` | `#jianchu-invoke` | Mục tiêu địch ở field 2 có trang bị. |
| `kuangfu` | `#kuangfu-invoke` | Mục tiêu địch ở field 3 rỗng tay hoặc AI giữ tối đa một lá. |
| `ty_heg__qiao` | `#ty_heg__qiao-invoke` | Nguồn địch ở field 3, AI nude hoặc nguồn giữ tối đa hai lá. |
| `ty_heg__xibing` | `#ty_heg__xibing-invoke` | Nguồn địch ở field 3, hand + 1 bằng min(HP, 5). |

KEEP bốn rule exact pin từ [review contextualOffer](SMARTAI_MODULAR_CONTEXTUAL_OFFER_REVIEW.md). PORT sáu đường dẫn AI trong [ledger](SMARTAI_MODULAR_M2D8_AI_LEDGER.csv). Pilot native `jianchu` dùng trang bị thật và xác minh board choice lấy đúng lá; `kuangfu` chạy Sát trong Play phase; `ty_heg__qiao` chạy TargetConfirmed; `ty_heg__xibing` kiểm lần dùng Sát đen đầu và đúng một đích. Control và candidate giữ projector đã xác minh ở M2d.7.

## Evidence

- Baseline M2d.7 có 96/96 AI Lua, pilot 16/16, matched 48/48 lượt. Ngưỡng G5 đóng băng trước migration, `g5-frozen.json` SHA256 `921758a0b7dad0ef0b2ad75f73aec10329900b5136f29f7293fc75b686cf2504`.
- Candidate 100/100 AI Lua, syntax 6/6, SmartAI 17/17, Prompt4 5/5, exact audit 419 requests PASS.
- Native matched 48/48 quyết định và 48/48 lượt hiệu ứng, 0 invalid/worker error. Packaging PASS, QA manifest 5.654 mục MD5 `f26c06becbb3b8291d6fed80bb8a2c2d`, bundle QA/release 5.404 file mỗi gói. Tái dựng 5.588 pinned files + ledger và rollback M2d.7 byte-equal.
- G5 OPEN ở 15/16 median và 43/48 vị trí CPU/RSS. Candidate `ty_heg__xibing` nhánh từ chối ở chủ đo 555 µs so với ngưỡng frozen 515 µs. Bốn cặp profile đúng mix cho dispatch median 184 µs control, 153 µs candidate; toàn `makeReply` lần lượt 605 µs và 550,5 µs. Một trong bốn mẫu candidate Xibing nằm trong ngưỡng CPU/RSS. Bốn cặp profile `kuangfu` phó từ chối đều đặt candidate trong ngưỡng CPU/RSS cũ, dù ba cặp chẩn đoán trước đó vượt. `g5-attribution.json` SHA256 `58c42eb47f3a4f9a099b0e8b8164cd674b937aaa93f2a834198675da1c725745`. Có bằng chứng đúng hành vi và dispatch cục bộ nhanh hơn trong phép đo, còn gate thời gian toàn request và tải tài nguyên chưa đạt theo ngưỡng đã freeze.
- Đối chứng 04/12/2026 đóng G5 theo ngưỡng frozen. Median 16/16, CPU/RSS 48/48. Xibing nhánh từ chối ở chủ đạt median 505 µs trên ba cặp đúng binary, trace, hiệu ứng và command mix, ngưỡng 515 µs. Giữ toàn bộ số đo vượt ngưỡng và hai cặp lệch mix trong log. Evidence frozen-recheck-20261204/report.json, SHA256 3a38053e5379720b5258bccbdef07ff4b88bff23927fd7e34076cec26d5471e4.
