# Lộ trình tái cấu trúc SmartAI Quốc Chiến — Upstream-first Modular AI

Cập nhật 15/12/2026 • [Đã phát hành phạm vi tinh giản và giới hạn nghiệm thu](SMARTAI_MODULAR_M7_RELEASE.md).

## 0. Điều chỉnh được người dùng duyệt ngày 14/12/2026 (ưu tiên áp dụng)

Mục tiêu là SmartAI Quốc Chiến chơi thông minh, đúng luật, ổn định, nhanh và dễ cập nhật. Giữ M0–M7, kết quả và mã QA đã có. Không phát sinh chi phí, không thuê dịch vụ hoặc máy chủ. Các điều kiện hạ tầng P6/P7/§66, V5.2 mở rộng, BFT, chữ ký đa bên, chống rollback bằng authority độc lập và V6.0 không thiết yếu chuyển thành nghiên cứu tạm hoãn; chúng không khóa migration/tactical work. Các mục lịch sử bên dưới vẫn ghi nhận trạng thái tại thời điểm ban hành; phần này thay thế nghĩa vụ hard gate hạ tầng phát sinh từ quyết định A và các protocol sau đó. Không đổi PASS/FAIL lịch sử thành PASS mới.

- M2: chốt các owner còn thiếu, chạy regression có liên quan. M3a.3 được phép tách bốn active profile từ exact M3a.2 control ngay; giữ behavior, sau đó cải tiến chiến thuật qua batch riêng. M3–M5 ưu tiên kỹ năng tần suất cao, quyết định sát thương, cứu đồng đội, tài nguyên và lựa chọn bài; cập nhật provenance/ledger theo từng batch.
- G0–G3/G6: giữ source, registry, legality, privacy, regression và matched native thực dụng (cùng input/offer khi có thể; ghi rõ mismatch và giới hạn); kiểm AI thực qua makeReply và downstream. Không bắt buộc hoàn tất thử nghiệm thống kê equivalence quy mô lớn hoặc cơ chế chứng thực độc lập trước khi tiếp tục.
- G4/G5: ưu tiên ván tự nhiên tới GameOver, đo CPU/RAM/latency theo request, phân biệt pacing và compute; so baseline/candidate trên máy và workload tương đương, báo số mẫu, bất thường và giới hạn. Nếu có lỗi/thoái hóa có ý nghĩa chưa giải thích, sửa trước nghiệm thu. Không coi bounded lifecycle là full-match.
- G7: giữ pin sạch + ledger, reconstruction, thử retarget cô lập, packaging và rollback khả thi trên hạ tầng hiện có; không yêu cầu distributed authority. Không bỏ qua lỗi luật, privacy hoặc lỗi nạp module. Release chỉ khi người dùng yêu cầu riêng; gate PREGAME và production độc lập không bị thay đổi.
- Thứ tự tiếp theo: M2 closure/M3a.3 → M3 active/view-as/mark → M4 request/cards/equipment → M5 orchestration → M6 tích hợp/native thực tế/performance/upstream → M7 nghiệm thu. Mốc 10–17 ngày làm việc là ước lượng của đề xuất đã duyệt, không phải cam kết hoặc bằng chứng hoàn thành.

## 1. Mục tiêu và ranh giới

Tái cấu trúc từng phần SmartAI của `new_heg_mode` để mỗi kỹ năng có quyết định chuyên biệt có một nơi sở hữu rõ ràng. Giữ các thuật toán dùng chung (suy luận phe, chấm điểm lợi ích, kiểm tra tính hợp lệ, mô phỏng hiệu ứng và chi phí tài nguyên) trong các module dùng chung. Giữ đúng luật snapshot Lua/C++ đã pin, semantics handler, quyền nhìn bài/tướng, thứ tự lựa chọn và hành vi hiện có trong từng bước di chuyển. Sau khi hoàn tất một batch, phiên sau có thể sửa một kỹ năng mà chỉ cần đọc module sở hữu, API dùng chung và test liên quan.

Định hướng dài hạn đã được người dùng chấp thuận: xây dựng AI TQSVN dưới dạng module có thể tái áp dụng lên snapshot upstream sạch, hạn chế sửa trực tiếp file upstream, tiếp nhận cải tiến upstream có kiểm soát và xác minh lại module khi luật/API đổi. Mục 9–12 quy định portability, provenance, retarget và gate cụ thể; áp dụng xuyên suốt M0–M7.

Chỉ phạm vi phục vụ Quốc Chiến. Không mở rộng sang Shop, mode không dùng, UI, gateway hay nâng pin trừ khi chứng minh phụ thuộc kỹ thuật bắt buộc. Tái cấu trúc giữ hành vi và cải tiến chiến thuật là hai công việc có bằng chứng riêng. Không nhân bản luật skill, không đổi luật để làm test AI PASS. Không commit/push/deploy khi chưa được yêu cầu. Không đảo ngược thay đổi đang có của người dùng.

## 2. Baseline đã quan sát và vấn đề cần xử lý

Checkout `48ed5baa`, có thay đổi chưa commit cho Nghiêm Bạch Hổ (`ld__jilix`, `ld__zhidao`) trong `hegemony_trigger.lua`, `smart_ai.lua`, test, manifest và checkpoint. Khi bắt đầu triển khai phải chụp lại HEAD, working tree và digest thực tế; baseline phải bao gồm thay đổi đang hoạt động, không dùng HEAD sạch hoặc production cũ làm đối chứng mặc định.

| Module hiện tại | Dòng ngày 02/12 | Vai trò / hướng xử lý |
| --- | ---: | --- |
| `smart_ai.lua` | 2257 | Điều phối + handler + ngoại lệ chuyên biệt; tách theo request và chuyển ngoại lệ đúng chủ sở hữu |
| `hegemony_trigger.lua` | 1457 | invoke, choice, reveal, dashboard, poxi, bảng prompt và nhiều skill; ưu tiên tách |
| `logic.lua` | 1058 | Mô phỏng lợi ích và trạng thái; giữ API, chỉ tách khi có lợi ích rõ |
| `hegemony_active.lua` | 595 | profile score, lựa chọn và strategy factory; tách profile, giữ factory dùng chung |
| `hegemony_requests.lua` | 446 | arrangement, Poxi, general, utility; phân biệt handler/validator chung với chiến thuật riêng |
| `hegemony_marks.lua` | 247 | Tiêu ký; giữ quyết định mark theo cơ chế chung hoặc chủ sở hữu rõ ràng |
| `faction_inference.lua` | 245 | Quan hệ phe và cân bằng; dùng chung |
| `equipment.lua` | 236 | Giá trị và thay trang bị; dùng chung, tách ngoại lệ nếu cần |
| `general_pair.lua` | 206 | Chọn chủ/phó; dùng chung |
| `hegemony_view_as.lua` | 89 | Profile chi phí chuyển hóa; tách nếu có logic riêng, giữ công thức chung |
| `xiangle.lua` | 31 | Module riêng Hưởng Lạc, có thể làm mẫu |

Toàn thư mục AI 8584 dòng (gồm 26 file strategy). Ba file lớn nhất 4772 dòng (~55,6%). `hegemony_trigger.lua` hiện có thêm 96 dòng chưa commit cho hai kỹ năng trên. Một số skill/card trong `runtime/packages/hegemony/pkg/*/skills/` đã có `addAI` hoặc chiến lược gắn với skeleton. `SmartAI:findStrategyOfSkill()` đọc `skel.ai_strategies`, giải reuse và fallback active profile. `ltk/server/ai/init.lua` có khối legacy loader nằm trong comment; không dựa vào khối này để tự động nạp module mới. `smart-ai-prompt4-audit.ts` gọi trực tiếp ba module profile bằng `dofile`; Wasmoon test mount cây package đệ quy. Đây là các caller phải kiểm tra trước khi đổi loader hoặc đường dẫn.

