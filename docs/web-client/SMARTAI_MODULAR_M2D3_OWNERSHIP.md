# SMARTAI-MODULAR M2d.3 — Shared offered enemy

## Ownership và precedence

Review 45 prompt: 11 offeredGain, 7 offeredEnemy và 27 contextualOffer (inventory `scratch/evidence/smartai-modular-m2d3-baseline/prompt-review.json`). Chọn offeredEnemy vì cả 7 prompt (6 canonical ID) có cùng semantics: lấy player từ trường 3 của prompt, trả `enemy(ai, target) == true`. Chuyển sang `tqsvn/shared/offered_enemy.lua`, dùng `shared/prompt_player.lua` và `shared/enemy.lua`. Giữ lookup theo exact prompt độc lập canonical name, lọc nil/self/dead, quan hệ phe hiện hành, không đọc bài ẩn hoặc thêm RNG. Unknown key trả nil; prompt khớp nhưng target không hợp lệ hoặc không phải địch trả false. Registry chặn duplicate invokePrompt với shared offered enemy. Giữ API profile, canonical cost alias và thứ tự loader.

Caller SmartAI giữ acceptedTriggerCost/Marks/mode guard trước Trigger. Trigger giữ normalize prompt, fake reveal, canonical main skill, offeredGain, offeredEnemy, contextualOffer, gongxiu, gain, specialized, descriptor invoke, retaliation, fenming, invokeForPrompt và các prompt còn lại. Skeleton fallback chỉ khi nil. Deferred offeredGain và contextualOffer (bao gồm `ty_heg__zhente` dùng trường 2) vì cần phân nhóm riêng. Không thay rule, pin hoặc upstream addAI.

## Exact rule provenance

| Canonical | Prompt | Event | Rule path | Exact pin / blob |
| --- | --- | --- | --- | --- |
| `heg__yidu` | `#heg__yidu-invoke` | CardUseFinished | `hegemony/pkg/jin_zqdl/skills/yidu.lua` | `e8d93acd34a357f96b0105aef7d661708c211626` / `3d50365cd233308f6250af47c88a893a24a37427` |
| `ld__liangfan` | `#ld__liangfan-prey` | Damage | `hegemony/pkg/lord_ex/skills/liangfan.lua` | `e8d93acd34a357f96b0105aef7d661708c211626` / `d8e51fde38ec67ee39355717e1194137a623122c` |
| `m_heg__kuangfu` | `#m_heg__kuangfu-invoke` | Damage | `hegemony/pkg/mobile_heg/skills/kuangfu.lua` | `e8d93acd34a357f96b0105aef7d661708c211626` / `d5832cd0617470d61766523b198cac27d0222fb4` |
| `ol_ex__pojun` | `#ol_ex__pojun-invoke` | TargetSpecified | `ol/pkg/ol_exyj/skills/pojun.lua` | `ceee01b97dfc0b01eae27e6d5f2fabf6ead46413` / `f236ab5c048387555880459e02602c305af88b32` |
| `ty_heg__deshao` | `#ty_heg__deshao-invoke` | TargetSpecified | `hegemony/pkg/tenyear_heg/skills/deshao.lua` | `e8d93acd34a357f96b0105aef7d661708c211626` / `e04d56ece27239c9b7408ee5896c5ded297b7aec` |
| `ol_heg__caiwang` | `#ol_heg__caiwang-discard` | CardRespondFinished, CardUseFinished | `hegemony/pkg/online_heg/skills/caiwang.lua` | `e8d93acd34a357f96b0105aef7d661708c211626` / `9d0c69be7dbbfd3f5b184e88634273b584560f4c` |
| `ol_heg__caiwang` | `#ol_heg__caiwang-prey` | CardRespondFinished, CardUseFinished | `hegemony/pkg/online_heg/skills/caiwang.lua` | `e8d93acd34a357f96b0105aef7d661708c211626` / `9d0c69be7dbbfd3f5b184e88634273b584560f4c` |

Cả 6 pinned blob được recompute từ M0 pinned-text archive, runtime/staging parity 6/6. `heg__yidu` có local overlay từ trước (runtime blob `bb26b7cae49a946392a45c5a44efb20031a7d8b9`, pinned blob `3d50365cd233308f6250af47c88a893a24a37427`), sửa `#target` thành `#targets` và guard `#targets == 1`. Kiểm byte-equality với pin ban đầu phát hiện overlay, đối chiếu lại pin/blob và runtime/staging, giữ nguyên overlay. Năm rule còn lại byte-identical với pin. AI facade, registry và module thuộc local overlay (path absent ở core pin), PORT logic local, KEEP rules. Review SHA256 `ec93b4ffb4a8f5497269e51e11d9f64618a37baa06903ddc5fe8da7a0b7d300a`.

