# SMARTAI-MODULAR M3a.2 — Active resource support profiles

06/12/2026 — Source migration, matched native trace/effect, regression, audit và packaging PASS; G5 V2 PASS và candidate acceptance PASS giới hạn batch theo quyết định A; G5 historical/causal attribution OPEN.

## Control và provenance

Control là bản QA M3a.1 đã nghiệm thu, copy độc lập tại `scratch/evidence/smartai-modular-m3a2-preflight/frozen-control/`. Kiểm mới 5.685/5.685 package file với candidate và reconstructed QA, tree SHA256 `11bd4f47e2bfc6abf14b9a31ccb2992c6db42b8bc827d11410517792dc297511`, 5.669/5.669 manifest entry (kiểm cả tập đường dẫn và MD5 nội dung), manifest MD5 `a42d22ed6cc40fe4419fa23b3ab7e67e`, 115/115 AI Lua với workspace và identity M3a.1. Native ARM64 SHA256 `6432e4d7a05067ecf885c3d58c63f4f8bc8916c8ef92126a54b05ecd65b5cb0e`. Evidence `source-freeze.json` SHA256 `e260ffed987a1b53c947b7d79b29a3b270cbe4351ea3d02d923346e236fa652e` chứa từng file, rule, binary và digest evidence M3a.1.

Core pin `3c40e0f8dc54608a3b862c0cfcad80e5e61f5e02`; Hegemony pin `e8d93acd34a357f96b0105aef7d661708c211626`. Cả ba canonical rule có blob và SHA256 trùng inventory M3, exact pin, working và frozen control.

| Canonical ID | Rule path (hegemony/pkg/) | Git blob | AI profile hiện tại |
| --- | --- | --- | --- |
| `heg__sanchen` | `jin_jyzs/skills/sanchen.lua` | `828ed195866f25ffc59cac1bc961f2ca4e592731` | Self 45; friend có ít nhất hai bài tay 30; còn lại 0. |
| `heg__shunfu` | `jin_zqdl/skills/shunfu.lua` | `87858ccb74d706f6acfb7df3949290df23768c41` | Tất cả target là friend thì `105 * #targets - 175`; còn lại 0. |
| `ld__qingyin` | `lord_ex/skills/qingyin.lua` | `24569ea5febf00a67fccfc300ffeed870592207d` | `-240` cộng 310 với friend cùng phe đang wounded có HP ≤1, hoặc 135 nếu HP cao hơn. |

Chọn ba profile hỗ trợ tài nguyên không có material/interaction trong AI. Chúng đại diện cho một target, nhiều target và không target. Owner hiện tại `hegemony_active.lua` (`profiles` hoặc `additionalProfiles`); dự kiến mỗi canonical có một file `tqsvn/skills/<canonical_id>.lua` và registration duy nhất tại registry. `ol_heg__sanchen` đã có owner riêng từ M3a.1; rule và score khác với `heg__sanchen`.

## Dependencies, precedence và native pilot cần đạt

| Skill | API/luật và downstream | Fixture baseline dự kiến |
| --- | --- | --- |
| `heg__sanchen` (`heg__duyu`) | `H.allGeneralsRevealed`, `@@heg__sanchen_used-phase`, `getHandcardNum`, `isFriend`, `drawCards(3)`, compulsory `askToDiscard` / `#heg__sanchen-discard`, `H.hideBySkillName` khi trùng loại bài. | Chủ/phó: self, friend, cancel khi self bị mark và các target còn lại không có score dương; effect draw/discard, mark, hide đúng slot khi trùng loại, giữ reveal khi ba loại khác nhau. |
| `heg__shunfu` (`heg__simayi`) | `HistoryGame`, 1–3 target khác self có kingdom `unknown`, `table.every`, `isFriend`; draw 2, `sortByAction`, `askToUseCard` / `#heg__shunfu-slash` (bypass distance/time, extraUse, disresponsiveList). `heg__jiaping` / `sishiling_other&` có đường cấp offer compulsory sau bỏ phó tướng. | Chủ/phó: natural cancel với unknown target; noncancelable legal selection qua đường Sishiling nếu fixture có thể dựng đúng luật, score/tie theo thứ tự offer, draw và Slash accept/cancel. `isFriend` chỉ true với relation state friend; other-seat unknown giữ state unknown trong faction inference. Giữ score 0 và hành vi compulsory, không giả mạo phe để tạo accept. |
| `ld__qingyin` (`ld__liuba`) | `HistoryGame`, `room.alive_players`, `isWounded`, HP, `H.compareKingdomWith`, `isFriend`; `recover(1)`, `H.inGeneralSkills` / `H.removeGeneral` đúng chủ/phó. | Chủ/phó: critical friend accept, score > 0 khi cancelable, cancel ở trạng thái không đủ lợi ích; xác nhận HP và đúng tướng bị loại. Kiểm self và quan hệ phe chưa rõ đúng contract. |

