# SMARTAI-MODULAR-M3A2-G5-REQUALIFICATION — G5 Resource Qualification V2

07/12/2026 — **G5 V2 PASS; phương án A được chấp thuận, M3a.2 batch acceptance PASS**. Phạm vi là qualification resource của hai vị trí còn OPEN trong `shunfu-order-forward-deputy`. Migration và behavioral qualification M3a.2 đã PASS trong phạm vi bounded; candidate acceptance PASS theo tiêu chí sửa đổi; historical causal attribution vẫn OPEN. M6 G5 tích hợp vẫn là gate riêng.

## 1. Identity và phạm vi

Evidence root lịch sử: `scratch/evidence/smartai-modular-m3a2-preflight/`. Dùng đúng hai cây bất biến, copy vào staging QA độc lập:

| Thành phần | Identity |
| --- | --- |
| Control | `sishiling-revised-control/`, tree SHA256 `47b1126975d4d4d936de9ddf1adbb0a2f888fb2c5b5dfba77b0076bf71b51a27`, manifest MD5 `57e70c9e32f5e4a96c4a6f98408e7485` |
| Candidate | `native-candidate-runtime/`, tree SHA256 `c961d3ef2f8fd3522eb6c4a8466e6da07bff16ea1e9e0321f0c43c14ddef8684`, manifest MD5 `a17645fde081a99c6f0218c3004d78c2` |
| Core / Hegemony | `3c40e0f8dc54608a3b862c0cfcad80e5e61f5e02` / `e8d93acd34a357f96b0105aef7d661708c211626` |
| Native ARM64 | `6432e4d7a05067ecf885c3d58c63f4f8bc8916c8ef92126a54b05ecd65b5cb0e` |
| Baseline freeze | `0811453b61b91e0f1639e42abda54112df6a83c40dab28024cf68caece2070ab` |
| Historical disposition | `bccd34426fa9c2df7c9dfe2551ed76a2c2d7a2ac802cae2f4e3e5fb7389395db` |
| Refresh audit | `51e563a555692e5d100190b0115268559f8c286cfe1e90fc8eba4d7e7c26326e` |

Giữ nguyên AI, rule, pin, runtime source, manifest gốc, 197 native logs và startup lỗi riêng. Giữ 61/63 historical resource, overrun candidate 1,12 s và control reverse-main 1,04 s. Ghi evidence V2 trong thư mục mới `resource-qualification-v2/`; manifest lịch sử chỉ đọc. Mọi QA overlay phải có diff/hash, scope test-only, cùng nội dung trên hai lane, tách khỏi artifact phát hành.

## 2. Fixture contract và kiểm soát input

- Cùng mode `new_heg_mode`, cấu hình phòng, catalog, quota, seat/role/kingdom, chủ/phó, offer order, fixed hands, draw pile, starting HP/marks/history, reveal và bounded termination. Roster hợp lệ theo luật pin, đủ cặp tướng và seat; giữ semantic contract của Shunfu forward deputy: offer hai target theo thứ tự thuận, score 0, chọn hợp lệ qua compulsory path, hand_delta=1, slash_offers=1, slash_used=1. Với đường gọi Sishiling của V2, yêu cầu `sishiling_history_round=1` và `shunfu_history_game=0`. Fixture forward deputy trực tiếp ghi Shunfu qua `handleUseCardReply → useSkill`. Sishiling gọi `askToUseActiveSkill → onUse` cho Shunfu, nên chỉ lần dùng Sishiling qua `handleUseCardReply` được ghi. Sáu log Sishiling lịch sử (ba mỗi lane) đều ghi Shunfu game history bằng 0. Giữ selection/reveal và downstream effect tự nhiên theo handler thật. Không sửa relation để tạo accept, ép fallback, gọi thêm predicate hoặc synthesize effect.
- Exact source `GameLogic:run()` shuffle seat, prepareGlobalSkills, assignRoles, adjustSeats, chooseGenerals, buildPlayerCircle, broadcastGeneral, prepareDrawPile, attachSkillToPlayers rồi prepareForStart. Roster phải được xác lập qua offer và legal reply trước khi chooseGenerals hoàn tất, trước broadcast và roster-specific attach; global skill registration diễn ra sớm hơn và được đối chiếu riêng. Không thay roster tại GamePrepared. Giữ normal engine registration/reveal và initial CustomDialog thật; nếu chưa tạo được legal offer/roster với AI thực, Q1 OPEN. Không ghi đè kết quả AI để buộc parity.
- Dùng seed gốc 1780420130 (đã sử dụng trước V2), một workload cố định, không dò seed. Kiểm soát cả room RNG và Lua RNG trước lần tiêu thụ đầu tiên, catalog iteration/order, seat shuffle, role shuffle, initial offer/result và draw pile. Ghi stream, callsite, ordinal, digest kết quả/trạng thái, reset boundary; chỉ đọc state bằng cơ chế không tiêu thụ RNG. Nếu runtime không cung cấp state trực tiếp, chứng minh seed và toàn bộ consumption trace đến checkpoint với coverage audit; gap chưa giải thích khiến Q1 OPEN.
- Cố định initial hand theo trueName/suit/color và thứ tự; dùng normal draw hoặc chuẩn bị pile trước draw, kiểm legal multiplicity và mapping. Fingerprint input AI phải tương đương theo semantic state và thứ tự, gồm offers, relation/visibility hợp lệ và state mà handler có thể đọc. Canonical serialization ổn định, bỏ địa chỉ object và ID phiên bằng mapping seat/ordinal nội bộ; không sort các cấu trúc có ý nghĩa thứ tự.