## Evidence (03/12/2026)

- Baseline `scratch/evidence/smartai-modular-m2d3-baseline/`: 84/84 AI identity, SHA256 `538c6b7c261d0d21d162a1dd472aa4993fd1691834c24d8cdb0bbe6ed55958ff`; native 6/6 (3 chủ/3 phó); freeze SHA256 `6fb604823564972fbf60fed4cffdc39eeda7a47bce57ee209041b08368375cf8` trước migration. Binary SHA256 `6432e4d7a05067ecf885c3d58c63f4f8bc8916c8ef92126a54b05ecd65b5cb0e`.
- Candidate `scratch/evidence/smartai-modular-m2d3-candidate/`: 85/85 AI parity, identity SHA256 `15be141fa8df05e0d8882167195e317dc76e83d545e9fdccaf1776438241a5f3`. SmartAI 17/17 trước/sau, Prompt4 5/5 trước/sau, Lua 5.4 syntax 3/3 (dùng Homebrew lua@5.4 sau khi `luac5.4` không có trên PATH). Regression đủ 7 prompt enemy/ally/unknown/self/dead/missing/malformed/wrong field, exact key, nil/false, precedence canonical gain, cost alias, no hidden hand read, loader order và duplicate prompt owner. Exact audit 419 requests, 0 missing skill, 0 failures.
- Native candidate 6/6, matched fingerprints 12/12, effects 12/12, 0 invalid/worker error, bounded GameOver/cleanup 6/6. Fixture Đức Thiệu (`ty_heg__deshao`, `ty_heg__yanghu` chủ/phó đã lộ), Slash đen từ địch/đồng đội qua room:useCard, fixed semantic hands, seed 1780420130. Source hand delta -2 địch/-1 đồng đội. Trace public source/target/card/own hand, quyết định accepted/no_decision giống baseline. Native đại diện Đức Thiệu; 5 ID còn lại kiểm regression/provenance, không suy ra native riêng hoặc fake reveal của từng rule.
- G5 bounded decision 4/4, resource 6/6 cùng command mix, comparison SHA256 `c444c438e7020966e6045ea54c0801399e419cf16a5b19e99a1908f003c145f2`.

| Slot/case | Baseline median (µs) | Candidate median (µs) | Freeze threshold (µs) |
| --- | ---: | ---: | ---: |
| Chủ/địch | 717 | 463 | 902 |
| Chủ/đồng đội | 533 | 494 | 849 |
| Phó/địch | 620 | 753 | 885 |
| Phó/đồng đội | 463 | 565 | 722 |

CPU chủ 0.92/1.03/0.99 s, phó 1.04/0.98/1.00 s (≤1.08 s cả hai slot); RSS chủ 90.75–90.87 MB (≤91.93 MB), phó 90.72–90.88 MB (≤91.85 MB). Không đổi threshold. Candidate phó median tăng ~21–22%, vẫn trong freeze.

- Reconstruction từ 5.588 pinned files + reviewed deltas, rollback baseline PASS; QA-only instrumentation tách riêng, release không chứa QA package. QA manifest 5.639 entry, MD5 `1423474f5a45f31033c0d4ea143ef05b`; QA/release ZIP 5.389 file/gói. Candidate SHA256 `23745dfc36da025355784ea58c76ecb570803db67bac7f9a036444ad7684215d`, release SHA256 `87724417a2559cc143928b2915d957e988d5a83aeda022fd8e0949335f07a31e`, rollback baseline SHA256 `b91cd34f949a96c39c15ca25624b6294675c55bc6534d5f3d6eddad232e2cc35`. Evidence `package-verification.json`, `reconstruction-ledger.json`.
- M2d.3 PASS phạm vi offeredEnemy. M2d.4 review offeredGain 11 prompt, xác nhận variant canonical (đặc biệt diaodu), freeze batch trước migration; contextualOffer còn OPEN. G5 toàn ván/G7 M6 và M4 ShowCard V1 Diệt Dực OPEN. Chưa retarget pin thật, chưa commit/push/deploy.

[Ledger M2d.3](SMARTAI_MODULAR_M2D3_AI_LEDGER.csv).