Giữ `SmartAI:findStrategyOfSkill` skeleton precedence (reuse, reverse order, matchContext), mode `new_heg_mode`, Prompt4 baseline guard, fallback `nil`, factory/cache, `use_priority=4`, `value > bestValue`, target selection giới hạn 48 và replay/feasibility. Giữ ngưỡng 0 cho cancelable và `-math.huge` cho compulsory, giữ RNG/offer order và không đổi chiến thuật. Các request downstream dùng handler hiện hành; nếu phát hiện branch chuyên biệt phải review ownership trước khi tách. Existing SmartAI test có Qingyin accept/cancel, Shunfu cancel và grouped legal-reply; cần bổ sung coverage riêng trên frozen control trước migration.

## Giới hạn và bước tiếp theo

Working manifest 5.637 entry khác QA control 5.669 entry (32 chỉ có trong QA, 97 shared hash khác). AI Lua 115/115 và ba rule đã đối chiếu byte; dùng frozen QA manifest cho native, giữ nguyên drift hiện có. `ld__yigui` và `turban_shell_cup_skill&` nằm ngoài batch này, vẫn cần review trước batch liên quan. Chưa migration AI hoặc đổi rule/pin. Revised QA control riêng đã được sử dụng để freeze baseline sau khi sửa CardWire. Bước tiếp theo chuyển ba canonical owner, giữ score/precedence/replay/offer order, cập nhật registry/ledger/manifest, chạy regression/exact audit và matched candidate 63 lượt theo freeze. G4/G5/G7 tích hợp M6 vẫn OPEN.


## Native pilot và matched baseline — 06/12/2026

- Pilot 21/21: 16 ca chủ/phó, 4 ca Shunfu đảo/thứ tự thuận ở cả hai slot, 1 ca Sishiling. Log Shunfu reverse deputy đã hoàn tất PASS, input/score khớp forward, output đổi theo offer. Pilot evidence `native-pilot-verified.json` SHA256 `0833273ac727702386db7254a351b930c19635db77c9ae62443c56b4098d1fab` (hai control).
- Sishiling public `sishiling_used` yêu cầu allowlist năm tên skill theo producer pin; control revised chỉ đổi `packages/freekill-core/lua/server/card_wire_projection.lua`. Frozen M3a.1 gốc vẫn đúng identity; revised manifest MD5 `57e70c9e32f5e4a96c4a6f98408e7485`, freeze SHA256 `835b8617ebdcf08991fe42c8471d191d70ce7462d810fa05ec1016970217b29d`. Không đổi AI hay rule.
- Matched baseline 63/63 trên revised control (21 × 3), 63/63 trace/effect khớp pilot, 509 request, 92 fallback, 0 invalid/worker error, bounded GameOver và cleanup PASS. Lua syntax 21/21 và SmartAI 17/17 chạy mới PASS. `matched-baseline.json` SHA256 `0811453b61b91e0f1639e42abda54112df6a83c40dab28024cf68caece2070ab` lưu ngưỡng decision theo fixture và CPU/RSS theo fixture/command mix. Evidence nằm tại `scratch/evidence/smartai-modular-m3a2-preflight/`; `verify-baseline.py` kiểm lại freeze và 63 log.
- G5 freeze giữ cả mẫu Qingyin cancel deputy 5.979 µs, ngưỡng 11.493 µs theo công thức đã chọn. Có 3/24 nhóm tài nguyên một mẫu; cần candidate disposition nếu khác command mix hoặc vượt ngưỡng. Chưa nghiệm thu candidate.

## Source migration và candidate verification — 06/12/2026

