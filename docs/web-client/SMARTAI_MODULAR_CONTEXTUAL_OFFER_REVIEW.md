# SMARTAI-MODULAR — Review 27 contextualOffer (sau M2d.4)

## Phạm vi và kết quả static review

- 27/27 exact prompt; 27 canonical ID (24 trong pool chính của audit M2d.4, 3 ngoài pool), 27 file luật và 29 literal call site. Tất cả rule file đối chiếu SHA256, Git blob trong M0 exact pinned text, working runtime và staging M2d.4 byte-equal. Không có addAI trực tiếp trong 27 file luật; các request tiếp theo vẫn dùng owner hiện hành. 86/86 AI Lua file working tree trùng candidate M2d.4. Evidence `scratch/evidence/smartai-modular-contextual-offer-review/prompt-review.json`, SHA256 `1250c7138d03d32cdc8f845a06eaad0199bfa2cde13ea7563e5bf4d65e4dab3d`.
- `#m_ex__fenji-invoke` có hai rule caller: `hs__fenji` trong Quốc Chiến và `m_ex__fenji` ở mobile ngoài pool audit. M0 có hs__fenji; literal caller mobile nằm ngoài inventory pool, vẫn bảo toàn behavior prompt trong module. `ld__juejue` có hai prompt; `ld__fengshih` có hai event cho cùng prompt. `kangkai` và `ol_heg__chenggong` cũng ngoài pool chính; inventory request hiện hành có cả hai. Không kết luận native reachability từ source scan.
- Mốc này chỉ review, chưa freeze baseline mới, chưa migration, chưa chạy lại native/regression/packaging. Các PASS M2d.4 là evidence mốc trước. Tiến độ sau review nằm ở checkpoint M2d.5 trong CODEX_STATE. G5 toàn ván, G7 M6 và M4 ShowCard V1 vẫn OPEN. Pin và runtime không đổi.

## Contract giữ nguyên

SmartAI acceptedTriggerCost → Marks → Trigger (fake reveal, canonical main alias, offeredGain, offeredEnemy, contextualOffer, gongxiu, gain canonical, specialized, descriptor, retaliation và fallback cũ) → skeleton nếu nil. Exact key lấy từ split `:` sau normalize prompt. Prompt match trả `predicate(...) == true`, kể cả nil/false từ predicate phải thành false terminal; miss mới là nil. Giữ evaluation order, short-circuit, field 2/3/4, malformed prompt, no RNG, canonical mismatch hiện hữu, mode guard, `hasProfile`/`hasInvokeProfile` không tự mở rộng vì thêm prompt owner. Registry deterministic và duplicate guard giữa mọi prompt owner; giữ helpers `prompt_player`, `friend`, `enemy`, `play_policy`, `event_data`, không sao chép logic. Nếu cần API mới cho early invoke phải tách rõ với invokeForPrompt hiện chạy muộn. `aimData` giữ CardEffect trước UseCard; `chenggong` dùng UseCard trực tiếp. Không đổi addAI, rule hoặc đọc hand/tướng ẩn đối thủ.

## Roadmap dự kiến theo semantics và owner

Các owner dưới đây thuộc namespace `ltk/server/ai/tqsvn/`. Các hàng ghi kế hoạch tại thời điểm review. Các batch M2d.5–11 là quyết định kế hoạch, có thể tách nhỏ khi freeze hoặc fixture cần thiết. Giữ nguyên request liên quan thuộc generic handler nếu không có logic chuyên biệt cần di chuyển.

