# SMARTAI-MODULAR M2d.2 — Shared retaliation

## Ownership và precedence

Chuyển invoke của năm ID canonical vào `tqsvn/shared/retaliation.lua`. `Registry.hasRetaliation` phục vụ profile/audit, `Registry.invokeRetaliation` giữ đúng vị trí dispatch cũ. Bốn ID Phản Quỹ/Cương Liệt dùng `enemy(ai, damage.from) == true`; `ld__zhiyu` giữ điều kiện bổ sung bài tay ≤ 1. Dùng parent `GameEvent.Damage` qua `shared/event_data.lua`, kể cả khi current event là effect con. `shared/enemy.lua` giữ lọc nil/self/dead và gọi quan hệ phe hiện hành. Policy không đọc bài/tướng ẩn, không thay RNG, trả nil cho tên ngoài membership và giữ false cho quyết định từ chối. Registry chặn duplicate descriptor invoke của cả gain và retaliation; membership hai nhóm được đối chứng không giao nhau.

Caller `SmartAI:handleAskForSkillInvoke` giữ acceptedTriggerCost, Marks và mode guard trước Trigger. Trigger giữ normalize prompt, fake reveal và canonical `main_skill`, offeredGain/offeredEnemy/contextualOffer/gongxiu, gain, specializedInvoke, descriptor invoke, retaliation, fenming, invokeForPrompt và các prompt còn lại theo thứ tự cũ. Skeleton InvokeStrategy vẫn fallback khi Trigger trả nil. Hai caller `Trigger.invoke`/`Trigger.hasInvokeProfile` giữ API. `fankui` và `ganglie` có upstream addAI, giữ nguyên file luật và strategy; `ld__simazhao__fankui` là skill liên quan được cấp bởi suzhi. Card chosen `fankui`/`ld__simazhao__fankui` giữ obtain reason, `hs__ganglie` giữ generic discard, `ganglie` giữ dashboard chọn hai lá khi HP ≤ 2 hoặc expendable, `ld__zhiyu` giữ mandatory discard. Các surface downstream sẽ được rà ở batch thích hợp.

## Exact rule provenance

Năm file luật đối chiếu byte giữa workspace, staging M2d.1 và M0 pinned-text; pin/blob từ inventory M0 và Git blob recompute. Event chung `fk.Damaged`, invoke qua `AskForSkillInvoke` (bao gồm cost mặc định), quyết định lấy parent Damage. Core exact object chưa có trong scratch checkout, evidence M0 pinned-text archive được dùng để xác minh byte và blob. Các file AI thay đổi là local overlay/module, pin core giữ nguyên và path absent ở upstream pin. KEEP các rule/addAI, PORT logic local vào shared policy.

| Canonical | Scope | Rule path | Exact pin / blob |
| --- | --- | --- | --- |
| `fankui` | pool | `freekill-core/standard/pkg/skills/fankui.lua` | `3c40e0f8dc54608a3b862c0cfcad80e5e61f5e02` / `bde1b0d6d761b6cbee8b7e256cb3b3a0657f27ed` |
| `ganglie` | pool | `freekill-core/standard/pkg/skills/ganglie.lua` | `3c40e0f8dc54608a3b862c0cfcad80e5e61f5e02` / `2a9ab5e3601ff5a3acecd63999dff5a514264951` |
| `hs__ganglie` | pool | `hegemony/pkg/standard/skills/ganglie.lua` | `e8d93acd34a357f96b0105aef7d661708c211626` / `b0c777bbcd544855be6a3cd08715b9faf86136e7` |
| `ld__simazhao__fankui` | related | `hegemony/pkg/lord_ex/skills/fankui.lua` | `e8d93acd34a357f96b0105aef7d661708c211626` / `b02635141e5ed9e7e87c29b623d7cf088960ac80` |
| `ld__zhiyu` | pool | `hegemony/pkg/transformation/skills/zhiyu.lua` | `e8d93acd34a357f96b0105aef7d661708c211626` / `94581c9ce62b7c33f3e4327525ab0bf3f0c9c2ff` |

## Evidence và gate batch (03/12/2026)