- Ba canonical owner đã chuyển đến `tqsvn/skills/heg__sanchen.lua`, `tqsvn/skills/heg__shunfu.lua`, `tqsvn/skills/ld__qingyin.lua` (score ở dòng 6 mỗi module), registration `tqsvn/registry.lua` dòng 68–70. Đối chiếu trực tiếp diff với revised control: chỉ xóa ba profile cũ, thêm ba registration và module tương ứng; score/điều kiện giữ nguyên. Factory, cache, precedence và replay ở `hegemony_active.lua` giữ nguyên. Cập nhật đúng ba dòng trong `SMARTAI_MODULAR_M3_OWNERSHIP.csv`; cột native_matched ghi parity trace/effect đã đạt. [Ledger 5 file](SMARTAI_MODULAR_M3A2_AI_LEDGER.csv) ghi delta với exact core pin. Projector Sishiling thuộc CardWire QA/control riêng, không phải AI owner: source `deploy/freekill-native/qa/card-wire-projection.lua`, SHA256 `ae5f80052ceb9200c54faf9d0c569b108bd48a2cd6b7f7fa95b14a72a6523f77`, producer pin Hegemony như mục trên; ghi delta riêng trong `reconstruction-ledger.json`.
- Kiểm mới 118/118 AI Lua workspace = candidate, 5/5 SHA256 ledger và MD5 working manifest. Working manifest 5.640 entries, SHA256 `610bc4540b7d89082c214f8e35c6e6c2a81d4c50cd50a4b7b566dc9faf11d295`; QA manifest 5.672 entries. Candidate tree SHA256 `c961d3ef2f8fd3522eb6c4a8466e6da07bff16ea1e9e0321f0c43c14ddef8684` (5.688 package files). Lua 5.4 syntax 5/5, `npm --prefix game/web run test:smart-ai` 17/17, `npm --prefix game/web run test:prompt4` 5/5 và exact candidate audit 419 request sites, 0 missing/0 failures, chạy mới PASS. Audit recheck `candidate-exact-audit-recheck-20261206.json` SHA256 `7a5f6a13203cff40ac753cddbe416c3bc4bfcc087ae708f6921c7d4743de78f9`.
- Matched native candidate 63/63 (21 fixture × 3): 63/63 trace/effect đúng freeze, 524 request/99 fallback/0 invalid/0 worker error, 63/63 bounded GameOver/cleanup. G5 decision median 21/21, candidate decision 312–1.672 µs, CPU 0,86–1,04 s, RSS 89.489.408–93.536.256 B. Evidence `matched-candidate.json` SHA256 `5e3ac89770466a7063b985945cbf403d95f9fd2c340587b6931fd96d06f8c234`. Tài nguyên lần đầu 53/63, 10 mix ngoài freeze; không có overrun trong 53 lượt có stratum.
- Reconstruction từ 5.588 exact-pin files + cumulative reviewed deltas, projector riêng và ledger M3a.2; QA/release byte parity, native manifest 5.672 entries và ZIP loopback gateway 5.422 files mỗi gói PASS. QA ZIP SHA256 `6f11764fb3b7244d2a8db454348bd761ce811327c6f02e51e7485ffabcb3120f`, manifest MD5 `a17645fde081a99c6f0218c3004d78c2`; release ZIP SHA256 `65682d652f57346e821d42f1b9f3a2d8bdcd9b91534501c465e51a71bccb2044`, manifest MD5 `fd1c836e4f1af533a914167334f53086`. Release tree SHA256 `1e1306ce9bd59ef4c179d7dd08bbc13cf630de5766bc5f28625f5a12698b4dcf`; rollback identity M3a.1 `11bd4f47e2bfc6abf14b9a31ccb2992c6db42b8bc827d11410517792dc297511`, revised control `47b1126975d4d4d936de9ddf1adbb0a2f888fb2c5b5dfba77b0076bf71b51a27`. `package-verification.json` SHA256 `a042a7e957451bf8bf4c7078964f9abca0a01cf18d33ee34f5ae1fb4bd3e6779`; `reconstruction-ledger.json` SHA256 `0cfaad4f150fc052920c0ae32adc224011b1673df96da04032f850a441f4cb8e`. Dùng lại recipe M3a.1 trên candidate hiện tại; local QA/release artifact, không deploy.

## G5 resource đối chứng

18 cặp control/candidate tuần tự với frozen fixture/binary/limits, tối đa 8 cặp/fixture, giữ toàn bộ 36 log: 8/8 cặp eligible đạt ngưỡng, 10 cặp không đủ điều kiện. Resource disposition 61/63, hai vị trí 1 và 2 của `shunfu-order-forward-deputy` còn OPEN. Cặp 5 của fixture này có candidate CPU 1,12 s > ngưỡng 1,03 s (15 request/3 fallback), RSS đạt; control khác mix nên cặp không eligible. Cặp 2 `shunfu-order-reverse-main` có control CPU 1,04 s > 0,99 s, candidate đạt. Lưu cả hai ngoại lệ. Không nới ngưỡng G5. `g5-final-disposition-20261206.json` SHA256 `bccd34426fa9c2df7c9dfe2551ed76a2c2d7a2ac802cae2f4e3e5fb7389395db` kiểm 162 log. Runner thoát 1 do TCP 9000 TIME_WAIT ở bind cuối; `lsof` không listener, TCP connect refused, UDP bind và thư mục tạm absent. Sửa cleanup probe theo runner (connect check và SO_REUSEADDR cho TCP), `--verify-only` PASS, không sửa kết quả test.

Rà nguồn exact control: `GameLogic:run()` gọi chooseGenerals trước `GamePrepared` (nơi fixture mới áp seed/roster). `HegLogic:chooseGenerals()` shuffle và initial CustomDialog trước seed. Đây là nguồn biến thiên có căn cứ cho workload trước fixture; chưa xác định nguyên nhân toàn bộ downstream request khác nhau hoặc mẫu CPU 1,12 s. Focused recheck riêng giữ nguyên frozen limits và yêu cầu 2 cặp eligible riêng, trong đó ít nhất 1 cặp cùng stratum CPU overrun; giới hạn 12 cặp, dừng nếu có candidate known-stratum overrun mới. Tất cả log cũ giữ nguyên. Xem `resource-focused-20261206/plan.json`. G5 integrated M6 và full-match/production/device vẫn OPEN.


