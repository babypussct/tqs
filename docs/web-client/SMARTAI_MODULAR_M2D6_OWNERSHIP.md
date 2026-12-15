# SMARTAI-MODULAR M2d.6 — Quan hệ theo prompt

Registry giữ hai tầng đăng ký prompt. Offer sớm tiếp tục trả ngay boolean khi exact key khớp. Key lạ đi tiếp xuống contextualOffer và canonical dispatch. `ld__buyi` khai báo owner kỹ năng và early prompt, không thêm canonical invoke hay reveal profile. Collision giữa early và late prompt được phát hiện ở cả hai thứ tự đăng ký. Các request dùng bài, chọn mục tiêu và Quân Lệnh vẫn qua handler hiện tại.

| Canonical | Exact invoke prompt | Owner và predicate |
| --- | --- | --- |
| `kangkai` | `#kangkai-invoke` | `shared/offered_friend.lua`, đồng phe ở field 3. `#kangkai-self` giữ ở offeredGain. |
| `hs__fenji`, `m_ex__fenji` | `#m_ex__fenji-invoke` | `shared/offered_fenji.lua`, HP của người trả lời > 2 và đồng phe ở field 3. |
| `ld__buyi` | `#ld__buyi-ask` | `skills/ld__buyi.lua`, đồng phe ở field 2 và địch ở field 3. |
| `ty_heg__zhente` | `#ty_heg__zhente-invoke` | `shared/offered_enemy.lua`, địch ở field 2. Các key cũ của policy giữ field 3. |

Exact pin, blob và đường dẫn của năm rule nằm trong [review contextualOffer](SMARTAI_MODULAR_CONTEXTUAL_OFFER_REVIEW.md). KEEP rule, PORT sáu file AI overlay theo [ledger](SMARTAI_MODULAR_M2D6_AI_LEDGER.csv). Source preflight xác minh runtime, QA staging và exact pinned text byte-equal. Khang Khái được chạy trên roster QA dùng Cao Ngang đã đăng ký ngoài pool chính. `m_ex__fenji` có regression exact prompt và provenance. Native dùng variant Hegemony `hs__fenji`.

## Evidence

- Baseline M2d.5 đúng working tree 87/87 AI Lua. Pilot 18/18, matched baseline 54/54 lượt gồm chủ/phó và nhánh âm. Freeze `scratch/evidence/smartai-modular-m2d6-preflight/g5-frozen.json` SHA256 `74e92b55193d2feb7f7dd0f9228bdc56b3f360e04696bf1b7c3467113f7ea149`.
- Candidate syntax Lua 5.4 6/6, SmartAI 17/17, Prompt4 5/5, exact audit 419 requests, 0 missing skill, 0 failure. Runtime và staging 90/90 AI Lua. Native manifest 5.644 entry, MD5 `0dbc35ce0a3879bad5ae30ac3c61cb01`.
- Candidate matched 54/54 quyết định và 54/54 chuỗi hiệu ứng, 0 invalid hoặc worker error. G5 median 18/18. CPU/RSS 54/54 vị trí đối chứng sau bổ sung, ghi đầy đủ 46/54 mẫu chính trong ngưỡng, 7 mẫu khác command mix và 1 outlier CPU Bổ Ích phó 1,04 s trên ngưỡng 0,99 s. Bốn lượt bổ sung đúng mix bù các mẫu CustomDialog. Ba lần đối chứng xen kẽ trên ca Bổ Ích phó cho candidate 0,91–0,92 s; cặp đúng mix 0,91/0,91 s. Seed PRNG toàn cục trong fixture chẩn đoán đưa downstream command mix về cùng tải ở Bổ Ích chủ và Khang Khái chủ, với cả sáu mẫu candidate trong ngưỡng cũ. Giữ nguyên ngưỡng và mọi log lần đầu. Evidence `g5-disposition.json` SHA256 `f6d71743dda3e3c223a57eac8f0a5c4a4aee6cbea712c1a6d235e867d930d721`.
- Packaging PASS. QA/release tái dựng từ 5.588 file pinned với ledger; rollback M2d.5 byte-equal. Native manifest QA 5.644 entry; gateway ZIP 5.394 file/gói byte-equal staging. Candidate tree SHA256 `a7a8efd5d6859bd5b4d92075bafc7f6a628a45ec176d277b33fec04b3a8715f1`; release SHA256 `ece1f331d74f10d4af6bf6669c00c0f97414f512251e4287709c5c205c3ab1f8`. Evidence `package-verification.json` và `reconstruction-ledger.json`.