- Baseline `scratch/evidence/smartai-modular-m2d2-baseline-0udzv0_e/`: 83/83 AI Lua byte/hash parity với working tree trước migration. Identity SHA256 `ebc281ca93f0f681cd4bf222d6c38e26b82a70ef2ca579d924b9418ed1a7458c`; rule provenance SHA256 `1a81b174ac56a3567e34fd38f8acde7b783b9e9246491ded635c738056fc6244`. Regression trước migration 17/17 SmartAI, 5/5 Prompt4. Native 6/6 chính; freeze threshold SHA256 `71216b805dc4b59a714fc2cd6fc24ec644d5757ab9cd3fb1bc13e294be8a5834`. Binary SHA256 `6432e4d7a05067ecf885c3d58c63f4f8bc8916c8ef92126a54b05ecd65b5cb0e`.
- Native pilot baseline có traceback ở GameFinished do fixture M2a.6 còn assert 4/5 trace. Hai effect đã chạy đúng; sửa số trace về 2, giữ log `main-pilot.log`, sau đó chạy lại đủ 3 chủ/3 phó trước freeze. Không dùng pilot lỗi tính gate.
- Candidate `scratch/evidence/smartai-modular-m2d2-candidate/`: 84/84 AI path/hash parity với working tree, đúng 2 file sửa và 1 module mới. SmartAI 17/17 (5 ID, ally/enemy/self/dead/unknown/nil/no parent, ngưỡng bài tay, canonical cost alias, offered prompt precedence, nil/false, duplicate owner và no hidden hand read), Prompt4 5/5, Lua 5.4.9 syntax 3/3, exact audit 419 requests/0 missing mapping, 0 missing skill/0 failures.
- Native 6/6 candidate (3 chủ/3 phó), 12/12 matched fingerprints và 12/12 effects. Fixture Phản Quỹ của `hs__simayi`, tướng đã lộ ở đúng slot, roster/fixed hands/seed 1780420130, Damage từ địch lấy một lá thật, Damage từ đồng đội từ chối (`no_decision` như baseline). Fingerprint thêm source/target seat, damage amount/type, public state và bài của chính AI. 0 invalid/worker error, bounded GameOver và cleanup 6/6. Kiểm đại diện Phản Quỹ, không suy ra native riêng cho bốn ID khác hoặc fake reveal của từng luật.
- G5 decision latency 4/4 median theo ngưỡng freeze (µs), tài nguyên 6/6 cùng command mix; comparison SHA256 `a8263ac6c67371802ec506e08ad6cb2fe11ca112754f09c5b321b77adf33c1e6`.

| Slot/case | Baseline median | Candidate median | Threshold |
| --- | ---: | ---: | ---: |
| Chủ/địch | 228 | 248 | 348 |
| Chủ/đồng đội | 393 | 453 | 536 |
| Phó/địch | 213 | 220 | 327 |
| Phó/đồng đội | 448 | 482 | 674 |

CPU chủ 0.83/0.91/1.00 s (≤1.00), phó 0.94/0.97/0.95 s (≤0.98); RSS cả sáu trong ngưỡng freeze. Không đổi threshold.

- Exact pin + delta reconstruction và rollback PASS từ 5.588 file, kiểm QA-only instrumentation riêng, gói release không chứa QA package. QA manifest 5.638 entry, MD5 `833392f7997eb5a70be7cc6eca9f6ce1`; QA/release bundle 5.388 file/gói. Candidate SHA256 `8c4568428437ef57a7a9d5fd3c7f243f9a7103e62bce3b6b799820e4ef793b46`; release SHA256 `aa0e89e28be42a3926a0c340d204c101485a9d28d498a52327600c4eb72252a4`. Rollback baseline SHA256 `e3b88ad63d7d8dfb45d5bc283e013cbf303a1233706263258c18feff9be73262`. Xem `package-verification.json`, `reconstruction-ledger.json` và ledger batch.
- M2d.2 PASS phạm vi shared invoke. Tiếp theo M2d.3 review nhóm offeredGain/offeredEnemy/contextualOffer theo canonical và prompt, chọn policy cùng semantics rồi freeze baseline. G5 toàn ván/G7 M6 và M4 ShowCard V1 Diệt Dực vẫn OPEN; chưa retarget pin thật, chưa commit/push/deploy.

[Ledger M2d.2](SMARTAI_MODULAR_M2D2_AI_LEDGER.csv).