Focused recheck hoàn tất 12/12 cặp (24 log, chạy lại `python3 scratch/evidence/smartai-modular-m3a2-preflight/focused-resource-recheck.py --read-only` xác minh độc lập). 0 cặp eligible: 8 cặp có cùng mix 10 request/2 fallback ngoài freeze, 4 cặp khác mix. Candidate cặp 2 và 7 đúng stratum overrun cũ (15 request/3 fallback), CPU 0,98/0,97 s, RSS 93.175.808/93.470.720 B, dưới ngưỡng 1,03 s/94.257.152 B; control khác mix. Không có candidate known-stratum overrun mới; mẫu 1,12 s ban đầu còn chưa được disposition. `resource-focused-20261206/report.json` SHA256 `1b88c3a4fff82cafba638f1b465d3ca12d4e46496f7b57a70fdf4931b052b19f`, plan SHA256 `f6bf73aff0f49ef9c854b2f77e145d0332a2e05b5c839adb9ce8ba22252d3216`. Tổng 186 log matched và recheck (63 baseline + 63 candidate + 60 đối chứng); TCP 19681/9000, UDP 19681 và thư mục QA tạm absent PASS. G5 resource giữ 61/63, decision median 21/21; M3a.2 OPEN. Dừng lặp ngẫu nhiên theo cap đã ghi. Bước tiếp theo: kiểm soát RNG/initial general-selection tại biên QA trước chooseGenerals, lập protocol qualification riêng trước khi chạy, so exact control/candidate cùng fixture, trace/effect và frozen stratum; giữ mọi mẫu cũ và ngưỡng gốc. Nếu workload mới ngoài freeze, ghi diagnostic riêng và giữ gate OPEN cho đến khi có evidence tương đương. Không đổi luật/AI/pin để lấy PASS.


## RNG qualification diagnostic — 06/12/2026

Protocol `resource-rng-qualification-20261206/plan.json` (SHA256 `3c7a3e47824ef7b0b3fef18fd2dd4e8e8c2b00cffc5d5f9f858865d9f1c99d72`) cố định 2 cặp ABBA và seed 1780420130. Fixture QA riêng seed room/Lua RNG trước `chooseGenerals()`, sắp thứ tự tên general trước room shuffle với cùng eligibility và dedup trueName; dùng original `askToChooseIniticalGeneral`, ghi hash tổng hợp. Không đổi production AI/rule, control/candidate package hoặc ngưỡng freeze. Fixture SHA256 `df35397902e9376ad77a81a4ef6ccacf3bc4783a54cca0e055382441e9848888`, runner `5adf7614383141080320abeb1929b51793569f25157bb78853d79811d27d8974`.

| Lượt | CPU (s) | RSS (B) | Decision (µs) | Frozen stratum |
| --- | ---: | ---: | ---: | --- |
| Control 1 | 0,97 | 91.635.712 | 1.318 | Ngoài freeze |
| Candidate 1 | 0,99 | 91.602.944 | 425 | Ngoài freeze |
| Candidate 2 | 0,93 | 91.570.176 | 1.084 | Ngoài freeze |
| Control 2 | 0,96 | 91.897.856 | 1.075 | Ngoài freeze |

Cả bốn lượt khớp initial pile 193/digest `f73ef797`, offer 35/digest `561f85cf`, seat shape `f1c05431`, initial result 7/digest `e3299fcb`, frozen trace/effect và full command mix. Mix 10/2: CustomDialog 5/0, AskForUseActiveSkill 3/2, AskForChoices 1/0, AskForUseCard 1/0. 0 invalid/worker error, 4/4 bounded GameOver/cleanup. Native manifest MD5 revised `57e70c9e32f5e4a96c4a6f98408e7485`, candidate `a17645fde081a99c6f0218c3004d78c2`. Decision cả 4 dưới 1.641 µs. Frozen resource strata 10/3 và 15/3 không khớp; 0/2 eligible, G5 resource vẫn 61/63. Overrun 1,12 s giữ nguyên.

Verifier `python3 scratch/evidence/smartai-modular-m3a2-preflight/resource-rng-qualification-20261206/verify.py --read-only` PASS trên 4 log, SHA256 baseline/fixture/previous reports, manifest MD5 và độc lập cleanup TCP/UDP/temp dir. `report.json` SHA256 `f5747746d5ace4e5856cd952bca8e690d07d2f55cbe82c9544e0dd5e7207790c`. Tổng 190 log native gồm 4 diagnostic.