Báo cáo trước trong CODEX_STATE cho Nghiêm Bạch Hổ: SmartAI 16/16, Prompt4 5/5, QA server 69/69, gameplay 17/17 và hai native bounded chủ/phó PASS. Đây là kết quả báo cáo trước, chưa chạy lại trong phiên lập kế hoạch. Các hạn chế đã ghi (view-as response, bài đỏ bất lợi không gây sát thương, native dài) vẫn mở.

## 3. Kiến trúc đích và nguyên tắc phụ thuộc

Thư mục gốc: `runtime/packages/freekill-core/ltk/server/ai/`. Namespace đích chính thức cho module riêng là `tqsvn/`; layout chi tiết và các hook phải xác nhận từ inventory M0. Giữ đường nạp và facade hiện hữu trong migration, bỏ facade cũ khi mọi caller đã chuyển và gate PASS. File thuộc upstream giữ nguyên cấu trúc/API tối đa, chỉ chứa hunk tích hợp có lý do và test.

```text
ai/
  ai.lua                    # API/lifecycle gốc + hook cần thiết
  smart_ai.lua              # dispatch gốc + hook cần thiết
  logic.lua                 # simulation gốc + hook cần thiết
  trust_ai.lua              # trust gốc + hook cần thiết
  strategies/               # strategy classes và factory upstream
  tqsvn/
    init.lua                # entry point rõ ràng, giữ scope Quốc Chiến
    registry.lua            # ownership, registration và precedence
    compat/                 # adapter nhỏ cho API drift thực sự, nếu cần
    skills/
      ld__jilix.lua
      ld__zhidao.lua
      xiangle.lua
      liuli.lua
      hs__tianxiang.lua
      ...
    shared/                 # faction, scoring, targeting, damage, survival...
    handlers/               # trigger, active, view-as, request, marks...
    cards/                  # overlay bài cơ bản, cẩm nang, trang bị nếu cần
    general/                # selection/pairing
```

Các file local-only hiện có (`hegemony_*.lua`, `faction_inference.lua`, `general_pair.lua`, `equipment.lua`, `xiangle.lua`) là nguồn migration; không đổi đường dẫn hàng loạt trước khi inventory. Skill/card đã có `addAI` trong package tiếp tục dùng registry/skeleton gốc. Không bắt buộc chuyển hết AI vào namespace nếu owner upstream/package đang phù hợp.

Hướng phụ thuộc: entry point/handler upstream → TQSVN facade/registry → module skill/card → shared helper → API engine qua adapter khi cần. Registry chỉ điều phối, không sở hữu luật hay scoring chuyên biệt. Handler giữ contract request; compat không chứa tactical policy, không tự đoán luật, không tự sửa reply sai hoặc nuốt lỗi. Adapter mới phải có caller, khác biệt API cụ thể, fixture và điều kiện loại bỏ. Giữ quyền ưu tiên thực tế của từng request, không áp một thứ tự chung cho mọi kỹ năng.

- Module chuyên biệt dùng tên canonical của engine, kể cả prefix biến thể (`ld__`, `hs__`, `ty_heg__`, `nos_heg__`). Không tự cắt prefix. Alias và prompt-only phụ phải có mapping minh bạch, chỉ dùng chung khi đối chiếu luật tương đương. Một kỹ năng có thể có nhiều callback nhưng một nơi sở hữu. Một họ kỹ năng đơn giản dùng chung policy có thể nằm trong bảng cấu hình nhỏ; không sinh hàng trăm file trống.
- Nếu `addAI` trong file skill/card upstream đã sở hữu đầy đủ hành vi, dùng cơ chế đó. Overlay riêng chỉ khi cần bổ sung hành vi Quốc Chiến hoặc phối hợp nhiều request mà cơ chế hiện có chưa đáp ứng. Không tạo hai bản logic cùng tác dụng; inventory ghi chủ sở hữu, thứ tự override và lý do overlay. Không kéo code luật upstream về core chỉ để gom AI.
- Loader explicit, deterministic, require theo đường dẫn Lua đã được runtime hỗ trợ. Dùng bảng keyed theo skill/prompt/request, phát hiện trùng registration ở test/audit. Tránh filesystem scan phụ thuộc thứ tự, side effect nạp lặp, require vòng, cache trạng thái room/player trong module global. Cache strategy hiện có phải giữ semantics per-context; room state nằm ở AI/request/engine đúng vòng đời. Module skill không require ngược `smart_ai.lua` và không sửa global registry ngoài contract đã định. Module nhận `ai` và dữ liệu request hiện hữu; shared helper không gọi lại registry/handler.
- Schema mục tiêu (minh họa, lựa chọn tên thật ở M1): module trả descriptor có canonical skill id, mapping rõ các prompt/dashboard phụ và các callback thực sự dùng (`invoke`, `choice`, `dashboard`, `mandatoryDashboard`, `poxi`, `activeProfile`, `viewAsCost`, `cardChosen`...). Chỉ cung cấp callback cần thiết. Dùng adapter có chữ ký cũ thay vì bắt tất cả callback có một chữ ký mới; giữ semantics reply `nil` = chưa xử lý, `false` = chủ động từ chối (invoke), `""`/table reply theo từng request. Không dùng `or` làm mất `false`, không coi zero score là thiếu. Không bổ sung API trừ khi có caller thực.
- Giữ API `SmartAI:makeReply`, `findStrategyOfSkill`, `setSkillAI`, `setTriggerSkillAI`, `setCardSkillAI` và các API facade/audit `hasProfile`, `hasInvokeProfile`, `getStrategy`, `cost`, `deferredCost`, `invoke`, `choice`, `dashboard`, `mandatoryDashboard`, `poxi` đang có. Trước khi chuyển một nhánh phải ghi precedence cụ thể. Hiện `handleAskForSkillInvoke` xét acceptedTriggerCost → Marks → Trigger → skeleton; `handleAskForChoice` xét Marks/Trigger → thay trang bị → skeleton/card → Active nếu chưa có strategy. Active fallback chỉ sau khi không có skeleton strategy phù hợp. Các handler khác phải inventory tương tự, giữ cả fallback reason, QA switch `tqsPrompt4Baseline`, thứ tự duyệt, tie-break và RNG call order. Không thay global precedence bằng một thứ tự giả định cho mọi request.
- Helper shared chỉ tách khi có nhiều consumer hoặc boundary có ý nghĩa (event/target context, scoring, selection hợp lệ, simulated effect, resource value). Không tạo mega helper mới. Tách các handler SmartAI theo nhóm PlayCard/active, response/use, selection, board, dialogue nếu thực sự giảm coupling. Giữ method names và caller hiện có, tránh wrapper vòng. Xác định ownership trước khi tách `logic.lua`; không chạy theo số dòng cơ học.
- Bảo mật: bot chỉ dùng bài tay của chính nó, bài đã được phép nhìn, tướng/trạng thái đã công khai, public inference và legal offers do engine cung cấp. Không đọc trực tiếp bài tay/tướng ẩn đối phương, deck tương lai, hoặc dùng private ID trong heuristic. Không thay card-wire privacy, không ghi private state, card ID, target ID, prompt thô hay credentials vào telemetry/evidence. Kiểm mô phỏng không mutate state thật, rollback projected state và secondary selection/handler state đúng đường thoát.

## 4. Các mốc triển khai theo phụ thuộc

