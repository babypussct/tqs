# SMARTAI-MODULAR M2d.11 — Aggregate nhiều mục tiêu

| Canonical | Exact prompt | Owner và predicate giữ nguyên |
| --- | --- | --- |
| `heg__luanchang` | `#heg__luanchang-invoke` | Current là địch, tổng -attitude với trọng số HP ≤ 1 lớn hơn 1, current có ít nhất 2 bài tay. |
| `ld__juejue` | `#ld__juejue-invoke` | HP bản thân > 2, excess = hand − HP ≥ 2, tồn tại địch có HP < excess. |
| `ld__juejue` | `#ld__juejue-damage` | Field 4 là n (mặc định 0); tổng -attitude có trọng số HP ≤ 1 của mục tiêu còn sống, khác self và HP < n lớn hơn 0. |
| `hengzheng` | `#hengzheng-invoke` | Ít nhất hai địch chưa all-nude. |

Registry hỗ trợ `earlyInvokePrompts` cho nhiều exact prompt thuộc cùng owner, giữ kiểm tra đăng ký trùng và precedence. Facade bỏ bảng contextualOffer đã chuyển hết. Provenance rule tại [review](SMARTAI_MODULAR_CONTEXTUAL_OFFER_REVIEW.md), delta 5 file tại [ledger](SMARTAI_MODULAR_M2D11_AI_LEDGER.csv).

- Freeze M2d.10 PASS, 108 AI Lua, 5.662 manifest entry. Pilot 16/16, matched baseline 48/48 (16 ca × 3), 60 quyết định exact, zero invalid/worker error. Ngưỡng G5 freeze trước migration SHA256 `eec2823da8e6295251972e0e512e6f42335d8b40cfe87daa6f1dc1d6f5616d25`.
- Candidate 111 AI Lua, 2 file sửa và 3 file thêm. Working runtime/staging khớp 111/111 SHA256 và working manifest 111/111 AI digest. Lua 5.4.9 syntax 5/5 chạy lại PASS, SmartAI 17/17, Prompt4 5/5, exact audit 419 requests, zero missing/failures theo log đã kiểm. Native candidate 48/48, trace/effects 48/48, 60/60 exact decisions, zero invalid/worker error. Cùng binary ARM64 SHA256 `6432e4d7a05067ecf885c3d58c63f4f8bc8916c8ef92126a54b05ecd65b5cb0e`.
- G5 PASS: median 20/20; CPU/RSS ban đầu 43/48, sau 10 cặp 47/48, sau 4 cặp tập trung 48/48. Tổng 28 lượt bổ sung, 14 cặp, 9/9 cặp cùng command mix đạt và 5 cặp lệch mix giữ nguyên evidence. Ca `hengzheng-accept-deputy` ban đầu CPU 1,05 s vượt ngưỡng 1,03 s; đối chứng tập trung có ba cặp đúng mix với CPU 0,98/0,97/0,99 s và RSS 91.291.648/90.947.584/91.275.264 B ≤ 92.422.144 B. Fallback biến động ở CustomDialog, exact invoke và effect vẫn khớp. Kiểm lại 124 log matched/đối chứng, fixture, hash và ngưỡng từ baseline PASS. TCP 19681/9000, UDP 19681 đã đóng. Final disposition `scratch/evidence/smartai-modular-m2d11-preflight/g5-final-disposition-20261205.json` SHA256 `5cbbd1c634b089c6230a30cf74454a30c304f3acb228750b887ed8a9d236393f`.
- Packaging/reconstruction/rollback PASS: 5.588 file pin + delta chain, 5 delta AI khớp hash, 5.665 manifest entry mỗi cây, QA MD5 `43c8ff1b69d56f9959e96ad80a432baf`, release MD5 `4873756201a5479e67556bd763651a92`, QA/release ZIP 5.415 file mỗi gói. Tải lại qua gateway loopback, đối chiếu toàn bộ bytes/SHA256 và cleanup PASS. Candidate tree SHA256 `fcca31bd8f2e60cb4d022e8759d935a87c70f46cd6c7c1b9d4d85dd3c51e529c`; rollback M2d.10 khớp baseline SHA256 `8c7c4f0862758aa4bc9b171415a5212279d494182d70a6fbc4c2c9087eda023d`. Manifest staging được xác minh độc lập.
- **M2d.11 CLOSED — PASS (05/12/2026).** Evidence: `scratch/evidence/smartai-modular-m2d11-preflight/`. Nghiệm thu native bounded local; chưa commit/push/deploy.