Exact source cho thấy attachSkillToPlayers xảy ra trước GamePrepared, cùng initial selection. `SmartAI:handleCustomDialog()` ghi fallback `no_decision` nếu `GeneralPair.choose()` không có reply. Đây là điểm cần phân loại theo phase/request; chưa xác định nguồn 5 request tăng thêm ở 15/3 hoặc nguyên nhân CPU 1,12 s. Freeze cũ không có initial fingerprint/provenance từng request nên chưa đủ bằng chứng để tái dựng exact workload. Tiếp theo review bounded metadata trước/sau GamePrepared, xác định nguyên nhân và predeclare protocol offer/state hợp lệ theo frozen stratum 15/3, giữ mọi log và ngưỡng. Không ép fallback hoặc tìm seed để lấy PASS; nếu không chứng minh được tương đương thì giữ OPEN. Không dùng M3a.2 làm accepted control.


## Phase provenance diagnostic — 06/12/2026

Protocol riêng `resource-phase-provenance-v2-20261206/plan.json` SHA256 `a39911ca0e7f7f1da8bdf53b447c19e11fb546ca3065e2c0b138f48b4d1d9233`: fixed control, fixed candidate, một natural control; request cap 64, exact manifests/binary, real AI handler, sanitized phase/ordinal/command/reason/allowlisted source/cost. V1 startup lỗi `os.getenv` nil trong Lua sandbox (init.lua:161); 0 GameStart/request, cleanup PASS. Giữ log và plan v1; v2 dùng fixture cố định literal mode flag, luac5.4 PASS.

| Lane | CPU (s) | RSS (B) | Decision (µs) | Mix | Phase records |
| --- | ---: | ---: | ---: | --- | ---: |
| Fixed control | 0,91 | 91.832.320 | 1.743 | 10/2 | 10/10 |
| Fixed candidate | 0,99 | 91.652.096 | 1.545 | 10/2 | 10/10 |
| Natural control | 0,97 | 91.783.168 | 1.328 | 10/2 | 10/10 |

3/3 bounded GameOver/cleanup, 0 invalid/worker error, trace/effect đúng freeze. Fixed initial fingerprints trùng qualification; natural pile/offer/seat/result `3b89384c/37853b89/2eb9d089/3dab90c8` khác nhưng cùng phase mix. Instrumented timings chỉ diagnostic; fixed control 1.743 µs vượt decision limit 1.641 µs, không nhập bộ G5 gốc. Không có frozen eligible pair.

| Phase/command | Request | Fallback |
| --- | ---: | ---: |
| initial_selection / CustomDialog | 5 | 0 |
| EventPhaseStart / AskForChoices | 1 | 0 |
| EventPhaseStart / AskForUseActiveSkill | 3 | 2 (no_decision, no_strategy) |
| EventPhaseStart / AskForUseCard | 1 | 0 |

Baseline frozen 10/3 (hai log) và 15/3 (một log) đều total=5 tại RoundStart; sau RoundStart lần lượt 5 và 10 request, SkillEffect 3 và 5. So với diagnostic 10/2, 15/3 thêm 2 Choices accepted, 2 SkillInvoke accepted và 1 ActiveSkill no_decision. Chênh workload nằm sau RoundStart. Exact source `lua/server/roombase.lua:695` / `lua/server/gamelogic.lua:75` đăng ký TriggerSkill khi addFakeSkill; `ltk/core/player.lua:1163` / `ltk/server/serverplayer.lua:528` bỏ fake skill tại player nhưng room registration còn. `lua/core/trigger_event.lua:77` lọc triggerable/priority và gọi askToChoice; `ltk/core/skill_type/trigger.lua:64` (doCost) và cost mặc định có askToSkillInvoke. Đây là hypothesis về đường phát sinh request, không có chứng cứ xác định hai effect/owner thật trong baseline. Phase EventPhaseStart hiện là nhãn bao ngoài, chưa có nested event/callsite hay fingerprint registry. Natural control duy nhất vẫn 10/2.

`python3 scratch/evidence/smartai-modular-m3a2-preflight/resource-phase-provenance-v2-20261206/verify.py --read-only` PASS 3/3 log, 30/30 request đối chiếu match metrics, 3 frozen log đúng SHA256, exact manifest/binary, nguyên baseline/fixture và previous reports, TCP/UDP/staging cleanup. Report SHA256 `752e90e72dca908b262002ccd6404a0d0651c75024228c8040cd821858291cd4`. Tổng 193 lượt native hoàn thành, 1 startup lỗi ghi riêng. G5 resource 61/63 OPEN; 21/21 decision gốc PASS; giữ CPU 1,12 s. Bước tiếp theo: bounded nested trigger/effect provenance sau RoundStart, kiểm registry trước/sau installPair và rule/callsite hợp lệ tạo hai effect bổ sung. Chỉ mở non-instrumented CPU/RSS protocol với exact 15/3 khi có evidence tái lập hợp lệ; giữ ngưỡng 1,03 s/94.257.152 B và overrun, không ép fallback hoặc tìm seed. Chưa có workload hợp lệ để đóng gate, không dùng M3a.2 làm accepted control. Không đổi AI/rule/pin, commit/push/deploy.

## Nested provenance diagnostic — 06/12/2026