| Batch | Prompt | Canonical | Owner đề xuất | Predicate hiện tại | Scope liên quan / điều kiện QA |
| --- | --- | --- | --- | --- | --- |
| M2d.10 | `#ol_heg__chenggong-invoke` | ol_heg__chenggong | `skills/ol_heg__chenggong.lua` | friend(field 2), UseCard có enemy trong tos | Đọc UseCard trực tiếp, không đổi sang aimData; giữ dashboard/board choice. Ngoài pool chính, kiểm registration/reachability. |
| M2d.10 | `#ld__fengshih-invoke` | ld__fengshih | `skills/ld__fengshih.lua` | aimData: friend(from), enemy(to hoặc tos[1]) | Cả TargetSpecified và TargetConfirmed, request gửi data.from; giữ discard và board route. |
| M2d.10 | `#ld__qiance-ask` | ld__qiance | `skills/ld__qiance.lua` | aimData: damage card và có enemy trong tos | Request gửi target, không giả định ai.player là owner skill. |
| M2d.10 | `#wangliec-invoke` | wangliec | `skills/wangliec.lua` | aimData: damage card, weakPlayPhase, enemy hp <= 2 trong tos | Giữ canonical wangliec, không suy ra từ tên skill khác; giữ CardUsing. |
| M2d.11 | `#heg__luanchang-invoke` | heg__luanchang | `skills/heg__luanchang.lua` | enemy(current), tổng -attitude có trọng số HP thấp > 1, current hand >= 2 | Giữ current thay vì prompt field 3, vòng lặp kể cả self nếu thỏa. |
| M2d.11 | `#ld__juejue-invoke` | ld__juejue | `skills/ld__juejue.lua` | own hp > 2, excess hand-hp >= 2, tồn tại enemy hp < excess | Cùng owner với damage; giữ inequality và hai phase. |
| M2d.11 | `#ld__juejue-damage` | ld__juejue | `skills/ld__juejue.lua` | n = tonumber(field 4) hoặc 0, tổng -attitude có trọng số HP thấp > 0 cho target hp < n | Loại self; không gộp với luanchang vì tập target/ngưỡng khác. |
| M2d.11 | `#hengzheng-invoke` | hengzheng | `skills/hengzheng.lua` | số enemy không all-nude >= 2 | Giữ board choice generic, phân biệt all-nude với nude. |
| M2d.5 | `#m_heg__zhuhai-invoke` | m_heg__zhuhai | `shared/offered_useful_slash.lua` | field 3; usefulSlash ~= nil | Ẩn skill mới hỏi invoke; skill đã lộ đi thẳng AskForUseCard; kiểm cả hai đường, Sát thật và discard hậu kỳ. |
| M2d.5 | `#ld__tongling-invoke` | ld__tongling | `shared/offered_useful_slash.lua` | field 3; usefulSlash ~= nil | Damage → Await Exhausted → các Sát bỏ bởi người khác; giữ dashboard userealcard và giới hạn đích. |
| M2d.6 | `#kangkai-invoke` | kangkai | `shared/offered_friend.lua` | friend(field 3) | Giữ #kangkai-self trong offered_gain; tiếp tục dashboard give/use, không thay canonical owner khác. |
| M2d.6 | `#m_ex__fenji-invoke` | hs__fenji, m_ex__fenji | `shared/offered_fenji.lua` | HP mình > 2 và friend(field 3) | Hai canonical cùng prompt, cùng rule effect; m_ex__fenji ngoài pool hiện tại, regression alias; native hs__fenji. |
| M2d.6 | `#ld__buyi-ask` | ld__buyi | `skills/ld__buyi.lua` | friend(field 2) và enemy(field 3) | AfterDying: hai vai trò riêng, choice tiếp theo giữ route hiện có. |
| M2d.6 | `#ty_heg__zhente-invoke` | ty_heg__zhente | `shared/offered_enemy.lua` | enemy(field 2) | Mở mapping field explicit; choice của nguồn bài và prohibit mark giữ generic/engine. |
| M2d.7 | `#heg__fangzi-invoke` | heg__fangzi | `skills/heg__fangzi.lua` | deputyGeneral == anjiang và hand < 2 | Chỉ đọc trạng thái ẩn/lộ của mình; board choice giữ generic. |
| M2d.7 | `#zhaoran-invoke` | zhaoran | `skills/zhaoran.lua` | hand >= 3 và not weakPlayPhase | Giữ dashboard discard và board choice; phân biệt heg__zhaoran canonical khác. |
| M2d.7 | `#ld__lianpian-invoke` | ld__lianpian | `skills/ld__lianpian.lua` | hand + 1 < maxHp | Kiểm effect và các trigger phụ của rule, không đưa vào gainInvoke canonical. |
| M2d.7 | `#nos_heg__shenzhi-invoke` | nos_heg__shenzhi | `skills/nos_heg__shenzhi.lua` | wounded, hand >= hp, weakPlayPhase | Giữ điều kiện và short-circuit khi bỏ toàn bộ hand. |
| M2d.7 | `#ol__huishi-invoke` | ol__huishi | `skills/ol__huishi.lua` | tonumber(field 4) hoặc 0 >= 5 | Giữ default 0 và threshold; AskForArrangeCards route riêng. |
| M2d.7 | `#ol_heg__shantong-invoke` | ol_heg__shantong | `skills/ol_heg__shantong.lua` | hand mình có is_damage_card | Kiểm người nhận request là target; không suy ra người sở hữu skill từ ai.player. |
| M2d.8 | `#jianchu-invoke` | jianchu | `skills/jianchu.lua` | enemy(field 2), target có equip | Board card choice giữ generic; field 2 riêng. |
| M2d.8 | `#kuangfu-invoke` | kuangfu | `skills/kuangfu.lua` | enemy(field 3), target hand == 0 hoặc own hand <= 1 | Giữ board choice và discard CardUseFinished. |
| M2d.8 | `#ty_heg__qiao-invoke` | ty_heg__qiao | `skills/ty_heg__qiao.lua` | enemy(field 3), self nude hoặc target hand <= 2 | Board choice và discard, kiểm đúng nguồn tấn công. |
| M2d.8 | `#ty_heg__xibing-invoke` | ty_heg__xibing | `skills/ty_heg__xibing.lua` | enemy(field 3), target hand + 1 == min(hp, 5) | Giữ phép bằng và cap 5, choice follow-up giữ route. |
| M2d.9 | `#liyu-invoke` | liyu | `skills/liyu.lua` | enemy(field 3), own hp >= 3, target hand == 0, equip > 0, own Slash >= 2 | Board choice và #liyu-ask; chỉ đọc hand của mình. |
| M2d.9 | `#lieren-invoke` | lieren | `skills/lieren.lua` | enemy(field 3), own hand có number >= 10 | Pindian/board choice follow-up, giữ dữ liệu public và hand của mình. |
| M2d.9 | `#ty_heg__shejian-invoke` | ty_heg__shejian | `skills/ty_heg__shejian.lua` | enemy(field 3), own hand <= 1 và weakPlayPhase | Giữ choice/Poxi/board route, không sửa tactic. |

