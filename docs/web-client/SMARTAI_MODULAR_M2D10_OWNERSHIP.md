# SMARTAI-MODULAR M2d.10 — Card-event invoke

| Canonical | Exact prompt | Owner và predicate giữ nguyên |
| --- | --- | --- |
| `ol_heg__chenggong` | `#ol_heg__chenggong-invoke` | Field 2 là đồng phe, đọc trực tiếp UseCard và có địch trong tos. |
| `ld__fengshih` | `#ld__fengshih-invoke` | CardEffect ưu tiên UseCard, from đồng phe và to hoặc tos[1] là địch. |
| `ld__qiance` | `#ld__qiance-ask` | CardEffect ưu tiên UseCard, bài sát thương có địch trong tos; người trả lời có thể khác owner kỹ năng. |
| `wangliec` | `#wangliec-invoke` | CardEffect ưu tiên UseCard, bài sát thương, weakPlayPhase và địch trong tos có HP ≤ 2. |

Dùng chung `shared/aim_data.lua` chuyển nguyên helper từ facade; mỗi owner đăng ký `earlyInvokePrompt`, giữ quy tắc boolean và precedence. Canonical profile, generic follow-up và rule upstream giữ theo control. Provenance rule tại [review](SMARTAI_MODULAR_CONTEXTUAL_OFFER_REVIEW.md), delta 7 file tại [ledger](SMARTAI_MODULAR_M2D10_AI_LEDGER.csv).

- Freeze control M2d.9 PASS, 103 AI Lua, manifest 5.657 mục. Matched baseline 60/60, trace/effects lặp khớp. Ngưỡng G5 freeze trước migration SHA256 `82daee879803f71e5748eeec86cd49c7ab108a4a115bf575dd799140f25352dd`.
- Candidate 108 AI Lua khớp working runtime/staging và digest manifest AI, syntax 7/7, SmartAI 17/17, Prompt4 5/5, exact audit 419 requests (0 missing, 0 failure) PASS. Matched candidate 60/60, trace/effects 60/60, zero invalid/worker error. Đã đối chiếu tất cả log baseline/candidate, fixture hash và cùng binary ARM64; regression SmartAI/Prompt4 chạy lại ngày 05/12/2026 PASS.
- G5 PASS: median 20/20, CPU/RSS ban đầu 53/60, đối chứng lần một 59/60, cuối 60/60 theo ngưỡng freeze gốc. 36 lượt bổ sung gồm 18 cặp; 13/13 cặp đúng command mix đạt, 5 cặp lệch mix lưu đủ evidence. Final disposition `scratch/evidence/smartai-modular-m2d10-candidate/g5-final-disposition-20261204.json` SHA256 `e77f650e647cb71e834774403e51df65d371404ab24fb9a79612f1be95706c62`. Kiểm lại toàn bộ 7 hash, ngưỡng và kết quả từ log gốc PASS; TCP 19681/9000, UDP 19681 đã đóng.
- Packaging/reconstruction/rollback PASS: 5.588 pinned files + ledger, 7 delta khớp hash; 5.662 manifest entry mỗi cây staging, QA MD5 `f42b9e9b6a8d3b57f803cd9721ec4e8f`, release MD5 `f964bcf5281d0d3aa9ce28f0925dc8ee`; QA/release ZIP 5.412 file mỗi gói. Tải lại qua gateway loopback và đối chiếu toàn bộ bytes/SHA256 PASS. Rollback M2d.9 khớp baseline SHA256 `80fda7b09f2997f5a537f8fa9ba7ac2e07bfadd831fc88e20e6ca8f0ca3becbf`. Manifest working runtime và QA có tập entry khác, 108/108 AI digest khớp; manifest staging được xác minh độc lập.
- **M2d.10 CLOSED — PASS (05/12/2026).**
- Evidence: `scratch/evidence/smartai-modular-m2d10-preflight/` và `scratch/evidence/smartai-modular-m2d10-candidate/`.
