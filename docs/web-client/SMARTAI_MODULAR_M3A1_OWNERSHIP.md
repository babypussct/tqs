# SMARTAI-MODULAR M3a.1 — Active profile pilot

05/12/2026 — CLOSED — PASS. Source freeze, native pilot, matched baseline/candidate, G5, packaging/reconstruction/rollback hoàn tất ở phạm vi bounded local.

| Canonical ID | Profile giữ nguyên | Rule và surface native đã kiểm |
| --- | --- | --- |
| `ofl_heg__jianji` | `isFriend(target)`, `110 - 5 * min(hand, 8)`, ngoài ra 0. | `jianji.lua`: một mục tiêu khác self, không material, draw/show và offer dùng bài. Pilot đồng minh, cancel, tie theo thứ tự offer; chủ/phó. |
| `ty_heg__boyan` | Đồng minh `40 * max(0, maxHp-hand) - 45`; địch có bài tay và Sát hợp lệ từ self `115 - 65 * draws`, ngoài ra 0. | `boyan.lua`: một mục tiêu khác self, bù bài, mark cấm sử dụng/đáp bằng bài tay và manoeuvre. Native đồng minh, địch có Sát hợp lệ và cancel ở chủ/phó. |
| `ol_heg__sanchen` | Self 92, đồng minh 72, ngoài ra 0. | `sanchen.lua`: `sanchen-turn` loại mục tiêu đã dùng, draw/discard và reset history/cấp `pozhu` khi đủ loại. Pilot self, đồng minh, cancel; chủ/phó. |
| `ol_heg__zhuanzheng` | Self 80, ngoài ra 0. | `zhuanzheng.lua`: target filter và giới hạn banner theo round, self draw 1, giữ deputy. Pilot self ở chủ/phó. Nhánh khác self không có native riêng ở pilot. |

Provenance 4/4 rule SHA256 và Git blob khớp inventory [M3 ownership](SMARTAI_MODULAR_M3_OWNERSHIP.csv), exact Hegemony pin `e8d93acd34a357f96b0105aef7d661708c211626`, working runtime và control M2d.11. Không sửa luật.

## Contract migration

- `SmartAI:findStrategyOfSkill` kiểm Prompt4 baseline và skeleton, duyệt `ai_strategies[tp]` từ cuối, resolve reuse, `matchContext`; chỉ nếu không có match mới dùng `HegemonyActive` cho `AI.ActiveStrategy`, `ActiveSkill`, mode Hegemony và profile tồn tại. Giữ thứ tự này, nil fallback và điều kiện Prompt4. `handleAskForUseActiveSkill` giữ các dashboard/virtual special-case, ưu tiên current skill rồi handler name, validation/reply lifecycle. Caller PlayCard cũng đi qua cùng strategy lookup.
- `HegemonyActive.getStrategy`: cache theo tên; factory giữ `use_priority=4`, kiểm selected skill, mặc định ngưỡng 0 nếu cancelable và `-math.huge` nếu compulsory, chỉ thay best khi `value > bestValue`, giới hạn search 48 selection, replay/feasible và interaction cleanup. Bốn profile chỉ cung cấp score, không có material/interaction riêng. Giữ thứ tự target, tie-break, score, API faction và dữ liệu bài tay self. Không tăng tactical score, không đăng ký `addAI` trùng.
- Đã chuyển score profile nguyên dạng vào owner canonical dưới `tqsvn/skills/` theo registry xác định; factory/cache và selection chung ở `hegemony_active.lua`. [Ledger](SMARTAI_MODULAR_M3A1_AI_LEDGER.csv) ghi 6 delta (2 sửa, 4 thêm), core pin `3c40e0f8dc54608a3b862c0cfcad80e5e61f5e02`. Regression registry/precedence và exact candidate identity PASS.

## Evidence hiện tại

- Bổ sung Boyan chọn địch ở cả chủ và phó trên control frozen. Fixture chỉ định một địch trong tầm Sát có đủ bài tay so với giới hạn máu. Cả hai lượt pilot mới đạt điểm 115, chọn đúng mục tiêu, không rút thêm bài, áp cấm sử dụng và đáp bằng bài tay, rồi kết thúc qua bounded GameOver. Lượt thử đầu có hai địch đồng điểm được giữ trong `natural-order/`.
- Zhuanzheng luôn cho phép nhắm chính mình khi kỹ năng còn lượt dùng và người chơi có thể dùng kỹ năng. `Player:distanceTo(self)` trả 0 và `H.compareKingdomWith(self, self)` trả true. Banner round đạt 2 khóa toàn bộ kỹ năng. Ma trận giữ hai ca self chủ/phó và không tạo trạng thái giả lập để loại self.
- Với offer tự nhiên, `AI:getEnabledTargets()` duyệt dashboard Photo theo `pairs()`. Các lượt Boyan accept chủ ghi cùng fingerprint trạng thái, reply, score và effect nhưng khác fingerprint thứ tự offer. Matched fixture giữ nguyên tập mục tiêu hợp lệ và truyền chúng theo thứ tự ghế vào quyết định thực. Ca Jianji đồng điểm vẫn assert mục tiêu đủ điều kiện xuất hiện đầu tiên trong offer. Evidence dùng offer cố định cho matched/G5 và giữ trace thứ tự tự nhiên riêng.