## 3. Q0–Q7 và evidence bắt buộc

| Gate | Acceptance |
| --- | --- |
| Q0 | Hash toàn bộ evidence lịch sử (bao gồm log lỗi, reports, runner, fixture, tree/manifest/binary) trong inventory read-only trước và sau. Đối chiếu frozen baseline 63/63, candidate 63/63, previous disposition và 11 source hashes. Freeze plan, fixture/overlay, verifier, config, binary, schedule, seed, limits, schema, host/toolchain trước native. |
| Q1 | Initial input fingerprints, RNG trace và roster hợp lệ, ổn định giữa các lượt và hai lane; không có post-attach roster replacement. |
| Q2 | So sánh game global registry, roster-specific trigger/status/related registration, event/priority/dispatch order, fake/listed/prelight/reveal và effective ownership trước/ sau attach, GamePrepared, RoundStart, reveal, extra Play, Shunfu, Slash và GameOver. So sánh game skill registry theo canonical semantics; AI registry ownership khác đúng ba migration đã review, giữ effective strategy/precedence. Capture kết quả hasSkill/filter/triggerable/canRefresh tại call thật, không gọi thêm. |
| Q3 | Ordered request trace 100%: ordinal, phase, event ancestry/callsite, canonical owner/provenance, semantic input/offer/reply fingerprints, feasibility, fallback reason, cost/effect; đối chiếu state transitions và actual refresh delta trước/sau (marks, skill membership, registration, filter, hand semantics, HP/history). Match toàn bộ kể cả initial selection, bounded GameOver và không invalid/worker error. Aggregate mix là kiểm tra bổ sung. |
| Q4 | Measurement build tách full provenance instrumentation; cùng QA setup, binary, config, fixture, workload và lifecycle. Còn minimal existing trace/effect/mix và bounded checkpoint digests để liên kết với Q1–Q3; audit diff chỉ bỏ observer/diagnostic, chứng minh observer không đổi RNG/dispatch/behavior. Nếu minimal evidence chưa đủ xác nhận workload thực tế từng lượt, Q4 OPEN. |
| Q5 | Hai block measurement đã định trước, cả hai đạt, cùng semantic workload signature, mỗi lane 3/3 mỗi block; không thay đổi fixture/seed/config giữa block. Báo raw, median, max, paired delta, sample count, failures và độ phân giải CPU. |
| Q6 | Review evidence và coverage, resource V2, historical causal attribution và quyết định riêng về thay thế gate cũ. |
| Q7 | Lưu digest, report/verifier độc lập, toàn bộ attempts, cleanup, ownership/ledger impact, CODEX_STATE/PLAN và checkpoint. |

Evidence ghi ordinal/canonical allowlist và digest, aggregate hoặc delta đã sanitize; không lưu raw hidden hand/general/card/target ID, prompt, credential, raw exception. Không thu thêm private gameplay state ra ngoài QA process. Giữ thứ tự có ý nghĩa; digest schema và scope phải giống nhau.

## 4. Số lượt và resource gate (đề xuất cần thống nhất)

Pre-register đúng 9 cặp, tối đa 18 lần khởi động native cho protocol này. Một fixture/seed cố định; C = exact revised control, N = candidate.