M2d.5 ưu tiên hai prompt có predicate hoàn toàn giống nhau; dùng chung `usefulSlash` có sẵn, chỉ sở hữu early invoke. M2d.6 dùng relationship/context trực tiếp, M2d.7 tài nguyên của người trả lời, M2d.8 board/hand công khai, M2d.9 cost/tactic riêng, M2d.10 card-event, M2d.11 aggregate nhiều mục tiêu. Các ngưỡng giống nhau về hình thức không đủ để gộp owner nếu semantics khác. Giữ riêng từng skill phức tạp, không đưa thành bảng contextualOffer thứ hai.

## Exact pinned rule provenance (29 call site)

| Prompt | Canonical | Event | Rule path:line | Exact pin | Blob | Pool |
| --- | --- | --- | --- | --- | --- | --- |
| `#ol_heg__chenggong-invoke` | `ol_heg__chenggong` | TargetSpecified | `hegemony/pkg/online_heg/skills/chenggong.lua:24` | `e8d93acd34a357f96b0105aef7d661708c211626` | `30a8f49100d9427b39198d2437168a5ec3a27f66` | Ngoài pool |
| `#ld__fengshih-invoke` | `ld__fengshih` | TargetSpecified | `hegemony/pkg/lord_ex/skills/fengshih.lua:26` | `e8d93acd34a357f96b0105aef7d661708c211626` | `0e305a475b96f47060b0ed5c3145954ce260a8b1` | Có |
| `#ld__fengshih-invoke` | `ld__fengshih` | TargetConfirmed | `hegemony/pkg/lord_ex/skills/fengshih.lua:61` | `e8d93acd34a357f96b0105aef7d661708c211626` | `0e305a475b96f47060b0ed5c3145954ce260a8b1` | Có |
| `#ld__qiance-ask` | `ld__qiance` | CardUsing | `hegemony/pkg/lord_ex/skills/qiance.lua:24` | `e8d93acd34a357f96b0105aef7d661708c211626` | `b57bf59e972af6ea6b9c9d011808f083b6d6ee1d` | Có |
| `#wangliec-invoke` | `wangliec` | CardUsing | `shzl/pkg/thunder/skills/wanglie.lua:24` | `a6743be11ac36db4efb57c5c2546102e2be805a0` | `aafca9102558a254a1afcccc88138a75b9d5bbad` | Có |
| `#heg__luanchang-invoke` | `heg__luanchang` | TurnEnd | `hegemony/pkg/jin_zqdl/skills/luanchang.lua:31` | `e8d93acd34a357f96b0105aef7d661708c211626` | `f9f8002a5b7ad6a2e84010b030292a1794ac0bf5` | Có |
| `#ld__juejue-invoke` | `ld__juejue` | EventPhaseStart | `hegemony/pkg/lord_ex/skills/juejue.lua:25` | `e8d93acd34a357f96b0105aef7d661708c211626` | `bca3acd75357659122be440f1e2472e7d6aa21a9` | Có |
| `#ld__juejue-damage` | `ld__juejue` | EventPhaseEnd | `hegemony/pkg/lord_ex/skills/juejue.lua:67` | `e8d93acd34a357f96b0105aef7d661708c211626` | `bca3acd75357659122be440f1e2472e7d6aa21a9` | Có |
| `#hengzheng-invoke` | `hengzheng` | EventPhaseStart | `hegemony/pkg/momentum/skills/hengzheng.lua:29` | `e8d93acd34a357f96b0105aef7d661708c211626` | `f6c29ed8c4257bf6ee2b526ca447c57b8adaca49` | Có |
| `#m_heg__zhuhai-invoke` | `m_heg__zhuhai` | EventPhaseStart | `hegemony/pkg/mobile_heg/skills/zhuhai.lua:51` | `e8d93acd34a357f96b0105aef7d661708c211626` | `c6ccf63f0f1d426277ac8c8dc7cd88b1d6e44285` | Có |
| `#ld__tongling-invoke` | `ld__tongling` | Damage | `hegemony/pkg/lord_ex/skills/tongling.lua:29` | `e8d93acd34a357f96b0105aef7d661708c211626` | `97efac67f0e76780ae8b33c44a9e3f297f0efaab` | Có |
| `#kangkai-invoke` | `kangkai` | TargetConfirmed | `sp/pkg/sp/skills/kangkai.lua:32` | `ab42a3fbba1e15e424b942e29ac8e0157c7086fc` | `2428b043face608415b769b5c6a261d9e54c8959` | Ngoài pool |
| `#m_ex__fenji-invoke` | `hs__fenji` | EventPhaseStart | `hegemony/pkg/standard/skills/fenji.lua:24` | `e8d93acd34a357f96b0105aef7d661708c211626` | `ec034920f10374b05a1011bbbc375a46439cbc31` | Có |
| `#m_ex__fenji-invoke` | `m_ex__fenji` | EventPhaseStart | `mobile/pkg/shzl_ex/skills/fenji.lua:26` | `dcd523cc887e5bd010b26b7450486ab26f54d5ac` | `198f6af85f379c2139043892fee29bec4423086d` | Ngoài pool |
| `#ld__buyi-ask` | `ld__buyi` | AfterDying | `hegemony/pkg/power/skills/buyi.lua:15` | `e8d93acd34a357f96b0105aef7d661708c211626` | `790970fd4b59e15ad34e16c8cf61452697be8983` | Có |
| `#ty_heg__zhente-invoke` | `ty_heg__zhente` | TargetConfirmed | `hegemony/pkg/tenyear_heg/skills/zhente.lua:29` | `e8d93acd34a357f96b0105aef7d661708c211626` | `7f0253821535e245bb12eb3e36513a260be659eb` | Có |
| `#heg__fangzi-invoke` | `heg__fangzi` | EventPhaseStart | `hegemony/pkg/jin_zfxp/skills/fangzi.lua:23` | `e8d93acd34a357f96b0105aef7d661708c211626` | `de88d48c737bf47c2367f92ab492e3fcca645d3b` | Có |
| `#zhaoran-invoke` | `zhaoran` | EventPhaseStart | `ol/pkg/wende/skills/zhaoran.lua:26` | `ceee01b97dfc0b01eae27e6d5f2fabf6ead46413` | `a955a2a8a8e034b12833f55d09aa4ed237fc2933` | Có |
| `#ld__lianpian-invoke` | `ld__lianpian` | EventPhaseStart | `hegemony/pkg/lord_ex/skills/lianpian.lua:28` | `e8d93acd34a357f96b0105aef7d661708c211626` | `c0458df0d4f3c6e03816f8c190e98691d9eb5df6` | Có |
| `#nos_heg__shenzhi-invoke` | `nos_heg__shenzhi` | EventPhaseStart | `hegemony/pkg/hegemony_nos/skills/shenzhi.lua:27` | `e8d93acd34a357f96b0105aef7d661708c211626` | `a348e0b9880bb86af9bf2f0c53fa03140b07ae9b` | Có |
| `#ol__huishi-invoke` | `ol__huishi` | EventPhaseStart | `ol/pkg/wende/skills/huishi.lua:25` | `ceee01b97dfc0b01eae27e6d5f2fabf6ead46413` | `87e1593ac9e1f647b8784a94846b9f92d0e4be5a` | Có |
| `#ol_heg__shantong-invoke` | `ol_heg__shantong` | EventPhaseStart | `hegemony/pkg/online_heg/skills/shantong.lua:29` | `e8d93acd34a357f96b0105aef7d661708c211626` | `5f56937d6664f0cdc9d2187a0842d6d3f01fe431` | Có |
| `#jianchu-invoke` | `jianchu` | TargetSpecified | `hegemony/pkg/standard/skills/jianchu.lua:25` | `e8d93acd34a357f96b0105aef7d661708c211626` | `13f69f2f05bdbe44745ea853ee668eba0a08fcdf` | Có |
| `#kuangfu-invoke` | `kuangfu` | TargetSpecified | `hegemony/pkg/standard/skills/kuangfu.lua:25` | `e8d93acd34a357f96b0105aef7d661708c211626` | `5d0e2d6299ace7a61ddb6fc65864f1566f8f0594` | Có |
| `#ty_heg__qiao-invoke` | `ty_heg__qiao` | TargetConfirmed | `hegemony/pkg/tenyear_heg/skills/qiao.lua:16` | `e8d93acd34a357f96b0105aef7d661708c211626` | `e404fe28cf87b65824802e4a438f9ceab9eeba48` | Có |
| `#ty_heg__xibing-invoke` | `ty_heg__xibing` | TargetSpecified | `hegemony/pkg/tenyear_heg/skills/xibing.lua:21` | `e8d93acd34a357f96b0105aef7d661708c211626` | `96df14f9e590efbc0ffc701c8f04716c7f25d61a` | Có |
| `#liyu-invoke` | `liyu` | Damage | `standard_ex/pkg/general/skills/liyu.lua:27` | `b041d9d4151d436bb6c357f7b772fa2f1a040df0` | `c8d97468c22ecf184c859739f0bb8ab6219c10eb` | Có |
| `#lieren-invoke` | `lieren` | Damage | `shzl/pkg/forest/skills/lieren.lua:25` | `a6743be11ac36db4efb57c5c2546102e2be805a0` | `0fc47e4ab7c7b2e56c70638c5ea87ac1736d1aff` | Có |
| `#ty_heg__shejian-invoke` | `ty_heg__shejian` | TargetConfirmed | `hegemony/pkg/tenyear_heg/skills/shejian.lua:28` | `e8d93acd34a357f96b0105aef7d661708c211626` | `63ac64028996b0c135fa1af1a3e25c5c13c0083e` | Có |

