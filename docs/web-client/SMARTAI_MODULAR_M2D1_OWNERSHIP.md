# SMARTAI-MODULAR M2d.1 — Shared gain invoke

## Ownership và precedence

Chuyển nguyên allowlist 30 ID của `hegemony_trigger.lua` sang `tqsvn/shared/gain_invoke.lua`, đăng ký qua `Registry.hasGainInvoke`. Giữ hai caller `Trigger.invoke` và `Trigger.hasInvokeProfile`. Trong `SmartAI:handleAskForSkillInvoke`, accepted cost và Marks vẫn trước Trigger; Trigger vẫn chuẩn hóa prompt, xử lý fake reveal/cost main skill, offeredGain/offeredEnemy/contextualOffer và gongxiu trước gain. Sau gain là specializedInvoke, descriptor invoke, retaliation và các nhánh còn lại; khi trả nil, skeleton InvokeStrategy vẫn là fallback. Policy chỉ đọc tên canonical, không đọc state hay RNG; true/false membership và nil/false dispatch giữ nguyên. Guard registry từ chối trùng descriptor invoke theo ID. Các route arrange, choice, dashboard và addAI của từng luật giữ nguyên.

Danh sách dưới đây đối chiếu từng ID với file luật ở candidate và baseline (30/30 byte-identical giữa hai staging). Pin/blob lấy từ inventory exact pin đã kiểm lại khi reconstruction; dấu `overlay` ghi khác blob pin. 26 ID có record M0 registration, 4 ID còn lại có file luật tại staging nhưng không có record M0 registration; giữ nguyên allowlist cho tương thích, chưa suy ra chúng active trong pool. Cột event ghi surface được khai báo tại file; các request bên cạnh là inventory M0, không phải bằng chứng native cho mọi ID.