| Mốc | Công việc / kết quả phải lưu | Điều kiện chuyển mốc |
| --- | --- | --- |
| M0 | Inventory, baseline và delta upstream tái lập được | Có ownership/provenance matrix, precedence, baseline test/artifact identity, pin/blob chính xác và số liệu portability; biết fail sẵn nếu có |
| M1 | Namespace `tqsvn/`, registry/loader tối thiểu + thí điểm `ld__jilix`, `ld__zhidao` | Contract upstream hook/compat, giữ facade, test các nhánh thật, parity, native bounded/packaging PASS |
| M2 | Tách trigger theo batch logic và skill sở hữu | Parity, trigger/reveal policy, nguồn luật và event dependencies của từng owner |
| M3 | Tách active + view-as + mark liên quan | Giữ reuse, score, cost, virtual card replay và fallback; test request/effect và API dependencies |
| M4 | Tách chuyên biệt trong request/card handlers | Giữ validate, format reply, privacy, card/equip interactions; parity và provenance từng batch |
| M5 | Thu gọn SmartAI, giảm delta trực tiếp vào file upstream, dọn compatibility dư thừa | Facade/API caller còn hoạt động; registry audit đầy đủ, hook ledger, không dead code/trùng logic |
| M6 | Gate tổng hợp, tái dựng từ pin sạch, diễn tập retarget, hướng dẫn bảo trì | G0–G7 PASS; full regression, native matched + ván tự nhiên, manifest/bundle/cold boot, portability và cleanup |
| M7 | Phát hành (chỉ khi có yêu cầu riêng) | Xác nhận artifact đầy đủ, smoke production, rollback; thiết bị thật ghi riêng |

### M0 — Chốt baseline và inventory (bước tiếp theo)

1. Đọc checkpoint hiện tại, `AGENTS.md`, package scripts, audit và native harness. Kiểm `git status --short`, `git log -1 --oneline`, diff các file AI; không đảo ngược Nghiêm Bạch Hổ hoặc thay đổi mới của người dùng. Chụp digest file source và `runtime/flist.txt`, pin, native binary/QA runner/catalog identity. Tạo bản đối chứng cô lập từ đúng working tree đang hoạt động, có thể dùng cây staging tạm; tránh copy DB/account, credential, build lớn và checkout dirty. Kiểm dung lượng trước staging; không dùng hardlink ghi trực tiếp. Lưu bằng chứng dưới `scratch/evidence/smartai-modular-*/` với chỉ metadata đã sanitize; tài liệu repo giữ summary, đường dẫn và lệnh tái lập.
2. Inventory registry `new_heg_mode` thực (pool package, skill skeleton và card, skill phụ, variant, lord, mark, request/prompt). Dùng `audit:prompt4` và audit skill hiện có; đối chiếu source callback và trace. Bảng tối thiểu mỗi dòng gồm canonical id, alias/prompt/dashboard, loại request, file + callback hiện sở hữu, strategy gắn skeleton hay overlay/shared/fallback, precedence, dependency, test/fixture, trạng thái migrated, hạn chế. Đếm distinct skills và request surfaces riêng; không đánh đồng profile tồn tại với kỹ năng biết chơi. Kiểm coverage trước/sau theo registry thực, kể cả nhánh không có prompt hoặc fake/reveal. Không tạo backlog toàn FreeKill.
3. Lập call graph nhỏ cho từng handler và kiểm `require`/`dofile`, QA overlay, audit literal paths, `runtime/flist.txt`, `deploy/freekill-native/scripts/{install-packages,verify-install,bootstrap-source}.sh`, `native-runtime-source.mjs`, `promote-card-wire-v1.mjs`, web prepare/upstream overlay, gateway bundle và bản đồ đóng gói. Xác định nơi manifest được tạo thật và filter file được phục vụ; không tự đoán rằng require thành công local = file xuất hiện trong release. Ghi tất cả caller cần sửa cùng batch.
4. Chạy suite baseline trên cây thực với Lua 5.4 và đúng pin. Lưu stdout/exit/count, lỗi có sẵn, runtime identity. Thu một tập matched decision mẫu cho pilot và những nhóm request chung. Baseline là bản chưa tách nhưng có đầy đủ chiến thuật hiện tại, không bật switch Prompt4 để giả lập baseline refactor. Nếu không thể tái lập baseline, ghi rõ blocker/giới hạn và sửa fixture trong phạm vi trước khi kết luận parity.

5. Thực hiện inventory upstream theo mục 9–10: đọc pin thật từ baseline env, đối chiếu Git blob chính xác, phân loại file/hunk local-only và upstream-owned, ghi provenance từng owner và dependency graph. Chốt chỉ số và tiêu chí G7 trước khi migration; rà scripts retarget/apply/audit/installer và xác định thay đổi công cụ cần thiết cho M6.

#### M0.4 — Đường nạp và đóng gói đã đối chiếu

| Điểm tích hợp | Đường đi hiện tại | Kiểm tra cần có trong migration |
| --- | --- | --- |
| Engine và dispatch | `ltk/server/ai/init.lua` nạp AI, TrustAI, SmartAI rồi gọi loader AI của package. SmartAI nạp logic, strategies, faction inference, general pair, equipment và năm module Hegemony. Active/ViewAs/Trigger dùng Equipment và Hegemony util khi xử lý, ViewAs còn gọi Utility. Logic dùng Events, Equipment và Xiangle. `ai.lua` gọi Marks ở đường kiểm khả thi tùy chọn trực tiếp. | Truy vết từng handler đến module mới và registry thật sau khi package nạp. Giữ thứ tự Marks/Trigger/strategy, nhánh dashboard bắt buộc và hợp đồng nil/false. Kiểm hai đường lựa chọn `AskForChoice` và `AskForChoices` riêng. |
| Web CI và audit | `prepare-upstream.mjs` chuẩn bị checkout sạch đúng pin, sparse theo đuôi source. `smart-ai-prompt4-audit.ts` có `dofile` theo đường dẫn cố định cho Active và Trigger, kèm nhánh khi file vắng mặt. | Chạy audit với candidate đã staging. Sửa đường đọc cố định nếu profile di chuyển, đối chiếu số owner thực được nạp. Kiểm bộ đo identity ở `multiplayer-e2e/identity.ts` có bao phủ module mới. |
| Native installer | `bootstrap-source.sh` dùng quy trình cài package pin. `install-packages.sh` kiểm archive public overlay bằng digest và số member, chỉ chấp nhận package cho phép, kiểm drift và public text thừa. `verify-install.sh` kiểm marker, file count và QML patch. | Dựng candidate với delta của mốc đang xét. Khi đến mốc phát hành, cập nhật archive, metadata và kiểm verify trên cây dựng lại. |
| Native staging và promote | `native-runtime-source.mjs` chứa phép sửa source có kiểm preimage. `promote-card-wire-v1.mjs` sửa có chủ đích trên release root cách ly, từ chối core/hegemony symlink và overlay QA. | Stage module mới và hook từ cùng candidate đã review. So đường dẫn và SHA-256 ở candidate và release root sau promote trước khi boot. |
| Manifest | Native Asio pin `b8a2ad48305aea7b55ccca325fcbeb100cb8a01a`, `src/core/util.cpp`, quét đệ quy package hợp lệ, ghi path/MD5 Lua, QML và JS vào `flist.txt`. Server dùng MD5 của manifest cho login. | Boot runtime cách ly, kiểm từng path và MD5 module trong manifest vừa sinh, đối chiếu digest mà client và gateway dùng. |
| ZIP gateway | `game/gateway/src/server.mjs` quét thư mục package và đóng Lua/JSON/Markdown theo đuôi, loại package QA `tqs_qa`. Gateway lấy MD5 login từ flist, còn bundleHash từ ZIP. | Giải nén ZIP của gateway trỏ vào release root cách ly, so byte từng module và hook, kiểm QA package vắng mặt và manifest API khớp native. |

Đối chiếu working tree tại `48ed5baa` gồm delta Nghiêm Bạch Hổ. Cả 42 file Lua dưới `runtime/packages/freekill-core/ltk/server/ai/` có path và MD5 đúng trong manifest checkout. SHA-256 của manifest là `de62d902755e23bb36267e755ff64aa9ac8a00b3aa723ac0c00a0d2449fd1153`. SmartAI 16/16 và gateway 9/9 PASS. Gateway test dùng fixture. Evidence còn thiếu gồm native cold boot từ candidate đúng working tree, QA overlay trace và byte parity giữa candidate, release root và ZIP phục vụ thực tế.

### M1 — Pilot và hợp đồng migration

