# SMARTAI-MODULAR M2d.4 — Shared offered gain

## Ownership và precedence

11 prompt, 12 canonical ID. Owner `tqsvn/shared/offered_gain.lua` dùng allowlist exact key và pattern predicate của `gain_invoke.lua`. Registry load sau offered_enemy, trước descriptor; `hasOfferedGain` trả boolean, miss tiếp tục dispatch ở Trigger. Registry từ chối descriptor trùng prompt; hai shared allowlist disjoint. Trigger vẫn normalize chuỗi và split `:`, fake reveal, canonical main skill alias, offeredGain, offeredEnemy, contextualOffer, gongxiu, canonical gain, specialized, descriptor, retaliation và các fallback cũ. SmartAI giữ acceptedTriggerCost/Marks trước Trigger và skeleton fallback khi nil. Không đọc state/hidden hand, không gọi RNG. 27 contextualOffer tiếp tục OPEN. Không đổi rule/pin/addAI.

## Exact rule provenance

| Canonical | Prompt | Event | Rule path | Exact pin / blob |
| --- | --- | --- | --- | --- |
| `diaodu` | `#diaodu-invoke` | CardUsing | `hegemony/pkg/transformation/skills/diaodu.lua` | `e8d93acd34a357f96b0105aef7d661708c211626` / `b8254a2a2c5f6828e5130e37104fec64fddc6c19` |
| `nos_heg__diaodu` | `#diaodu-invoke` | CardUsing | `hegemony/pkg/hegemony_nos/skills/diaodu.lua` | `e8d93acd34a357f96b0105aef7d661708c211626` / `cf82496055c7e6cbe2f7f08e8fd81193e972bd5c` |
| `yishi` | `#yishi-invoke` | AfterCardsMove | `ol/pkg/wende/skills/yishi.lua` | `ceee01b97dfc0b01eae27e6d5f2fabf6ead46413` / `5c127d558a2281f15ba45d465f3d0247ec38a980` |
| `kangkai` | `#kangkai-self` | TargetConfirmed | `sp/pkg/sp/skills/kangkai.lua` | `ab42a3fbba1e15e424b942e29ac8e0157c7086fc` / `2428b043face608415b769b5c6a261d9e54c8959` |
| `ld__congcha` | `#ld__congcha-draw` | DrawNCards | `hegemony/pkg/lord_ex/skills/congcha.lua` | `e8d93acd34a357f96b0105aef7d661708c211626` / `7320b95f0f8de6b42769d06e3dbc19eab37fa701` |
| `ld__tongdu` | `#ld__tongdu-ask` | EventPhaseStart | `hegemony/pkg/lord_ex/skills/tongdu.lua` | `e8d93acd34a357f96b0105aef7d661708c211626` / `80f347909c20f05e4ab0c6a2e56de6aea8d422ae` |
| `ofl_heg__kangkai` | `#ofl_heg__kangkai-draw` | TargetConfirmed | `hegemony/pkg/offline_heg/skills/kangkai.lua` | `e8d93acd34a357f96b0105aef7d661708c211626` / `f7d01012cec988a4beb3f6deae88fa3ee9eb0b9b` |
| `ol__wanwei` | `#ol__wanwei1-invoke` | AfterCardsMove | `ol/pkg/xinghe/skills/wanwei.lua` | `ceee01b97dfc0b01eae27e6d5f2fabf6ead46413` / `7c80db324a14e640beafa26bb71d151e642937fe` |
| `ol_heg__zongpei` | `#ol_heg__zongpei-invoke` | AfterCardsMove | `hegemony/pkg/online_heg/skills/zongpei.lua` | `e8d93acd34a357f96b0105aef7d661708c211626` / `13575ed5ea27283442385db997666d2fc646f369` |
| `shilus` | `#shilus-invoke` | Death | `hegemony/pkg/lord_ex/skills/shilus.lua` | `e8d93acd34a357f96b0105aef7d661708c211626` / `9404794af9ddbdc440d1841356dc6ca7dd3899ff` |
| `ty_heg__chengshang` | `#ty_heg__chengshang-invoke` | CardUseFinished | `hegemony/pkg/tenyear_heg/skills/chengshang.lua` | `e8d93acd34a357f96b0105aef7d661708c211626` / `7562317ab6350bb20922892d096f9eb1a3d23777` |
| `ty_heg__zhukou` | `#ty_heg__zhukou` | Damage | `hegemony/pkg/tenyear_heg/skills/zhukou.lua` | `e8d93acd34a357f96b0105aef7d661708c211626` / `f761fa38567fdabe26fed907719dcce708136d06` |