| Block | Cặp | Thứ tự | Mục đích |
| --- | --- | --- | --- |
| Provenance | P1–P3 | C/N, N/C, C/N | Q1–Q3, full observer |
| Measurement A | A1–A3 | N/C, C/N, N/C | Q4, measurement tối giản |
| Measurement B | B1–B3 | C/N, N/C, C/N | Q5, block tái lập độc lập |

Chạy tuần tự, fresh process/room mỗi lượt, cùng host ARM64, OS/toolchain, CPU/power conditions, config, stdout và lifecycle. Chốt điều kiện host trước run; giữ staging, startup, bounded GameOver, shutdown như runner lịch sử, đo process bằng `/usr/bin/time -l`, CPU=user+sys (giây, cùng rounding 0,01 s), RSS=maximum resident set size (bytes). Giữ decision latency µs của trace hiện có, tách khỏi pacing. Kiểm tra process tree/PID, ports TCP/UDP và staging cleanup cuối mỗi lượt; không ảnh hưởng production. Full observer timings chỉ diagnostic.

| Metric | Giới hạn V2 đề xuất |
| --- | --- |
| CPU mỗi lượt, cả hai lane | ≤ 1,03 s |
| Peak RSS mỗi lượt, cả hai lane | ≤ 94.257.152 B (89,890625 MiB; hiển thị 89,89 MiB) |
| Nếu exact historical stratum 10/3 (toàn bộ command mix) | Áp giới hạn chặt hơn: CPU ≤ 1,00 s; RSS ≤ 92.848.128 B |
| Decision median mỗi block, mỗi lane | ≤ 1.641 µs |
| Paired median delta N−C mỗi block | CPU ≤ 0,05 s và RSS ≤ 1.048.576 B (floor allowance lịch sử, thêm tiêu chí V2; không tăng absolute caps) |

Giữ mọi frozen limit của 21 fixture. Với workload V2 có mix mới, các cap 1,03 s/94.257.152 B chỉ có hiệu lực prospective nếu protocol được thống nhất; không hồi tố vào 10/2 diagnostic. Mỗi measurement pair phải đủ điều kiện Q1–Q3 và có trace/effect đúng semantic contract. 6/6 cặp measurement phải đạt; median không che bất kỳ absolute overrun nào. Relative guard dùng median của ba paired deltas mỗi block, không dùng spread quan sát sau đo để nới cap. Báo p50/max và từng mẫu; sample nhỏ chỉ qualification bounded, không chứng minh statistical significance.

Startup lỗi, mismatch, thiếu fingerprint, invalid/worker error, cleanup fail, control overrun hay candidate overrun đều lưu nguyên attempts. Dừng block khi phát hiện lỗi gate, giữ OPEN nếu không hoàn tất, phân biệt FAIL đối với candidate eligible vượt cap với INELIGIBLE đối với thiếu equivalence/control không đạt. Ghi candidate overrun kể cả cặp ineligible. Không thay mẫu, thêm lần chạy, đổi seed/fixture/ngưỡng sau khi xem CPU; cần protocol revision có lý do và phê duyệt trước lượt mới, giữ cả evidence phiên trước. Không chuyển sang đo tài nguyên nếu Q0–Q3 chưa PASS.

## 5. Quyết định nghiệm thu

- G5 historical luôn lưu 61/63 OPEN và các overrun gốc. Historical causal attribution OPEN nếu vẫn thiếu evidence nhận diện hai SkillEffect/5 request và actual refresh delta lịch sử. Không giả định refresh examples là hai effect đó.
- G5 V2 PASS khi Q0–Q5 đạt toàn bộ, Q6 review và Q7 evidence integrity/cleanup đạt. Đây là workload qualification độc lập, với roster hợp lệ trước attach. Phân tích khác biệt coverage so với cả 10/3 và 15/3, đặc biệt extra nested effects, request/cost/refresh paths và resource exposure. Nếu workload V2 nhẹ hơn hoặc bỏ sót đường luật, ghi rõ phần rủi ro chưa được qualification. Không suy ra equivalent historical workload từ count hoặc V2 PASS.
- Chỉ khi người dùng đồng ý rõ ràng với protocol trước test và sau đó chấp thuận dùng evidence V2 thay điều kiện resource gốc (ghi scope, coverage/risk và digest quyết định), mới được review M3a.2 candidate acceptance. V2 PASS tự nó không đóng historical attribution hay cho phép promote. Không nhập kết quả V2 để biến 61/63 thành 63/63.
- Chỉ promote sau candidate acceptance, xác minh đúng tree/manifest/rollback và các gate batch đã đạt. M6 G4/G5/G7, full-match, production/device vẫn tách riêng.