- Khởi tạo namespace `tqsvn/` và registry theo contract tối thiểu ở mục 3; xác minh hook/require thật trong engine, ghi hunk ledger và thử nạp candidate dựng từ pin sạch với overlay pilot cùng phần legacy còn giữ. Chỉ tạo compat khi phát hiện khác biệt API cụ thể; kiểm load order, mode isolation và audit path.
- Dùng hai kỹ năng Nghiêm Bạch Hổ vì vừa sửa, có regression và native bounded chủ/phó. Tách `jilixChoice` vào chủ sở hữu `ld__jilix`; tách target scoring và xử lý obtain riêng `ld__zhidao` cùng các alias sau khi đối chiếu source. Không đổi threshold, target tie-break, cách mô phỏng, response model, hành vi fallback hay cách chọn bài úp. Đưa helper thực sự chung vào vị trí thích hợp, tránh sao chép toàn bộ bảng trigger. Facade chuyển lời gọi đến module đúng precedence.
- Bổ sung kiểm tra registry trùng ID/alias/prompt, load lặp, unknown/fallback, nil/false, mode isolation, priority giữa skeleton/overlay, state isolation giữa room/player, missing module khi staging. Test handler Lua thật, giữ tất cả regression hiện có và dùng thêm test riêng nếu cần bắt lỗi tách module. Kiểm `ld__jilix` hai lần kết toán, giáp tiêu hao, chọn bỏ đúng chủ/phó, Đào, Sát đỏ và `ld__zhidao` chọn mục tiêu/nhận bài hợp lệ, không đọc bài úp. Các nhánh chất lượng còn thiếu giữ ticket riêng, không trộn thay đổi chiến thuật trong pilot.
- Gate matched input/output và downstream effect trên cả baseline/candidate, Lua 5.4/Wasmoon, native isolated, manifest và đường nạp audit. Nếu pilot fail, quay lại sửa contract/adapter rồi chạy lại. Chỉ mở M2 khi pilot chứng minh đường nạp và parity.

### M2 — Trigger (theo nhóm ngữ nghĩa)

Mỗi batch M2–M4 phải cập nhật provenance, các dependency API/event/skill và quyết định ownership theo mục 10. M2a: chuyển damage/retaliation/retrial (`liuli`, `hs__tianxiang`, Di Kế, Tiết Mệnh, Thiên Đố, Quỷ Tài/Quỷ Đạo và biến thể đúng inventory); xử lý invoke + target + material + choice liên quan cùng chủ sở hữu. M2b: đổi pha, thêm/bớt mục tiêu, Thần Tốc, giành/cho tài nguyên, các kỹ năng chọn người/cho bài. M2c: prompt-only, skill phụ, compulsory dashboard, Poxi và fake/reveal after cost; giữ acceptedTriggerCost và ordering chung. M2d: nhóm simple gain/retaliation/enemy/friend bằng policy dùng chung nếu semantics khớp. Rà `specializedInvoke`, `contextualOffer`, `targetScores`, `targetGroups`, `Trigger.choice/dashboard/mandatoryDashboard/poxi`, `triggerOrder` và `hasProfile` sau mỗi batch. Trigger order là thuật toán phối hợp, không nhân bản vào skill. Mỗi batch chọn phạm vi nhỏ vừa đủ để một người review và chạy QA (gợi ý 3–8 skill có chung context, ít hơn nếu phức tạp), không ấn số lượng cứng.

### M3 — Active, view-as và tiêu ký

Tách `profiles`/`additionalProfiles` trong `hegemony_active.lua`, cùng choice branch thuộc cùng kỹ năng. Giữ strategy factory, scoring chung, cache và `findStrategyOfSkill` precedence. Kiểm active selection, material cost, virtual card menu, replay, secondary reply và giới hạn target/interaction. Đối với ViewAs, giữ các công thức chung và `deferredCost`; chuyển ngoại lệ riêng theo skill owner. Với tiêu ký, giữ semantics timing/cost và tương tác skill/card; chỉ chuyển mark-specific policy khi rõ owner. Kiểm active có nhiều bước, cancel hợp lệ, đối thủ chưa lộ phe, cost mất trang bị, card conversion trong PlayCard và response, cờ QA Prompt4. Kiểm đúng roster và snapshot luật, không thêm AI trùng `addAI`.

### M4 — Request, bài và trang bị

Giữ parser, validation, generic fallback và wire format tại request layer. Tách chiến thuật Quan Tinh/She Lie, Poxi đặc thù, card-chosen reason và các ngoại lệ chuyên biệt về owner nếu inventory xác nhận. Tách Hưởng Lạc (`xiangle.lua`) theo cách giữ import cũ trong migration, cập nhật mọi caller trước khi xóa đường dẫn cũ. Đối với card (Sát, Tửu, Hỏa Thiêu Liên Doanh, Vô Giải, trang bị), ưu tiên tận dụng `addAI` hiện có và helper simulation; chỉ tách overlay thực tế đang ở SmartAI. Giữ tương tác Hưởng Lạc/Không Thành, Nhân Vương Thuẫn, Đằng Giáp, Thanh Công Kiếm, giá trị thay/nhận/bỏ trang bị, phản hồi nhiều lần, lựa chọn AOE theo phe. Kiểm reply validity và hiệu ứng native sau khi engine xử lý; không chứng minh chất lượng chỉ bằng số accepted.

### M5 — Thu gọn orchestration và hoàn tất ownership

Tách các handler lớn của `smart_ai.lua` theo nhóm request theo dependency graph đã ghi; giữ API và entry point, quản lý request lifecycle ở một chỗ. Rà mỗi nhánh theo inventory; xóa branch cũ khi đã thay thế và gate PASS, không giữ hai đường quyết định chạy song song. Rà file/alias bị bỏ quên, module require vòng, duplicate owner, global mutation, shared helper quá rộng và test source-string phụ thuộc layout. Điều chỉnh audit từ kiểm hard-code vị trí sang kiểm registry behavior nếu cần, giữ nguyên tính nghiêm ngặt. Rà từng upstream-owned hunk theo mục 9, chuyển tactical branch về namespace, giữ hook tối thiểu có căn cứ và cập nhật ledger. Không sao chép file upstream cũ để nạp module. Tổng số dòng có thể tăng do loader/test; mục tiêu là giảm coupling, giảm code chuyên biệt trong orchestrator và khả năng định vị. Theo dõi số dòng, số branch theo skill, module phụ thuộc, số owner trùng, test coverage request trước/sau; không bắt ép mỗi file dưới một ngưỡng dòng.

### M6 — Gate tích hợp và M7 — Phát hành

Chạy toàn bộ gate ở mục 5 và G7 mục 12 trên đúng candidate cuối. Tái dựng từ toàn bộ package pin sạch và overlay/hook được review, đối chiếu byte/hash với candidate đã test. Diễn tập retarget cô lập theo mục 11; không thay pin chính thức chỉ để diễn tập. QA native gồm case bounded theo batch, matched replay theo nhóm, ván tự nhiên tới GameOver trên roster/seed đại diện, nhiều mức phe và trạng thái tướng ẩn, rematch/reconnect theo luồng liên quan. So sánh p50/p95 decision latency, fallback per request và memory/CPU trên cùng workload tách khỏi nhịp hiển thị bot cố ý; lưu số mẫu và cấu hình. Không tuyên bố win-rate tăng từ refactor. Chốt tài liệu ownership, hướng dẫn thêm skill, migration status và giới hạn. Nếu phát hành được yêu cầu sau đó, đối chiếu source → native runtime → manifest → public bundle và các thành phần bị ảnh hưởng; staging cold boot, smoke và rollback theo AGENTS. Kiểm phiên production/thiết bị thật khi có yêu cầu nghiệm thu; ghi riêng so với local/bounded. Không dùng gói Lua từ production cũ nếu thiếu module mới.

### Nghĩa vụ bắt buộc M6 từ quyết định A (07/12/2026)