M0 inventory thiếu `nos_heg__diaodu`; kiểm literal call trên pinned tree xác nhận cả `ld__lvfan` (`diaodu`) và `nos_heg__lvfan` (`nos_heg__diaodu`) gọi cùng `#diaodu-invoke` tại CardUsing. Cả hai xử lý lần dùng trang bị đầu tiên trong lượt của đồng phe, hỏi mục tiêu và rút một lá. Cả 12 rule blob đối chiếu M0 exact pinned archive, runtime và staging byte-equal. AI facade, registry và module là local overlay (path absent ở core pin), PORT logic local, KEEP rules. Review SHA256 `00eed11a23ec54b8172364b9942b5a375a81e4c8ef41077cd635e8ba1eca441d`.

## Evidence (03/12/2026)

- Baseline `scratch/evidence/smartai-modular-m2d4-baseline/`: 85/85 AI identity từ working tree M2d.1–3, SHA256 `15be141fa8df05e0d8882167195e317dc76e83d545e9fdccaf1776438241a5f3`; native 6/6 (3 chủ/3 phó); freeze SHA256 `993e83db4f4b4e553226ac9cab9ccb917b24b5a40c06e63b8855f683a1069da2` trước migration. Baseline phó pilot lỗi assertion line 167 do roster thiếu ld__lvfan, đã sửa fixture và chạy đủ 3 lần thành công trước freeze; log lỗi được giữ riêng `deputy-fixture-failed.log`.
- Candidate `scratch/evidence/smartai-modular-m2d4-candidate/`: 86/86 AI parity, identity SHA256 `c0c539465b01839622ab84085d91aebed9cc027c3dd7a15598451f4758e8d0b4`; SmartAI 17/17 trước/sau, Prompt4 5/5 trước/sau, Lua 5.4 syntax 3/3. Regression 11 exact key/12 ID, suffix, canonical mismatch, cost alias, nil/false, mode/fallback, no RNG/state read, loader order, duplicate descriptor. Native fixture 2 rule Điều Độ thật, cả hai tướng đã lộ ở chủ hoặc phó, cùng seed 1780420130, fixed semantic hands, bot dùng trang bị qua room:useCard, hand delta +1 (dùng 1 trang bị, rút 2 lá), trang bị nằm ở e. 10 canonical còn lại regression/provenance.
- Native binary SHA256 `6432e4d7a05067ecf885c3d58c63f4f8bc8916c8ef92126a54b05ecd65b5cb0e`.
- Exact audit 419 requests, 0 missing skill, 0 failures.
- Native candidate chính 6/6, bổ sung 1 lượt chủ cho resource mix; matched fingerprints/decisions 14/14 (12 chính + 2 bổ sung), effect 7/7, invalid/worker error 0, bounded GameOver/cleanup 7/7. Lượt chủ đầu có 1 CustomDialog no_decision/fallback ngoài 2 request Điều Độ; trace offeredGain vẫn matched, 0 fallback AskForSkillInvoke. Giữ log, loại lượt này khỏi resource comparison theo frozen command-mix rule, bổ sung đúng 1 lượt đủ mix.
- G5 bounded decision 4/4, resource 6/6 cùng command mix, comparison SHA256 `e3c778de12bcbd9c20a7e9972c7203616b249b38fc9338751a9b65b452c31c0f`.

| Slot/canonical | Baseline median (µs) | Candidate median (µs) | Freeze threshold (µs) |
| --- | ---: | ---: | ---: |
| Chủ/diaodu | 475 | 162 | 643 |
| Chủ/nos_heg__diaodu | 390 | 167 | 853 |
| Phó/diaodu | 413 | 423 | 796 |
| Phó/nos_heg__diaodu | 455 | 428 | 558 |

CPU chủ 0.87/0.94/0.95 s (≤1.00), phó 0.95/0.95/0.97 s (≤1.02); RSS chủ 90.55–90.65 MB (≤91.67 MB), phó 90.64–90.65 MB (≤91.68 MB). Không đổi ngưỡng.

- Reconstruction từ 5.588 pinned files + reviewed delta, QA rollback byte-equal baseline và release rollback byte-equal M2d.3, QA instrumentation tách riêng. Native QA manifest 5.640 entry MD5 `e64fe3a3ef08bebc46df9cc60acef6c5`; release manifest MD5 `243602f2cf042525f36023b5512bb5ca`; QA/release bundle ZIP 5.390 file/gói, byte-equality PASS. Baseline SHA256 `0dcdca323bbcb0f108e3e61e5a398ed26eb1f282d0f87a6748fe1f5e9940e8aa`, candidate SHA256 `df2c549485b46755ffb428bedea05c497e94990b11ce088ac7d8d428d4d65c98`, release SHA256 `b304940aebc287df4e43830f4c4b025c0a6b850e51469e45d8e0e8d4e10cb696`. Evidence `package-verification.json`, `reconstruction-ledger.json`.
- M2d.4 PASS phạm vi offeredGain. 27 contextualOffer tiếp tục phân nhóm theo semantics; G5 toàn ván, G7 M6, M4 ShowCard V1 Diệt Dực OPEN. Pin giữ nguyên, chưa retarget thật, chưa commit/push/deploy.

[Ledger M2d.4](SMARTAI_MODULAR_M2D4_AI_LEDGER.csv).