## 6. Trạng thái tại lúc lập đặc tả (lịch sử)

Đã kiểm mới 11/11 file engine/rule ở hai cây khớp SHA256 audit, 3/3 historical forward-deputy log và 63/63 baseline + 63/63 candidate log khớp report, binary SHA256 đúng, 9 report digest lịch sử khớp checkpoint. Existing ownership verifier `--read-only` PASS (nested/phase, baseline 63/63, cleanup); 0 native mới. Chưa hoàn thành Q0 inventory toàn bộ, chưa triển khai QA fixture/runner/observer/verifier V2, chưa xác nhận khả thi của pre-attach legal roster hook. Chưa freeze executable plan, chưa có kết quả V2. Phương án 9 cặp, seed gốc, relative guard và decision median theo block là đề xuất cần thống nhất. Bước tiếp theo sau khi thống nhất: triển khai test-only fixture và verifier, kiểm tĩnh/identity, freeze Q0 rồi chạy Q1–Q3 theo schedule.


## 7. Quyết định A và review nghiệm thu — 07/12/2026

Quyết định A (07/12/2026), `acceptance-decision-a-20261207.json` SHA256 `fa8ed6486a3fd785d8d6f00c7d47624a303e2ea1361f5c518d502e7071962261`: M3a.2 candidate acceptance PASS theo tiêu chí resource sửa đổi, dùng V2 cho hai vị trí unresolved; historical G5 61/63 OPEN, causal attribution OPEN. Chỉ dùng exact candidate làm control nội bộ M3a.3. Promote/phát hành bị khóa đến khi M6 hoàn tất G0–G7 và các nghĩa vụ dưới đây.

Review read-only phiên này: inventory 28.752 file, 125/125 V2 artifact, 118/118 AI workspace, exact candidate/QA/release/rollback trees và native manifest PASS. Matched native 63/63, decision median 21/21, SmartAI 17/17, Prompt4 5/5, exact audit 419 requests và package verification là evidence phiên trước đã đối chiếu digest; không chạy native mới. V2 6/6 full provenance (9.428/9.428 semantic, 724/724 RNG), 12/12 resource, 18/18 lifecycle, 0 invalid/worker error. Workload 8/1 so với 15/3 thiếu 7 request/2 fallback; hai order controls test-only.

### Nghĩa vụ bắt buộc M6 từ quyết định A (07/12/2026)

- G5 tích hợp phải kiểm chứng workload lịch sử 15 request/3 fallback hoặc workload hợp lệ được chứng minh tương đương về request, fallback, nested effect và độ phức tạp xử lý AI; freeze equivalence, workload mix, sample count, seed/config và thresholds trước khi đo. Bao phủ `AskForChoices`, `AskForSkillInvoke`, `AskForUseActiveSkill`; ghi per-command và effect/cost/refresh provenance. Không ép fallback, tìm seed để lấy PASS hay nới ngưỡng.
- Đối chứng toàn bộ candidate cuối với control tương ứng về CPU, RSS, decision latency p50/p95 và max theo workload matched; giữ historical caps 1,03 s/94.257.152 B và decision 1.641 µs của stratum gốc, không áp tùy tiện sang strata khác. Giữ evidence nguyên trạng, 61/63 OPEN và cả overrun candidate 1,12 s/control 1,04 s; kết quả V2 vẫn là qualification độc lập 8/1.
- Kiểm chứng hành vi dưới nhiều thứ tự thực thi tự nhiên, bao gồm initial reply arrival và Sishiling traversal không dùng QA order controls; semantic/effect, ownership, legality, RNG và fallback được đối chiếu theo input/offer và thứ tự có ý nghĩa. Không thay verifier bằng sort toàn trace.
- Hoàn tất causal attribution hai vị trí historical unresolved, nhận diện hai SkillEffect/5 request bổ sung so với diagnostic 10/2, actual refresh/ownership delta và disposition của overrun; nếu thiếu provenance hoặc chưa giải thích được thì gate vẫn OPEN. Không suy ra nguyên nhân từ V2 hoặc trùng số lượng request.
- G0–G7 phải PASS trên đúng candidate cuối, gồm full natural GameOver, clean-pin reconstruction, reviewed ledger/provenance, isolated retarget rehearsal (phân biệt synthetic và target pin thật), packaging và rollback. Tất cả nghĩa vụ này là hard gate trước promote hoặc production; release chỉ khi có yêu cầu riêng. Acceptance M3a.2 chỉ cho phép làm control nội bộ và tiếp tục migration M3–M5.