- Protocol frozen một fixed control và một fixed candidate, seed 1780420130, exact revised/candidate manifest MD5 `57e70c9e32f5e4a96c4a6f98408e7485` / `a17645fde081a99c6f0218c3004d78c2`, native binary SHA256 `6432e4d7a05067ecf885c3d58c63f4f8bc8916c8ef92126a54b05ecd65b5cb0e`, core pin `3c40e0f8dc54608a3b862c0cfcad80e5e61f5e02`, Hegemony pin `e8d93acd34a357f96b0105aef7d661708c211626`. QA-only fixture, không thêm lượt ngoài protocol.
- Registry trước/sau installPair khớp hai lane: event-list entries 94→111, entries có fake main-skill ownership 32→20, digest `f5f7fa73`→`720a0e5e`. Có 17 đối tượng skill mới đăng ký và 29 đối tượng skill còn đăng ký nhưng mất fake ownership; hai số này đếm unique skill objects, khác đơn vị đếm entries. Former fake không chứng minh mất shown ownership hoặc trigger thực thi.
- 2/2 bounded GameOver, 20/20 nested request, 4/4 cost và 6/6 counted effect records reconcile/parity, 0 invalid/worker error. Cùng initial pile/offer/seat/result và trace `99af8aad/6c53377c/7757dcb1`, Shunfu effect, mix 10/2. Request 7 (active no_decision, neiji) và 8 (active no_strategy, yingshis) có cost bị từ chối tại EventPhaseStart. Request 6 Choices, 9 Shunfu accepted không có cost owner; request 10 UseCard có GameEvent SkillEffect nhưng event stack none. Ba counted effect có owner labels shunfu/other/card_skill, registry other. Không có former_fake trong các cost/effect đã ghi; không chứng minh toàn bộ triggerable/refresh không chạy former fake. Stack per-coroutine không nối ancestry qua coroutine; registry other không đồng nghĩa registration mới.
- CPU control/candidate 1,01/0,99 s, RSS 92.061.696/91.766.784 B, decision 1.354/1.510 µs. Instrumentation và workload 10/2 khiến cả hai chỉ là diagnostic, 0 frozen eligible. G5 resource 61/63 OPEN, decision 21/21 PASS theo gate gốc; giữ overrun 1,12 s > 1,03 s, RSS limit 94.257.152 B.
- Evidence `scratch/evidence/smartai-modular-m3a2-preflight/resource-nested-provenance-20261206/`: plan SHA256 `efca3fa53f86d752c618846b1a0dda76ae9aed39238da8fcd8822e050f446059`, report SHA256 `d654a7307d519fec73e05ae5dc226fbf873143061bd7ee536f41ebf217992aa7`. Lua 5.4 syntax và `python3 scratch/evidence/smartai-modular-m3a2-preflight/resource-nested-provenance-20261206/verify.py --read-only` PASS; phase verifier và frozen baseline hash PASS, exact manifest/binary, TCP 19681/9000, UDP 19681, staging cleanup PASS. Tổng 195 lượt native hoàn thành (193 + 2), 1 startup lỗi cũ ghi riêng. M3a.2 candidate acceptance OPEN.
- Bước tiếp theo: audit native attach và fixture installPair về prelighted/status/related skills, ownership sau reveal, actual triggerable/canRefresh và cross-coroutine parent GameEvent tại TurnStart → reveal → extra Play → Shunfu/use Slash. Chỉ nếu có đường luật hợp lệ và bằng chứng input/workload tương đương mới freeze 15/3 và đo CPU/RSS không instrumentation với ngưỡng cũ. Hai effect lịch sử chưa xác định; không ép fallback, không tìm seed, không nâng ngưỡng hoặc bỏ mẫu overrun. Không đổi AI/rule/pin, commit/push/deploy; chưa promote M3a.2 làm accepted control.


## Ownership, actual dispatch và cross-coroutine ancestry — 06/12/2026

Source audit trên exact revised control/candidate có 8/8 file byte-identical, digest từng file trong plan. `hegemony/pkg/gamemodes/new_hegemony_mode.lua:343` attach fake skill theo đúng slot, dùng `p:addFakeSkill` cho reveal helper; fixture gọi `room:addFakeSkill` cho helper. `freekill-core/lua/server/roombase.lua:695` đăng ký trigger effects khi addFakeSkill; `ltk/core/player.lua:1146–1180` thêm/bớt main và related fake ownership. `ltk/server/serverplayer.lua:510–565` loseFakeSkill không xóa room registry hoặc prelight list/map; prelightSkill có thể addSkill vào room (status, trigger, related theo roombase:651). `Player:hasSkill` (player.lua:996) xét filter, fake+prelight, shown/derivative và status; `hasShownSkill` (1046) còn kiểm fake. Reveal (serverplayer.lua:570–670) chuyển qua changeHero và phát GeneralShown/GeneralRevealed. `lua/core/trigger_event.lua:77` thực hiện early/late refresh và trigger filter; `GameEvent:exec` (gameevent.lua:325) lưu parent và tạo coroutine mới. Không có thay đổi các file này.