- G5 tích hợp phải kiểm chứng workload lịch sử 15 request/3 fallback hoặc workload hợp lệ được chứng minh tương đương về request, fallback, nested effect và độ phức tạp xử lý AI; freeze equivalence, workload mix, sample count, seed/config và thresholds trước khi đo. Bao phủ `AskForChoices`, `AskForSkillInvoke`, `AskForUseActiveSkill`; ghi per-command và effect/cost/refresh provenance. Không ép fallback, tìm seed để lấy PASS hay nới ngưỡng.
- Đối chứng toàn bộ candidate cuối với control tương ứng về CPU, RSS, decision latency p50/p95 và max theo workload matched; giữ historical caps 1,03 s/94.257.152 B và decision 1.641 µs của stratum gốc, không áp tùy tiện sang strata khác. Giữ evidence nguyên trạng, 61/63 OPEN và cả overrun candidate 1,12 s/control 1,04 s; kết quả V2 vẫn là qualification độc lập 8/1.
- Kiểm chứng hành vi dưới nhiều thứ tự thực thi tự nhiên, bao gồm initial reply arrival và Sishiling traversal không dùng QA order controls; semantic/effect, ownership, legality, RNG và fallback được đối chiếu theo input/offer và thứ tự có ý nghĩa. Không thay verifier bằng sort toàn trace.
- Hoàn tất causal attribution hai vị trí historical unresolved, nhận diện hai SkillEffect/5 request bổ sung so với diagnostic 10/2, actual refresh/ownership delta và disposition của overrun; nếu thiếu provenance hoặc chưa giải thích được thì gate vẫn OPEN. Không suy ra nguyên nhân từ V2 hoặc trùng số lượng request.
- G0–G7 phải PASS trên đúng candidate cuối, gồm full natural GameOver, clean-pin reconstruction, reviewed ledger/provenance, isolated retarget rehearsal (phân biệt synthetic và target pin thật), packaging và rollback. Tất cả nghĩa vụ này là hard gate trước promote hoặc production; release chỉ khi có yêu cầu riêng. Acceptance M3a.2 chỉ cho phép làm control nội bộ và tiếp tục migration M3–M5.

## 5. Gate bắt buộc và cách đo

| Gate | Tiêu chí đạt |
| --- | --- |
| G0 — Source và registration | Mỗi owner/alias/request có mapping rõ; không duplicate/unreachable, không cycle, không mất profile cũ; unknown skill đi đúng fallback, giữ mode scope |
| G1 — Static + packaging | `luac5.4 -p` hoặc `luac` đã xác minh 5.4 trên từng Lua đổi/mới, `git diff --check`, manifest đủ file mới/xóa đúng file không còn dùng, MD5 từng entry và file list; staged native/Wasmoon/audit nạp đúng byte |
| G2 — Unit/handler | Existing suite không regression; exact reply hoặc semantic equivalent đã chứng minh theo trạng thái, fallback reason, no-decision/cancel, selection validity, score/tie-break; test nil/false, unknown, malformed, compulsory, nested, fake/reveal, role/privacy và per-room isolation phù hợp batch |
| G3 — Matched native | Cùng input semantic và legal offers, roster/seed/fixedHands, same engine/catalog/runner; gọi `player.ai:makeReply()` thật và engine feasibility; reply hợp lệ, hiệu ứng downstream tương đương, không invalid/exception mới, không fallback tăng chưa giải thích |
| G4 — Full integration | Registry audit và các suite liên quan PASS, native ván tự nhiên GameOver (ghi rõ khác bounded timeout), rematch/reconnect nếu đường liên quan; cold boot candidate, cleanup và kiểm runtime/manifest/bundle |
| G5 — Performance | Cùng binary/config/workload, tách compute khỏi bot pacing, cùng denominator theo request; không regression có ý nghĩa chưa giải thích. Chốt baseline và ngưỡng sai số ở M0 sau đo lặp, không chọn ngưỡng sau khi thấy candidate. Báo latency, memory và sample count |
| G6 — Review | Không đổi luật, ngưỡng tactical, thứ tự dispatch, hidden state hay RNG không chủ ý; migration matrix đầy đủ, owner rõ, diff review được, checkpoint cập nhật. Các bug có sẵn/tactical backlog vẫn có ticket riêng |
| G7 — Portability | Tái dựng từ pin sạch, ledger đầy đủ, audit không che upstream delta, retarget rehearsal và kiểm đóng gói theo mục 12; ghi rõ phạm vi replay và giới hạn |

Lệnh thực có sẵn trong repo, chạy từ root sau khi kiểm dependencies/pin:

```bash
npm --prefix game/web run test:smart-ai
npm --prefix game/web run test:prompt4
npm --prefix game/web run audit:prompt4
npm --prefix game/web run test:qa-server-contract
npm --prefix game/web run test:gameplay
npm --prefix game/web run test:upstream-first-source
npm --prefix game/web run typecheck:tools
npm --prefix game/web run typecheck
npm run typecheck:all
node scripts/codex-checkpoint.mjs --check
git diff --check
```

Ở batch chạm response/choice/board/reconnect, bổ sung suite tương ứng trong `game/web/package.json` (`test:choices`, `test:cards-and-choice`, `test:card-effects`, `test:recovery`, `test:lua-lifecycle`, các suite Prompt4 replay/provenance). `test:e2e:lua`, `test:bundle`, `test:release`, build đúng pin và native cold boot là gate khi thay đổi đóng gói hoặc chốt candidate cuối. Các lệnh native chính xác (runner options, scenario, isolated ports) lấy từ `docs/web-client/LIVE_TESTING.md`, `deploy/freekill-native/README.md`, catalog và runner hiện hành ở M0; không chạy mặc định vào production. QA native phải có cleanup và log đầy đủ; không ghi PASS nếu runner exit nonzero hay chưa quan sát effect. Test đã tồn tại phải giữ và cập nhật đường dẫn thật, không nới assertion để qua.

Matched replay: cùng seed chưa đủ vì draw trước shuffleTail. Dùng fixedHands/roster theo semantic `trueName+suit+color`, fingerprint request/offer sanitized và ghép trước khi so. So cả quyết định, số chọn, cancel/no decision, fallback provenance, hiệu ứng, simulated state/cleanup; trường hợp nhiều quyết định hợp lệ ngang điểm vẫn cần chứng minh equivalence và giữ ordering nếu đó là hành vi baseline. Chỉ kết luận cho các input matched. Không lưu raw private fixture output. Phân biệt no_decision hợp lệ, fallback, invalid reply, feasibility rejected, exception; ghi rate theo opportunities/request. Tái dùng hạ tầng trong `SMARTAI_PROMPT4_REPORT.md` và các script telemetry/replay; switch `tqsPrompt4Baseline` có mục tiêu khác, không dùng làm đối chứng refactor.

## 6. Quy trình batch, rủi ro và rollback

Mỗi batch: (1) chốt inventory + baseline identity (2) viết/giữ regression nhánh cần chuyển (3) di chuyển cơ học, review diff và mapping (4) chạy G0–G3 liên quan, manifest/packaging (5) ghi trạng thái, evidence, hạn chế và cập nhật checkpoint (6) chỉ sau PASS mới tiếp batch. Nếu fail, xác định regression hay failure có sẵn, sửa phần thuộc batch rồi chạy lại; không bỏ qua gate hoặc đổi pin để lấy PASS. Nếu không thể tiếp tục, ghi lệnh, exit, blocker và bước khôi phục. Khi làm song song, giao ownership độc lập; thay đổi registry/shared/manifest tuần tự hoặc phối hợp một người tích hợp; không giao cùng file cho nhiều agent. Tuân thủ quy tắc model/delegation hiện hành, không coi kế hoạch là quyền thay model.