- 18/18 native pilot chạy mới (`*-pilot-03.log`), 18 exact `AskForUseActiveSkill` decision và effect/cancel trace; 124 request tổng, 17 fallback, 0 invalid, 0 worker error, 18/18 bounded GameOver/cleanup. Không suy ra full-match hoặc non-regression candidate. Cả 18 fixture Lua 5.4 syntax PASS; SmartAI 17/17 PASS.
- Freeze control M2d.11 111/111 AI Lua, 5.665 manifest entry, QA MD5 `43c8ff1b69d56f9959e96ad80a432baf`; package tree SHA256 `fcca31bd8f2e60cb4d022e8759d935a87c70f46cd6c7c1b9d4d85dd3c51e529c`. Copy `frozen-control/` khớp từng file. Native ARM64 SHA256 `6432e4d7a05067ecf885c3d58c63f4f8bc8916c8ef92126a54b05ecd65b5cb0e`.
- `scratch/evidence/smartai-modular-m3a1-preflight/native-pilot.json` SHA256 `ac3993c0c8a70f91bb6e216dbfb21f6b82f83c628158a67a03b344eb7e8e2977`; `source-freeze.json` SHA256 `f3c76cca2e189cf62440ffa3b9eff12f2ce588a35481fe2b1d90195390b94514`. Log pilot cũ và fixture failure giữ nguyên. TCP 19681/9000 và UDP 19681 bind kiểm tra lại PASS.
- Matched baseline 66/66 (22 fixture × 3) PASS. Mỗi fixture lặp lại fingerprint input, offer, output, score và effect. Jianji chủ/phó có cả hai hướng offer, đổi mục tiêu khi đảo thứ tự và giữ score 105. 462 request, 49 fallback, 0 invalid/worker error; 66/66 bounded GameOver và cleanup.
- Freeze G5 dùng max + max(sàn, range) như M2d.11, với sàn 100 µs theo fixture cho decision, 1 MiB RSS và 0,05 s CPU theo fixture/command mix. Có 12 command mix và 33 nhóm fixture/mix; 11 nhóm chỉ có một mẫu. Decision đo quanh native `makeReply` trong fixture cố định offer, CPU/RSS đo bằng `/usr/bin/time -l`. Candidate dùng cùng harness và ngưỡng.
- `scratch/evidence/smartai-modular-m3a1-preflight/matched-baseline.json` SHA256 `f96280294c674669ecbbae7291b458c5b1154a2877cf5c7963497a19e93a104d` chứa digest freeze, runner, fixture, log và ngưỡng. Chạy lại kiểm chứng bằng `python3 scratch/evidence/smartai-modular-m3a1-preflight/verify-baseline.py`.
- `ld__yigui`, `turban_shell_cup_skill&` và khác biệt manifest working/staging vẫn cần review riêng trước batch liên quan. Không đổi pin, Lua runtime, manifest, commit/push/deploy trong checkpoint này.

## Nghiệm thu candidate

- 115/115 AI file SHA256 khớp working/staging; SmartAI 17/17, Prompt4 5/5 chạy lại PASS; exact audit 419 request sites, 0 missing/0 failure theo evidence candidate. Matched candidate 66/66 (22 fixture × 3), 66 exact trace/effect, 462 request, 49 fallback, 0 invalid/worker error, bounded GameOver/cleanup 66/66.
- G5 median 22/22. Candidate decision 973–2.604 µs, CPU 0,86–1,00 s, RSS 90.144.768–93.601.792 B. Tài nguyên ban đầu 59/66; 6 lượt lệch command mix, 1 Sanchen ally chủ CPU 1,00 s so với ngưỡng 0,99 s. Chạy 12 cặp control/candidate đã định trước trên 5 fixture, 9/9 cặp cùng frozen command mix đạt ngưỡng, 3 cặp lệch mix lưu đủ. Sanchen cùng stratum gốc CPU 0,93 s; tất cả 7 vị trí có cặp đủ điều kiện riêng. G5 tài nguyên 66/66 sau đối chứng; không điều chỉnh ngưỡng, không bỏ log gốc.
- `scratch/evidence/smartai-modular-m3a1-preflight/g5-final-disposition-20261205.json` SHA256 `e3a4ef769f2d3357a7c4e9b8c1e94ea14fda304cf3988a9da44d5b92b903cb99`. `verify-resource-disposition.py` kiểm lại 156 log (66 control, 66 candidate, 24 đối chứng), fixture/binary/manifest, trace/effect, CPU/RSS và cleanup. TCP 19681/9000, UDP 19681 bind PASS, thư mục QA tạm absent.
- Packaging/reconstruction/rollback PASS theo `package-verification.json` và `reconstruction-ledger.json`: 5.588 pin files, 5.669 native manifest entries, QA/release bundle 5.419 file mỗi gói. QA MD5 `a42d22ed6cc40fe4419fa23b3ab7e67e`, release MD5 `9bd04561e79d18ed69a7a04cacc8c6b9`, candidate tree SHA256 `11bd4f47e2bfc6abf14b9a31ccb2992c6db42b8bc827d11410517792dc297511`; rollback M2d.11 khớp control frozen.
- M3a.1 CLOSED; M3 và G4/G5/G7 tích hợp M6 còn OPEN. Bước tiếp theo freeze candidate M3a.1 và chọn batch kế tiếp sau review owner/provenance. Chưa commit/push/deploy.