Protocol một cặp fixed giữ seed, exact manifests, binary, initial fingerprint và fixture gốc; QA wrapper gọi mỗi method thật đúng một lần, giữ giá trị trả về. Sau install và reveal đều 29 unique former-fake objects với 0 fake, 0 raw listed main (direct/derivative), 0 prelight list/map, 0 registered status effect cùng skeleton. Không thêm `hasSkill`/`hasShownSkill` probe vào live dispatch; raw list không bao phủ hiệu lực qua filter.

| Method | Calls/lane | Unique objects | Truthy | Unique truthy objects | Truthy raw unlisted |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| triggerable | 387 | 21 | 0 | 0 | 0 |
| canRefresh | 770 | 21 | 34 | 2 | 34 |
| trigger | 0 | 0 | 0 | 0 | 0 |
| refresh | 17 | 2 | 0 | 0 | 0 |

Cả hai lane trùng toàn bộ counters. Hai former-fake objects thực thi refresh 17 lần/lane. Engine gọi canRefresh ở cả early và late pass; giá trị truthy của refresh là giá trị trả về, số call mới là evidence thực thi. Window bắt đầu sau installPair, kết thúc tại summary; 8/29 objects chưa được từng predicate đánh giá. Không có trigger call, chưa chứng minh quan hệ nhân quả với 2 SkillEffect bổ sung lịch sử.

Ancestry qua GameEvent.parent/_co ghi static top trigger labels. Request 1–5 Game:none, request 6–9 `Phase:EventPhaseStart,Turn:TurnStart,Round:none,Game:none`; request 10 `SkillEffect:none,Phase:EventPhaseStart,Turn:TurnStart,Round:none,Game:none`. 20/20 ancestry parity; xác nhận nối qua coroutine từ extra Play đến SkillEffect/UseCard request, không phải trace đầy đủ của reveal hoặc mọi exit. Mix vẫn 10/2, 3 counted effects, initial/registry/trace/effect/cost parity với nested diagnostic. 2/2 bounded GameOver, 0 invalid/worker error, cleanup PASS.

CPU control/candidate 0,96/0,96 s, RSS 92.274.688/92.291.072 B, decision 1.678/1.686 µs (cả hai trên fixture decision limit 1.641 µs nhưng instrumentation chỉ diagnostic). 0/1 frozen eligible. Giữ resource 61/63, decision gốc 21/21, overrun 1,12 s > 1,03 s và RSS limit 94.257.152 B. Tổng 197 native hoàn thành, 1 startup lỗi cũ riêng.

Evidence `scratch/evidence/smartai-modular-m3a2-preflight/resource-ownership-execution-20261206/`: plan SHA256 `18fed0dc5b935961d3c8f4b82a047f44a7b41d1e976b03a7c5eaa92c8b6d5b82`, report SHA256 `6547b4c05cebc3dd727c361b6590a1f2ed4e49fa15d08aef2c6d5d8a344e7958`. Lua 5.4 syntax, verifier `--read-only`, previous nested/phase verifier, frozen baseline 63/63, exact manifest/binary/source and cleanup PASS.

Tiếp theo audit actual refresh theo static rule/category và delta state/registration đã sanitize, phân biệt hiện tượng do fixture thay roster với normal initial roster. Chỉ lập protocol mới khi có giả thuyết cụ thể về 2 effect/5 request lịch sử và đường luật hợp lệ. Nếu chưa khôi phục provenance/equivalent input, giữ G5 OPEN; không lặp seed/natural, ép fallback, nâng ngưỡng hoặc bỏ mẫu overrun. Chỉ đối chứng non-instrumented khi xác lập 15/3 hợp lệ; chưa promote M3a.2, không commit/push/deploy/đổi pin/AI/rule.


## Refresh static source audit — 06/12/2026