| Rủi ro | Kiểm soát |
| --- | --- |
| Thay precedence hoặc mất `false` | Contract theo từng request, fixture conflict và fallback |
| Prefix/alias/prompt phụ mất route | Inventory canonical mapping + audit registry thực |
| Require/dofile lệch cwd, load lặp, cache room | Explicit imports, test fresh worker + Wasmoon, dependency direction |
| Strategy score/RNG/tie-break thay đổi | Matched input, giữ iteration order, exact reply/semantic proof |
| Lộ bài/tướng hoặc mutate simulation | Test hidden-state perturbation với cùng public view, legal offers, projected-state cleanup |
| Lua mới không vào release, manifest cũ | Kiểm path/byte/hash trên candidate và promoted runtime, cold boot, bundle |
| Baseline đã dirty hoặc QA state khác | Snapshot đúng working tree, fixedHands/roster, isolation và digest |
| Regression khó rollback | Batch nhỏ có delta rõ và baseline có thể dựng; hoàn nguyên riêng diff do batch tạo, không reset/clean checkout người dùng |
| Tách quá nhiều file hoặc mega helper mới | Owner theo skill có logic thật, dùng policy chung với skill đơn giản, review dependency |
| Tăng latency hoặc nhiễu bot pacing | Đo matched compute riêng, p50/p95 + số mẫu; không đổi delay để che regression |

Rollback trước release: dùng bản staging baseline và reverse riêng thay đổi batch do mình tạo, giữ worktree người dùng; tái kiểm manifest và test. Rollback sau release chỉ theo quy trình phát hành đã được yêu cầu và artifact rollback đã xác minh. Không tự triển khai để thử refactor.

## 7. Quy tắc duy trì lâu dài

Khi thêm/sửa AI kỹ năng, xác định tên canonical và owner trước; đọc luật snapshot và tất cả prompt/request của kỹ năng; ưu tiên strategy upstream đã đăng ký hoặc module skill hiện có; nếu tạo module mới, đăng ký rõ ràng và đảm bảo đóng gói. Thêm helper dùng chung khi có consumer thật. Chạy handler regression và native case nếu thay semantics; ghi độ phủ đã quan sát. Mọi owner có provenance và API/event dependencies; khi upstream đổi luật/API hoặc bổ sung AI, thực hiện retarget và quyết định KEEP/PORT/ABSORB/DROP ở mục 11. Cập nhật ownership matrix, test/evidence và checkpoint. Không thêm nhánh skill-specific vào SmartAI/facade mới nếu có thể giải qua owner; nếu có ngoại lệ engine-level, ghi lý do và test. Tái cấu trúc không tự động nâng chất lượng chiến thuật; theo dõi bug riêng. Không bắt buộc module riêng cho skill chỉ dùng policy mặc định.

Mẫu ghi một batch trong CODEX_STATE: mã Mx/batch, scope canonical IDs, baseline SHA/digest và dirty delta, owner cũ/mới, đường dẫn, invariants, lệnh + exit/count, native identity và matched/actual effect, manifest hashes, limits/blocker, cleanup, next step. CODEX_PLAN đánh dấu đúng mốc đã thực hiện. Sau mốc đáng kể chạy `npm run codex:checkpoint`; không sửa marker sinh tự động. Kế hoạch này là tài liệu định hướng bền vững, lịch sử thực thi nằm ở checkpoint. Khi tiếp tục công việc khác, giữ hướng module hóa cho mọi AI mới, tránh bổ sung thêm vào monolith rồi quên migration.

## 8. Trạng thái ngày 02/12/2026

- [x] Khảo sát file, cấu trúc hiện tại và đường nạp/caller chính; lập roadmap và gate.
- [x] Người dùng duyệt Upstream-first Modular AI; tích hợp namespace, provenance, quy trình upstream và G7 vào kế hoạch/AGENTS/checkpoint.
- [x] M0 — Inventory và baseline kiểm thử thực tế. [Review 58 implicit owner](SMARTAI_MODULAR_M0_IMPLICIT_REVIEW.csv) ghi provenance, dispatch và giới hạn bằng chứng.
- [x] M1 — Registry và pilot Nghiêm Bạch Hổ; G7a pilot, matched native, G5 screening và packaging PASS.
- [x] M2 — Trigger theo batch.
- [x] M3 — Active/view-as/marks.
- [x] M4 — Request/card/equipment.
- [x] M5 — SmartAI orchestration và cleanup.
- [x] M6 — Tích hợp theo tiêu chí logic, tái dựng ZIP với overlay p17, thử retarget Lua và kiểm tra phục hồi. Các gate thực nghiệm đầy đủ chưa được chứng nhận.
- [x] M7 — Phát hành khi có yêu cầu riêng.

Xem [bàn giao production](SMARTAI_MODULAR_M7_RELEASE.md) để kiểm tra lại bundle và rollback.

## 9. Baseline upstream và chỉ số tái sử dụng

### 9.1. Kết quả đánh giá ngày 02/12/2026

Đối chiếu ở phiên đánh giá trước dùng exact Git blob tại pin trong `deploy/freekill-native/upstream-baseline.env`, không dùng HEAD của scratch checkout. Pin FreeKill Core `3c40e0f8dc54608a3b862c0cfcad80e5e61f5e02`; Hegemony `e8d93acd34a357f96b0105aef7d661708c211626`. Scratch checkout từng ở commit cũ `ade837d74c616dbd2d169934b0bec4a5a5dc0a85` và `d616978ad2a53055f5815f3ae19f2d2b239862e0`. Các số dưới đây là kết quả khảo sát trước, M0 phải đo lại trên working tree thực và các pin hiện hành.

| File AI upstream-owned | Dòng pin | Dòng TQSVN | Dòng thêm / xóa (so khớp chuỗi dòng ở khảo sát trước) |
| --- | ---: | ---: | ---: |
| smart_ai.lua | 685 | 2257 | +1643 / -71 |
| ai.lua | 221 | 342 | +134 / -13 |
| logic.lua | 865 | 1058 | +236 / -43 |
| trust_ai.lua | 56 | 87 | +36 / -5 |
| strategies/active.lua | 177 | 177 | +4 / -4 |
| strategies/card_skill.lua | 122 | 119 | +20 / -23 |

Các file local-only đã nhận diện: equipment, faction_inference, general_pair, hegemony_active, hegemony_marks, hegemony_requests, hegemony_trigger, hegemony_view_as, xiangle. Local-only giảm xung đột text nhưng vẫn phụ thuộc luật/API. Đánh giá định tính trước khi triển khai: hiện tại 5,6/10, modular 8,3/10, upstream-first modular 9,2/10. Đây là nhận định kiến trúc, chưa có benchmark retarget thực tế và không được dùng làm gate PASS hoặc tỷ lệ tái sử dụng cam kết.

### 9.2. Đo lường M0, M5 và M6

| Chỉ số | Cách ghi và mục tiêu |
| --- | --- |
| Upstream footprint | Số file upstream-owned bị đổi, số hunk và dòng +/- theo cùng phương pháp diff, phân biệt integration/bugfix/tactical. M5 giảm tactical delta trực tiếp; mọi hunk còn lại có lý do/test. |
| Module portability | Tổng owner có logic riêng và số owner mang nguyên byte sang candidate, cần port, hấp thụ hoặc bỏ. Báo mẫu số, phân loại và phạm vi; không suy từ số file sang behavior. |
| Provenance completeness | Số owner/registration có luật, pin, API/event, precedence, test, ledger đầy đủ trên tổng inventory. M6 đạt đủ 100% inventory trong scope. |
| Upstream preservation | File/hunk target thay đổi được giữ đúng theo quyết định review; kiểm hash/hunk và các canary regression. Không có delta target bị che bởi full-tree overlay ngoài quyết định review. |
| Retarget effort | Đếm file/hunk conflict, owner cần xem lại, fixture chạy lại, thời gian thực nếu đo được. So cùng phạm vi; không đặt tỷ lệ giảm tùy ý. |
| Behavior/performance | G0–G6, parity tại cùng pin, đánh giá luật mới theo target; phân biệt no-decision, fallback, invalid, latency và sample count. |

Chốt phương pháp đo, scope và ngưỡng performance ở M0, lưu số liệu thực M5/M6. Không chạy theo số dòng tuyệt đối hay tỷ lệ tái sử dụng ước đoán; hunk sửa bug nền tảng có thể cần giữ nguyên nếu có bằng chứng. Không đánh đổi legality, privacy hay khả năng vận hành Quốc Chiến để đạt chỉ số.