| Canonical | Rule path | Exact pin / blob | Event và request đã inventory |
| --- | --- | --- | --- |
| `heg__lvxian` | `hegemony/pkg/jin_jyzs/skills/lvxian.lua` | `e8d93acd34a357f96b0105aef7d661708c211626` / `39a9e25f85980f05d96e9f34d4378faab3575950` (identical) | fk.Damaged, fk.TurnEnd, fk.EventPhaseStart; chưa có request M0 |
| `ld__jihun` | `hegemony/pkg/transformation/skills/jihun.lua` | `e8d93acd34a357f96b0105aef7d661708c211626` / `80bc631f5b5658606a06c9a42978b65c7ec19c49` (identical) | fk.Damaged, fk.AfterDying; chưa có request M0 |
| `ld__quanji` | `hegemony/pkg/lord_ex/skills/quanji.lua` | `e8d93acd34a357f96b0105aef7d661708c211626` / `75bf95a5270d51f5bd44f555382b8624d140f6d9` (identical) | fk.Damaged, fk.Damage, "maxcards"; AskForUseActiveSkill #ld__quanji-push |
| `ol_heg__quanji` | `hegemony/pkg/online_heg/skills/quanji.lua` | `e8d93acd34a357f96b0105aef7d661708c211626` / `47f64a4584921a0953d39871c5197c1d75de0f59` (identical) | fk.Damaged; AskForUseActiveSkill #ol_heg__quanji-ask |
| `guanyue` | `tenyear/pkg/tenyear_huicui/skills/guanyue.lua` | `91a769c87f48006cce3e1ded90e4a1beb028f7ad` / `28a8e892597e8dc607d0df47983623003c4e9a79` (identical) | fk.EventPhaseStart; AskForArrangeCards unspecified at source call |
| `guizhu` | `tenyear/pkg/tenyear_huicui/skills/guizhu.lua` | `91a769c87f48006cce3e1ded90e4a1beb028f7ad` / `a5c6f45fd0cf65f44e7959d6dd1b1bfa62b7604a` (identical) | fk.EnterDying; chưa có request M0 |
| `hs__xunxun` | `hegemony/pkg/momentum/skills/xunxun.lua` | `e8d93acd34a357f96b0105aef7d661708c211626` / `afc915d0d6f57eeb3c3dc352a01f57a680ef9a7a` (identical) | fk.EventPhaseStart; AskForArrangeCards #xunxun |
| `ld__xunxun` | `hegemony/pkg/lord_ex/skills/xunxun.lua` | `e8d93acd34a357f96b0105aef7d661708c211626` / `e276225eaedad4278ef3f9e0be3bf7059e762ce1` (identical) | fk.EventPhaseStart; chưa có request M0 |
| `xunxun` | `standard_ex/pkg/general/skills/xunxun.lua` | `b041d9d4151d436bb6c357f7b772fa2f1a040df0` / `921570965acb39a62174ddad8d09d10947320423` (identical) | fk.EventPhaseStart; chưa có request M0 |
| `guixiu` | `hegemony/pkg/momentum/skills/guixiu.lua` | `e8d93acd34a357f96b0105aef7d661708c211626` / `fe9c0c32b9678d877702d58af0e0962aa839f4e8` (identical) | fk.GeneralRevealed, H.GeneralRemoved; AskForSkillInvoke nil (no prompt field) |
| `quanbian` | `ol/pkg/wende/skills/quanbian.lua` | `ceee01b97dfc0b01eae27e6d5f2fabf6ead46413` / `f606df5c817eff896f1635d70532080f8caceb19` (identical) | fk.CardUsing, fk.CardResponding, fk.AfterCardUseDeclared, "prohibit"; AskForArrangeCards unspecified at source call |
| `ld__guanxing` | `hegemony/pkg/formation/skills/guanxing.lua` | `e8d93acd34a357f96b0105aef7d661708c211626` / `df1e48e4918f38f260abf8aac2523fc1a27fc10c` (identical) | fk.EventPhaseStart; AskForArrangeCards unspecified at source call |
| `guanxing` | `freekill-core/standard/pkg/skills/guanxing.lua` | `3c40e0f8dc54608a3b862c0cfcad80e5e61f5e02` / `d056e4461611fe2c8aa751c2044a3749e161a6f1` (identical) | fk.EventPhaseStart; chưa có request M0 |
| `hs__guanxing` | `hegemony/pkg/standard/skills/guanxing.lua` | `e8d93acd34a357f96b0105aef7d661708c211626` / `931211f1fdc5e4b61f59cdbb0b2c836af2657ec0` (identical) | fk.EventPhaseStart; AskForArrangeCards unspecified at source call |
| `wuxin` | `hegemony/pkg/momentum/skills/wuxin.lua` | `e8d93acd34a357f96b0105aef7d661708c211626` / `36af9cc2f983ba1d97e3e612fcc310585aa891f9` (identical) | fk.EventPhaseStart; chưa có request M0 |
| `ld__qiuan` | `hegemony/pkg/lord_ex/skills/qiuan.lua` | `e8d93acd34a357f96b0105aef7d661708c211626` / `a7c67b3077f6de96c5d4032baafd69f06e44b3d2` (identical) | fk.DamageInflicted; chưa có request M0 |
| `ld__jilis` | `hegemony/pkg/transformation/skills/jilis.lua` | `e8d93acd34a357f96b0105aef7d661708c211626` / `89872d3c0947938cbe6f4b3447da210bb2984a7c` (identical) | fk.CardUsing, fk.CardResponding; chưa có request M0 |
| `ld__lordsunquan_shelie` | `hegemony/pkg/transformation/skills/shelie.lua` | `e8d93acd34a357f96b0105aef7d661708c211626` / `f7e3815a1a140adcb348ac739566eb2a08f486bb` (identical) | fk.EventPhaseStart; AskForArrangeCards #shelie-choose |
| `ty_heg__jianliang` | `hegemony/pkg/tenyear_heg/skills/jianliang.lua` | `e8d93acd34a357f96b0105aef7d661708c211626` / `152d54faeabe78347a458e25872d6baf14c20318` (identical) | fk.EventPhaseStart; chưa có request M0 |
| `ty_heg__weicheng` | `hegemony/pkg/tenyear_heg/skills/weicheng.lua` | `e8d93acd34a357f96b0105aef7d661708c211626` / `f396873ec5bf08723b8d15af109ab8cf24c3d8c4` (identical) | fk.AfterCardsMove; chưa có request M0 |
| `ty_heg__youyan` | `hegemony/pkg/tenyear_heg/skills/youyan.lua` | `e8d93acd34a357f96b0105aef7d661708c211626` / `59893140201c85c3c4e27ef72ce429360547505f` (identical) | fk.AfterCardsMove; chưa có request M0 |
| `ofl_heg__dujin` | `hegemony/pkg/offline_heg/skills/dujin.lua` | `e8d93acd34a357f96b0105aef7d661708c211626` / `d080e5153fdc09760a0cc3f4e6cc0b15af73ebea` (identical) | fk.DrawNCards, fk.GeneralRevealed; chưa có request M0 |
| `ofl_heg__tushe` | `hegemony/pkg/offline_heg/skills/tushe.lua` | `e8d93acd34a357f96b0105aef7d661708c211626` / `90b0841525395b3484fff356dea97d610bffc54f` (identical) | fk.TargetSpecifying; chưa có request M0 |
| `ofl_heg__zhengnan` | `hegemony/pkg/offline_heg/skills/zhengnan.lua` | `e8d93acd34a357f96b0105aef7d661708c211626` / `573311b206e087c38e5d5459ed6c4062409ed634` (identical) | fk.Deathed; AskForChoices #ofl_heg__zhengnan-choice |
| `ol__qiluan` | `ol/pkg/xinghe/skills/qiluan.lua` | `ceee01b97dfc0b01eae27e6d5f2fabf6ead46413` / `12bf73810e899c716129f552f12d1ed3791bb63f` (identical) | fk.TurnEnd; chưa có request M0 |
| `jizhan` | `ol/pkg/xinghe/skills/jizhan.lua` | `ceee01b97dfc0b01eae27e6d5f2fabf6ead46413` / `2d76760480e4ed6d85c708a5acd8c0410e379f07` (identical) | fk.EventPhaseStart; AskForChoices #jizhan-choice |
| `heg__zhuosheng` | `hegemony/pkg/jin_zqdl/skills/zhuosheng.lua` | `e8d93acd34a357f96b0105aef7d661708c211626` / `7ed66bd9b36fe77e04f3d2423d24e737257aca6d` (identical) | fk.AfterCardsMove, fk.PreCardUse; chưa có request M0 |
| `ty_heg__guowu` | `hegemony/pkg/tenyear_heg/skills/guowu.lua` | `e8d93acd34a357f96b0105aef7d661708c211626` / `c492e2aa2c180f37d8b392eb885882a524e73669` (identical) | fk.EventPhaseStart, fk.CardUsing, "targetmod"; AskForUseActiveSkill #ty_heg__guowu-choose |
| `duoshi` | `hegemony/pkg/standard/skills/duoshi.lua` | `e8d93acd34a357f96b0105aef7d661708c211626` / `40057724a49c8248a8fdf9c6a3b2cbf5ccc81eec` (identical) | fk.EventPhaseStart; chưa có request M0 |
| `ld__lordsunquan_duoshi` | `hegemony/pkg/transformation/skills/duoshi.lua` | `e8d93acd34a357f96b0105aef7d661708c211626` / `76aac89d9b4eafb0d68624dd0a8b7bea7a8914c9` (identical) | fk.EventPhaseStart; chưa có request M0 |