## Acceptance M2d.5 trước khi migration

- Freeze đúng working tree M2d.4 (86 AI file), exact pin/manifest; xác minh native fixture thực sự phát invoke bằng rule thật. Với Tru Hại cần skill chưa lộ; đối chứng cả nhánh đã lộ đi thẳng use-card. Với Thông Lệnh cần Damage thật, resolution Await Exhausted và legal real-card offer (nếu có). Không cấp kết quả invoke trực tiếp hoặc thay rule để tạo trace.
- Regression trước/sau: hai exact key, suffix field 3, enemy/friend/self/dead/unknown, malformed/missing player, score nil/0/dương, fallback nil khi miss vs false terminal khi match, main alias/mismatched canonical, offeredGain/offeredEnemy precedence, no RNG, profile invariant, duplicate guard; test downstream generic request routes. Baseline native chủ/phó và negative fixture cùng semantic input; freeze threshold G5 trước sửa, matched decision/effect và resource command mix.
- Sau migration kiểm syntax/SmartAI/Prompt4/exact candidate audit, manifest, bundle QA/release, reconstruction từ pin + ledger và rollback M2d.4; ghi evidence thật, owner/ledger/checkpoint. Nếu fixture không đủ branch, giữ gate OPEN. Không đổi pin, commit/push/deploy trong mốc review.