## 10. Inventory có provenance và quản lý overlay

### 10.1. Hồ sơ canonical owner

M0 lập inventory có cấu trúc, dễ đọc bằng máy và review trong repo; chốt định dạng CSV/JSON phù hợp tooling hiện hữu. Không tạo inventory giả từ tên skill. Một owner có thể nhiều registration; biểu diễn mỗi surface rõ ràng (canonical ID + request/prompt/callback), liên kết về một owner; phân biệt skill, card, mark, generic policy và engine hook. Mỗi bản ghi tối thiểu gồm:

| Nhóm | Trường bắt buộc |
| --- | --- |
| Identity | canonical ID đầy đủ, loại, alias/variant, mode scope, owner module và callback, strategy owner (skeleton/addAI/overlay/shared/fallback) |
| Rule provenance | package thực sự sở hữu, relative rule path, full pinned SHA, blob hash, callback/event luật liên quan; nếu nhiều package thì ghi từng dependency |
| Dispatch | request/prompt/dashboard/Poxi surface, registration path, precedence theo handler, reply shape, nil/false/fallback, caller và lifecycle |
| Dependencies | API/event/skeleton/mark/card dependencies, shared modules, assumptions về dữ liệu công khai, timing, RNG/tie-break, cost và legality |
| Verification | test path/case, fixture ID, observed surface, native effect, baseline/candidate identity, evidence path và trạng thái/giới hạn |
| Migration | owner cũ/mới, batch, migration state, compatibility status, target pin khi retarget, KEEP/PORT/ABSORB/DROP và lý do |

Ví dụ inventory pilot cần map cả hai skill `ld__jilix` và `ld__zhidao`, invoke/choice/target/obtain surface thật; source luật, alias và event lấy từ registry/pin, không điền dựa trên phỏng đoán. Các hồ sơ phụ thuộc tạo chỉ mục ngược từ package/path/API/event đến owner và test, dùng để xác định impact closure khi luật/shared dependency đổi. Đường dẫn đổi hoặc rename phải cập nhật provenance thay vì tạo owner thứ hai. Khi thiếu bằng chứng để xác định owner/dependency, ghi UNKNOWN, mở ticket và chặn migration/retarget phần ảnh hưởng cho tới khi xác minh.

### 10.2. Patch ledger và nguồn tái dựng

Tái sử dụng [Upstream-first master plan](UPSTREAM_FIRST_MASTER_PLAN_2026-10-28.md) và [patch ledger](UPSTREAM_FIRST_PATCH_LEDGER_2026-10-28.csv). Giữ lịch sử ledger; mỗi lần retarget ghi bản ghi/evidence theo cặp pin đầy đủ, không ghi đè kết quả cũ. Inventory skill giải thích semantic ownership; ledger giải thích thay đổi vật lý trên source target. Liên kết hai loại record bằng package/path/owner/hunk ID ổn định.

Phân loại source: (a) upstream nguyên byte, (b) local-only module, (c) upstream-owned có hunk tích hợp/bugfix cần giữ, (d) upstream-owned có tactical hunk chờ chuyển hoặc quyết định hấp thụ. Mỗi hunk loại c/d có package, old/target SHA/blob, reason, owner, dependency, reviewed diff, resolution và test. Ghi cả thêm/xóa/rename, manifest/path mapping và source patch digest. M0 xác định canonical overlay input và cơ chế đóng gói hiện hành trước khi chọn format lưu hunk; M5/M6 xác minh có thể dựng runtime từ pin sạch, local-only module và tập delta được review (bao gồm overlay ngoài AI cần cho Quốc Chiến). Không tạo thêm bản sao nguyên file upstream như nguồn sự thật song song. Nếu hạ tầng yêu cầu source snapshot đầy đủ, kiểm snapshot được sinh từ inputs đã quản lý và hash tương ứng.

Compatibility layer chỉ là cầu nối API thực sự đổi, ví dụ chữ ký/cấu trúc offer hoặc cách đăng ký strategy. Ưu tiên API được hỗ trợ ở pin mới; không thiết kế giả cho nhiều phiên bản khi chưa có nhu cầu. Ghi API cũ/mới, version hoặc capability check xác định, mapping lossless, unit/native effect test, đường bỏ adapter. Trường hợp semantic luật thay đổi phải cập nhật strategy theo luật, không dùng adapter để phục hồi luật cũ. Không đổi wire format, privacy boundary hay engine feasibility để giữ một chiến thuật cũ.

## 11. Runbook cập nhật upstream trong tương lai

Áp dụng khi có mục tiêu cập nhật liên quan Quốc Chiến đã được xác định. Pin hiện tại tiếp tục là baseline chính thức cho đến khi target đã qua review/gate và việc đổi pin thuộc phạm vi được yêu cầu. Không tự động nâng tất cả package, lấy HEAD mặc định, đẩy bản phát hành hoặc ghi đè checkout upstream dirty.

### 11.1. Chuẩn bị và phân tích ba chiều

1. Chốt mục tiêu cập nhật (sửa luật, lỗi API, hỗ trợ kỹ năng, cải tiến AI), phạm vi package/native dependency và acceptance criteria. Đọc `deploy/freekill-native/upstream-baseline.env`, danh sách package thực, lock/manifest và active dirty delta; ghi old pin, target SHA, target provenance, source hash, binary/runner identity. Nếu target chưa có trong local clone, fetch/archive theo workflow hiện hành trong checkout cô lập; không reset checkout người dùng.
2. Chuẩn bị ba cây riêng: B = upstream exact old pin; R = runtime TQSVN đã đối chiếu baseline đang dùng; T = upstream exact candidate pin. Kiểm Git object/full SHA và byte, kiểm dependency closure của package bị ảnh hưởng; giữ cây R/rollback độc lập, không ghi DB/secrets, kiểm disk và inode. Dùng `git show <pin>:<path>` hoặc clean staging checkout tại SHA cụ thể, không lấy scratch HEAD làm B.
3. Phân loại file/hunk B/R/T bằng công cụ retarget; rà thêm rename/xóa, đường nạp, public metadata và dependency transitively impacted. Các nhãn hiện có gồm `unchanged`, `runtime_missing`, `carry_overlay`, `target_only`, `absorbed_or_already_target`, `overlay_conflict`. Nhãn text/hash chỉ là phân loại đầu vào; không coi byte trùng hoặc không conflict là semantic PASS.
4. Từ diff luật, registration, API/event, request, card và shared helper, tra inventory ngược tới owner/test. Nếu thay đổi engine-wide hoặc dependency chưa rõ, mở rộng impact closure trong Quốc Chiến. So sánh upstream strategy mới với strategy TQSVN ở từng surface, xác minh precedence và legal offers. Ghi các quyết định bên dưới trước khi tạo candidate.

| Quyết định | Khi dùng | Bằng chứng/điều kiện |
| --- | --- | --- |
| KEEP | Module/hunk TQSVN vẫn cần và tương thích | Luật/API/registration không đổi có ảnh hưởng, hoặc đã xác minh tương thích; giữ byte khi có thể, chạy regression |
| PORT | API, luật, event hoặc hook đổi | Review từng hunk/owner, sửa tối thiểu, test theo luật target, lưu lý do behavior đổi |
| ABSORB | Upstream có AI/fix đáp ứng một phần hoặc toàn bộ nhu cầu | So behavior, giữ cải tiến local còn thiếu tại đúng owner; tránh duplicate registration, test cả đường upstream |
| DROP | Overlay đã dư thừa hoặc không còn scope | Chứng minh coverage/behavior hoặc thay đổi luật hợp lệ; bỏ caller/manifest cũ, test fallback và không mất chức năng |

Không tự động ưu tiên AI local hay upstream. Nếu khác biệt chiến thuật không xuất phát từ luật/API, ghi riêng và review mục tiêu chất lượng. Quyết định ở cấp surface/owner; một file có thể chứa nhiều quyết định, công cụ classify ở cấp file không thay thế review.