- Đối chiếu 11/11 file exact revised control/candidate byte-identical (SHA256 từng file trong static audit). `GameLogic:run()` chọn tướng và attach roster trước `GamePrepared`; fixture `installPair()` thay roster tại `GamePrepared`, nên retained former-fake registry có thể phụ thuộc fixture. Pure refresh trong skeleton có thể đặt `triggerable=Util.FalseFunc`, vẫn được dispatcher đánh giá refresh độc lập.
- Static rule examples `xuanhuo`, `yizhi`, `sishiling` có refresh reconcile attached skill theo shown/effective ownership; chưa xác định hai runtime objects là các ví dụ này. `handleAddLoseSkills()` có thể đổi registration, validate mark và filter lại bài; `no_trigger=true` bỏ acquire/lose events nhưng vẫn chạy skeleton hooks khi thực sự có đổi skill. `hasSkill()` còn xét skill filter trước raw membership. Chưa đo actual state delta của 17 refresh/lane. `askToChoice` trả thẳng nếu chỉ một option; positive-priority trigger selection nhiều option có thể phát Choices; cost/fake confirmation có thể phát SkillInvoke và accepted cost dẫn đến `useSkill`. Các rule khác cũng có thể phát cùng command, chưa quy được 2 SkillEffect/5 request lịch sử.
- Ba frozen forward-deputy logs hash khớp baseline; metadata chỉ aggregate, thiếu initial fingerprint, refresh/state delta và per-request owner/event provenance. Diagnostic trước cũng chỉ ghi aggregate 17 refresh trên 2 objects. Không khôi phục được identity/state delta lịch sử từ evidence hiện có. Chưa có giả thuyết cụ thể nối hai effect lịch sử để freeze protocol 15/3 tương đương; không chạy thêm native. 197 native hoàn thành, 1 startup lỗi riêng, G5 decision gốc 21/21 PASS, resource 61/63 OPEN, giữ overrun 1,12 s và limits 1,03 s/94.257.152 B. Candidate acceptance OPEN.
- Evidence `scratch/evidence/smartai-modular-m3a2-preflight/resource-refresh-static-audit-20261206.json` SHA256 `51e563a555692e5d100190b0115268559f8c286cfe1e90fc8eba4d7e7c26326e`; ownership verifier `--read-only` PASS, nested/phase verifier, frozen baseline 63/63 và cleanup PASS. Bước tiếp theo chỉ khi có nguồn historical provenance bổ sung hoặc được thống nhất protocol qualification mới với tiêu chí tương đương độc lập, giữ toàn bộ evidence và thresholds cũ. Không lặp seed, ép fallback, promote, sửa AI/rule/pin, commit/push/deploy.


## 07/12/2026 — G5 resource qualification V2

G5 V2 PASS độc lập theo protocol đã duyệt: 6/6 full provenance (9428 ordered semantic, 724 RNG mỗi lượt) và 12/12 resource measurement (6/6 pairs); 18/18 final lifecycle/cleanup, 0 invalid/worker error. Seed, pinned binary, immutable trees, canonical AI ownership và ledger không đổi. Shared QA-only patch giữ engine reply, xác định thứ tự initial reply bằng actual native ACK và Sishiling traversal theo alive-player snapshot; giữ strict verifier và side effects. Qualification chỉ áp dụng fixture có order được kiểm soát. Full preflight và frozen plan SHA256 `ccc7fce8af43a5e41f5742acbb5c7f50c0c2c5aa009b144bc1d14ffc40845070` / `241098c0da463d30bc33e45801d1a7f3c275f05bfd944f7110a9e992e7a20a79`.

A/B max CPU 0,98 s, RSS 92.569.600 B, decision block median max 396 µs; paired delta median A 0,00 s/−16.384 B, B −0,01 s/0 B. Reverified report `scratch/evidence/smartai-modular-m3a2-preflight/resource-qualification-v2/qualification-reverified-20261207.json` SHA256 `3a1080f2ff04ac5b00e837a25e86f9ad71879389441243224f4a72459664f992`. Review/inventory `qualification-review-20261207.json` SHA256 `7cf6f7b7c993158d71285d5b035dd7777c837e1b317cabd43fb496c3a9525d9f`; 28.752 historical files unchanged.

V2 8 request/1 fallback, real Sishiling→Shunfu→Slash, 2 offers/score 0/hand_delta 1/slash_offers 1/slash_used 1, Sishiling round history 1/Shunfu game history 0. Thiếu 2 request so với historical 10/3 và 7 so với 15/3, gồm choice/invoke/additional active-skill; không xác lập tương đương resource hoặc causal attribution hai SkillEffect lịch sử. Historical resource 61/63 OPEN và candidate CPU 1,12 s giữ nguyên. M3a.2 candidate acceptance OPEN, chưa có quyết định dùng V2 thay historical gate. Không promote, không thay source/pin/ledger, không commit/push/deploy.


## 07/12/2026 — Quyết định A và candidate review

Quyết định A (07/12/2026), `acceptance-decision-a-20261207.json` SHA256 `fa8ed6486a3fd785d8d6f00c7d47624a303e2ea1361f5c518d502e7071962261`: M3a.2 candidate acceptance PASS theo tiêu chí resource sửa đổi, dùng V2 cho hai vị trí unresolved; historical G5 61/63 OPEN, causal attribution OPEN. Chỉ dùng exact candidate làm control nội bộ M3a.3. Promote/phát hành bị khóa đến khi M6 hoàn tất G0–G7 và các nghĩa vụ dưới đây.

Read-only review kiểm lại 28.752 historical files, 125 V2 artifacts, workspace AI 118/118, exact tree/manifest và reconstructed QA/release/rollback PASS. Xem [protocol và nghĩa vụ M6](SMARTAI_MODULAR_M3A2_G5_REQUALIFICATION.md#7-quyết-định-a-và-review-nghiệm-thu--07122026). Các trạng thái OPEN trong những checkpoint phía trên là lịch sử.
