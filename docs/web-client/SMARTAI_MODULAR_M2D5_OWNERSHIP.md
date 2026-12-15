# SMARTAI-MODULAR M2d.5 — Tru Hại và Thông Lệnh

Module `ltk/server/ai/tqsvn/shared/offered_useful_slash.lua` sở hữu hai exact invoke prompt. Registry gọi module sau `offeredGain` và `offeredEnemy`, ngay trước `contextualOffer`. Reveal và chuẩn hóa `main_skill` vẫn chạy trước. Key lạ trả `nil` để đi tiếp. Key khớp trả ngay boolean của `usefulSlash(ai, promptPlayer(ai, prompt, 3)) ~= nil`. Registry từ chối descriptor trùng key. Các nhánh dùng bài vẫn chạy qua handler generic hiện hành.

| Canonical | Invoke prompt | Rule tại pin Hegemony `e8d93acd34a357f96b0105aef7d661708c211626` | Blob |
| --- | --- | --- | --- |
| `m_heg__zhuhai` | `#m_heg__zhuhai-invoke` | `pkg/mobile_heg/skills/zhuhai.lua` | `c6ccf63f0f1d426277ac8c8dc7cd88b1d6e44285` |
| `ld__tongling` | `#ld__tongling-invoke` | `pkg/lord_ex/skills/tongling.lua` | `97efac67f0e76780ae8b33c44a9e3f297f0efaab` |

- **Tru Hại** dùng `EventPhaseStart` ở Finish phase của người đã gây Damage thật trong lượt. Chủ/phó chưa lộ được prelight theo API Hegemony, sau invoke tiến tới `AskForUseCard` theo luật. Chủ/phó đã lộ đi thẳng request dùng bài. Fixture dùng Sát thật, Jink và discard hậu kỳ. Fixture đồng phe kiểm từ chối invoke với cùng trình tự damage/phase.
- **Thông Lệnh** dùng `Damage` thật từ chủ/phó. Rule kết toán Dĩ Dật Đãi Lao và lọc Sát do ghế khác bỏ. Fixture kiểm `userealcard_skill`, offer thật trong discard pile, exclusive target và kết toán Sát qua generic handler. Fixture đồng phe giữ đường Damage và kiểm từ chối invoke.
- KEEP hai rule file, đã đối chiếu exact pin, runtime và native staging. PORT ba đường dẫn AI overlay trong [ledger M2d.5](SMARTAI_MODULAR_M2D5_AI_LEDGER.csv). Runtime manifest cập nhật hash Trigger/Registry và thêm module. Profile canonical, fallback reveal, RNG và access tới bài/tướng ẩn giữ theo contract tại [review contextualOffer](SMARTAI_MODULAR_CONTEXTUAL_OFFER_REVIEW.md).

## Evidence

- Baseline `scratch/evidence/smartai-modular-m2d5-baseline/`. Source freeze 86/86 AI Lua, 5.640 manifest entry, native 30/30, 48 decision traces qua 10 ca. `g5-frozen.json` SHA256 `8d3bc41150596e8e94a99ac0085be8c9de2109a16a4b7f2b9763716166812fa6`. Đo quyết định qua `makeReply()` thật trên cùng binary; CPU/RSS đối chiếu theo command mix.
- Candidate `scratch/evidence/smartai-modular-m2d5-candidate/`. Working tree và staging 87/87 AI Lua. Syntax Lua 5.4 3/3, SmartAI 17/17 và Prompt4 5/5. Exact audit 419 requests, 0 missing skill, 0 failure. Native manifest 5.641 entry, MD5 `11ab5407e309ffbcee7ee88b8862cc63`.
- Matched candidate 30/30 lượt, 48/48 quyết định, 30/30 effect sequences. 0 invalid/worker error. Ba lượt có fallback `CustomDialog` ngoài target được giữ trong evidence quyết định. Ba lượt bổ sung có command mix đối chứng và cùng trace/effect. Bounded GameOver và cleanup PASS 33/33, G5 median 16/16 và resource 30/30 cùng mix. Evidence `g5-comparison.json`.
- Packaging PASS. Tái dựng QA/release từ 5.588 pinned files và ledger. Rollback QA/release byte-equal M2d.4. Gateway ZIP QA/release 5.391 file mỗi gói, byte-equal staging. QA tree SHA256 `9d1fda58dfb3f9db5c9927df55524077dc63b66908a98ba002ae8173b3cf20b3`; release tree SHA256 `254f4a274dda5c8b0b16eb6fd1fbdfdd1471b000b9fb87e713189f80ff3cffe3`. Evidence `package-verification.json` và `reconstruction-ledger.json`.