### 11.2. Tạo và xác minh candidate

5. Dựng candidate cô lập từ T, mang local-only modules theo ledger và port đúng hunk đã duyệt; giữ toàn bộ sửa đổi target cần thiết. Không chép đè cả file core cũ lên T, kể cả khi audit cũ vẫn PASS. Xác minh registry/skeleton/addAI, compatibility contract, owner/alias/precedence và file xóa/rename. Mỗi hunk unresolved ghi blocker, không đóng gate.
6. Tạo manifest/source patch digest/served file list bằng pipeline thật, kiểm Lua 5.4, native package allowlist và byte, nạp fresh worker/Wasmoon, audit đúng candidate và bundle. Kiểm file mới/xóa trong runtime source, staged/promoted runtime và public bundle; candidate/release hash phải liên kết với evidence. Không dùng artifact production cũ khi source thay đổi.
7. Chạy G0–G6 và G7, suite có impact closure; với luật thay đổi, oracle là source target, liệt kê intentional differences và test effect; các request không bị ảnh hưởng giữ parity. So baseline R và candidate tại input semantic tương đương; nếu luật mới làm offer khác thì ghi unmatched và test contract luật mới thay cho kết luận parity. Chạy native matched bounded và ván tự nhiên, rematch/reconnect theo scope, audit hidden state, latency và cleanup. Không coi same seed/accepted count hoặc static PASS là proof luật.
8. Review kết quả, ledger và rollback. Chốt candidate đủ điều kiện rồi mới cập nhật pin/manifest/docs nếu scope cho phép; kiểm lại source identity sau thay pin. Nếu fail, giữ pin cũ, sửa riêng candidate hoặc hoãn target có lý do; không tự động drop AI để lấy PASS. Release là M7 và cần yêu cầu riêng; rollback dùng pin/module/hunk/artifact đã xác minh, bảo toàn dirty worktree.

### 11.3. Công cụ hiện có và việc cần hoàn thiện

| Công cụ | Tái sử dụng và việc cần xác minh/hoàn thiện |
| --- | --- |
| `game/web/scripts/upstream-packages.ts`, `prepare-upstream.mjs`, `check-upstream-baseline.mjs` | Đọc pin chính xác, kiểm checkout sạch/đúng SHA, không thay scratch dirty; dùng inventory package hiện hành, không hard-code số package cho tương lai |
| `scripts/upstream-first-retarget.mjs` | Phân tích 3 cây và sanitized metadata; kiểm hỗ trợ file/rename/hunk scope hiện tại, bổ sung phần thiếu khi cần |
| `scripts/upstream-first-apply-target.mjs` | Công cụ lịch sử có hard-code cặp SHA Core/Hegemony và 5 conflict paths của lần trước; M0 inventory, M5/M6 review/tổng quát hóa theo pin và ledger hiện hành trước khi tái dùng; fail closed với conflict, chỉ ghi vào staging |
| `game/web/scripts/smart-ai-prompt4-audit.ts` | `candidateFiles()` hiện dựng pin rồi overlay cả cây core local và một số package, có 3 `dofile` profile hard-code. Chuyển audit retarget sang candidate identity rõ ràng, overlay đã review theo file/hunk; test canary target delta và registry loader mới. Giữ coverage hiện có |
| `deploy/freekill-native/scripts/install-packages.sh` và promotion/runtime scripts | Giữ kiểm pinned archive, patch SHA/file counts, regular path/allowlist và drift; xác minh namespace mới cùng manifest/bundle; không bỏ guard |
| Native/Wasmoon regression, Prompt4 replay, source audit | Tái sử dụng fixture hợp lệ và registry/handler/effect oracle; bổ sung regression cụ thể cho drift, duplicate strategy, stale source và missing modules |

Lệnh retarget hiện hữu (chỉ dùng sau khi dựng đủ ba cây đúng contract, đường dẫn minh họa):

```bash
node scripts/upstream-first-retarget.mjs --base=/path/to/base --candidate=/path/to/target --runtime=/path/to/preserved-runtime --out=/path/to/evidence
npm --prefix game/web run test:upstream-preparation
npm --prefix game/web run check:upstream-baseline
npm --prefix game/web run test:upstream-first-source
```

Không chạy script apply lịch sử với target mới khi chưa kiểm hard-code và resolution; không tự đặt flag chưa được hỗ trợ. M0 ghi chính xác lệnh build/staging/audit từ repo tại thời điểm thực hiện. Công cụ sửa đổi là deliverable của mốc phù hợp nếu có blocker đã xác minh, tránh refactor tooling ngoài scope.

## 12. G7 — Nghiệm thu khả năng tái sử dụng và tiếp nối lâu dài

G7 gồm hai bài thực nghiệm và hai kiểm tra hồ sơ/khôi phục, bổ sung cho G0–G6. M1 thử dựng sạch ở phạm vi pilot; M6 chạy toàn bộ phạm vi Quốc Chiến.

| Gate | Điều kiện và evidence |
| --- | --- |
| G7a — Clean pin reconstruction | Dựng ít nhất một candidate từ exact pinned package sạch + local-only module + ledger delta, bao gồm các overlay cần thiết ngoài AI. Chạy lại hoặc dựng lần hai với cùng input để xác minh reproducibility của source tree/manifest/hash (tách metadata không deterministic có lý do). So runtime candidate đã test theo path/byte/hash, không có stale/unreviewed overlay; fresh native worker, Wasmoon, audit và packaging PASS. |
| G7b — Retarget rehearsal | Diễn tập trên target commit thật đã chọn và cô lập nếu có target phù hợp sẵn; không đổi pin chính thức. Kiểm B/R/T, KEEP/PORT/ABSORB/DROP, impact closure, target canary, conflict/rename/missing handling, registry, legality, privacy và regression. Nếu chưa có target phù hợp hoặc chưa được phép lấy target mới, dùng fixture tổng hợp có diff API/luật/strategy/rename/conflict để kiểm quy trình và ghi rõ synthetic rehearsal; khả năng port sang revision thật vẫn là open follow-up, không tuyên bố đã nâng upstream thành công. |
| G7c — Ledger & provenance | Tất cả owner và upstream-owned hunk trong scope có mapping, reason, pin/blob, dependency, resolution, test/evidence; không unresolved conflict, duplicate registration, đường nạp cũ bị bỏ quên hoặc target delta bị che. |
| G7d — Rollback & resume | Tái dựng hoặc xác minh artifact rollback từ pin/overlay trước, lưu lệnh và digest; kiểm candidate isolation/cleanup; cập nhật CODEX_STATE, CODEX_PLAN và AGENTS nếu contract thay đổi. |

Báo riêng kết quả reconstruction, synthetic rehearsal, real-retarget và native QA; G7 chỉ hoàn thành khi các mục đã chốt tại M0 có bằng chứng. Nếu chưa diễn tập target thật, đánh dấu real-retarget chưa xác minh trong checkpoint dù các gate quy trình PASS. M7 không suy ra từ G7. Các kết quả portability dựa trên kiểm thử thực tế, không dựa điểm đánh giá định tính ở mục 9.

Checkpoint mỗi batch ghi thêm old/target pin (nếu có), module/hunk digest, provenance/ledger diff, owner impact, KEEP/PORT/ABSORB/DROP, target canary, exact staging/build commands, G7 scope/status, rollback identity, hạn chế và bước tiếp theo. Khi tiếp tục phiên mới, đọc AGENTS + CODEX_STATE + CODEX_PLAN, đối chiếu source/pin và mở đúng mục kế hoạch; không dùng scratch HEAD, báo cáo cũ hoặc module cache để thay bằng chứng mới. Khi cập nhật upstream, liên kết checkpoint với master plan/ledger tương ứng. Định hướng này là quy tắc duy trì lâu dài của SmartAI TQSVN kể cả sau khi M0–M7 đã đóng.