## Evidence và gate batch (03/12/2026)

- Baseline `scratch/evidence/smartai-modular-m2d1-baseline-oaiq3z6f/`: 82/82 AI identity theo evidence baseline, 6/6 native chủ/phó. Freeze thresholds SHA256 `c103ca162396ff17e0ee2fd8c5eb44fda78e6b21b76558a54800c5f07bfe2000`. Binary SHA256 `6432e4d7a05067ecf885c3d58c63f4f8bc8916c8ef92126a54b05ecd65b5cb0e`.
- Candidate `scratch/evidence/smartai-modular-m2d1-candidate-sldomnq6/`: 6/6 lượt chính, 12/12 fingerprint và 12/12 effect; lượt bổ sung chủ thêm 2/2 mỗi loại. Native Quy Tú kiểm GeneralRevealed và GeneralRemoved ở đúng hai slot, bounded GameOver/cleanup 7/7, 0 invalid/worker error. Một lượt chủ có CustomDialog no_decision ngoài trace, khác command mix baseline; thêm một lượt cùng mix, giữ toàn bộ log.
- G5 screening PASS 4/4 median (chủ 146/280, 132/432; phó 165/280, 238/420 µs). Tài nguyên 6/6 cùng command mix: chủ CPU 0.98/0.90/1.00 s, phó 0.92/0.93/0.93 s; ngưỡng 1.00/1.16 s. RSS trong ngưỡng; không thay threshold. Xem `comparison.json`.
- Regression SmartAI ban đầu 16/17: `loadRegistry` kiểm thứ tự hai descriptor nhưng policy được require trước. Sửa fixture theo thứ tự mới, bổ sung assert membership cho 30 ID và duplicate invoke owner. Recheck 17/17 (`test-smart-ai-recheck.log`); Prompt4 5/5 và exact audit 419 requests, 0 missing/failures theo log candidate; Lua 5.4 syntax 3/3.
- Exact-pin reconstruction/rollback PASS từ 5.588 file; QA manifest 5.637 entry MD5 `6e7854edaa3d7d6802e050b2a52f5df2`; QA/release ZIP 5.387/5.387 file mỗi gói. Candidate SHA256 `709d59df9a4b43d02cbb12145c5e7df66eb9b007e652b3ccbe4785835912c921`; release SHA256 `9f3191007efd03e7adb4d8007c2796701e2365aaaefe424c87a273330cad107a`. Xem `package-verification.json`, `reconstruction-ledger.json` và ledger batch.
- M2d.1 PASS phạm vi migration; native đại diện Quy Tú, regression membership/dispatch đủ 30 ID. M2d.2 tiếp tục review retaliation theo caller và event Damage trước freeze. G5 toàn ván/G7 M6 và M4 ShowCard V1 vẫn OPEN. Pin giữ nguyên.

[Ledger M2d.1](SMARTAI_MODULAR_M2D1_AI_LEDGER.csv).
