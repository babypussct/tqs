# Hướng dẫn phiên Codex trong repository TQS

## Mục tiêu chính TQSVN — chốt với người dùng 19/10/2026

- Mục tiêu bắt buộc duy nhất của **TQSVN/game** là Quốc Chiến từ `https://gitee.com/qsgs-fans/hegemony`, mode `new_heg_mode`, vận hành được từ đăng nhập/tạo-vào phòng/chọn chủ-phó đến đánh bài, dùng kỹ năng, GameOver và khôi phục kết nối trên web/điện thoại. Luật C++/Lua của snapshot đã chọn là nguồn sự thật; giữ đúng luật và bí mật bài/tướng.
- Chỉ làm core, utility, package phụ, auth/gateway, asset, hạ tầng và kiểm thử khi phục vụ trực tiếp hoặc gián tiếp cho Quốc Chiến vận hành. Giữ pin dependency đang tương thích; chỉ nâng khi có lý do liên quan Quốc Chiến đã được chứng minh. Không mặc định theo HEAD của mọi repo hoặc chứng nhận toàn bộ FreeKill.
- Mode khác, tướng/skill không dùng trong Quốc Chiến, tính năng nền tảng/QML, chat/replay/VFX nâng cao và cập nhật hệ sinh thái không phải mục tiêu hay điều kiện nghiệm thu bắt buộc của TQSVN. Audit ngoài scope chỉ là tham khảo trừ khi phát hiện lỗi nạp registry hoặc tác động chung làm Quốc Chiến hỏng.
- Các backlog ngoài mục tiêu này trong tài liệu cũ là tham khảo/lịch sử và không chặn nghiệm thu Quốc Chiến. TQSShop là ứng dụng riêng trong cùng repo; không mở việc Shop, xóa code/gói đang dùng, hoặc thay production chỉ vì điều chỉnh định hướng TQSVN.

## Tiếp tục công việc sau khi hết context

1. Xác nhận thư mục Git đang làm việc; chạy `git status --short` và `git log -1 --oneline`.
2. Đọc `docs/CODEX_STATE.md` (bàn giao gần nhất), `docs/CODEX_PLAN.md` (việc và điều kiện nghiệm thu). Có thể chạy `npm run codex:resume` để xem cả hai kèm trạng thái Git mới nhất.
3. Đối chiếu tài liệu với source và các test liên quan trước khi tiếp tục. Mục "Ảnh chụp Git" được sinh tại thời điểm checkpoint, có thể cũ; trạng thái checkout hiện tại và kết quả test mới nhất có ưu tiên cao hơn.
4. Tiếp tục **bước kế tiếp chưa hoàn thành** ở `CODEX_STATE.md`; chỉ đọc phần liên quan của `docs/web-client/MOBILE_PLAYABLE_MASTER_PLAN.md` khi cần. Không tải/đọc lại toàn bộ dự án chỉ để khởi động phiên.

## Lưu checkpoint khi thực hiện nhiệm vụ

- Sau mỗi mốc triển khai đáng kể, trước khi chuyển phiên hoặc khi ngữ cảnh sắp đầy: cập nhật thủ công phần bàn giao trong `docs/CODEX_STATE.md` và trạng thái ticket ở `docs/CODEX_PLAN.md`, sau đó chạy `npm run codex:checkpoint`.
- Ghi mục tiêu, những gì **đã làm**, đường dẫn file quan trọng, bằng chứng kiểm thử thật (lệnh, PASS/FAIL và giới hạn), blocker và **bước tiếp theo có thể chạy ngay**. Chỉ ghi "đã xác minh" nếu phiên đã quan sát kết quả; thông tin từ báo cáo cũ phải có nhãn "báo cáo trước".
- Công cụ checkpoint chỉ tự chụp tên file thay đổi, nhánh, commit và thời điểm; nó không tự biết mã chạy đúng hay ticket đã xong. Đừng sửa phần nằm giữa marker sinh tự động.
- Bảo toàn toàn bộ thay đổi chưa commit do người dùng hay phiên trước tạo; tuyệt đối không tự ý `reset`, `clean`, `checkout` ghi đè hoặc commit các file đó. Không ghi token, mật khẩu, nội dung `.env`, hoặc dữ liệu nhạy cảm vào tài liệu.
- TQSShop (`src/`, `api/`) và FreeKill web game (`game/`) là hai phạm vi riêng; không đụng tới production/deploy khi nhiệm vụ chỉ liên quan client hoặc checkpoint.

## Kiến trúc SmartAI Quốc Chiến — quy tắc duy trì từ 02/12/2026

- **Điều chỉnh 14/12/2026 (người dùng duyệt):** áp dụng mục 0 của [SMARTAI-MODULAR](docs/web-client/SMARTAI_MODULAR_REFACTOR_PLAN.md). Ưu tiên chiến thuật, luật, privacy, regression, native thực tế, CPU/RAM/latency, portability và rollback; tạm hoãn P6/P7/§66 mở rộng, V5.2/BFT/authority độc lập và V6.0 không thiết yếu. Không để các gate hạ tầng lịch sử khóa migration/tactical work, không nâng pin hay thuê dịch vụ, giữ mã và evidence cũ. G0–G7 thực dụng vẫn áp dụng; không thay đổi gate PREGAME/production riêng.

- Khi thêm hoặc sửa AI Quốc Chiến, xác định canonical skill id, prompt/request và module sở hữu theo [kế hoạch SMARTAI-MODULAR](docs/web-client/SMARTAI_MODULAR_REFACTOR_PLAN.md). Ưu tiên chiến lược `addAI` sẵn có, hoặc module riêng cho logic chuyên biệt mới; dùng policy chung cho kỹ năng đơn giản. Không tiếp tục nhồi nhánh đặc thù vào `smart_ai.lua`/facade nếu có thể chuyển đúng owner. Ngoại lệ engine-level cần lý do và regression cụ thể.
- Giữ thuật toán mô phỏng, đánh giá tài nguyên, quan hệ phe, validation và điều phối chung. Registry/loader có mapping canonical/alias/prompt rõ, thứ tự xác định, giữ fallback và precedence của từng handler; phân biệt `nil` và `false`, không tạo duplicate owner hay đọc bài/tướng ẩn. Không sao chép luật upstream hoặc đổi pin/luật để refactor.
- Thực hiện migration nhỏ theo roadmap M0–M6; đối chứng đúng working tree (bao gồm delta đang hoạt động), giữ behavior/tie-break/RNG, test handler và matched native khi phù hợp; xác minh file mới trong manifest, candidate/promoted runtime và bundle. Tách thay đổi chiến thuật thành ticket riêng. Mỗi batch cập nhật ownership, evidence, CODEX_STATE, CODEX_PLAN và `npm run codex:checkpoint`. Không suy ra quyền commit/push/deploy từ việc lập kế hoạch hoặc tái cấu trúc.

- Kiến trúc dài hạn đã chốt với người dùng 02/12/2026 là **Upstream-first Modular AI**. Module riêng ưu tiên namespace `ltk/server/ai/tqsvn/`; file upstream giữ API và hook tích hợp tối thiểu, tiếp tục dùng skeleton/`addAI` đúng owner. Không tạo compatibility layer giả định; adapter chỉ cho API drift thực tế, có test và điều kiện loại bỏ.
- Mỗi owner/registration có provenance package, rule path, exact pin/blob, API/event/request dependencies, precedence và test/evidence. Mỗi hunk trực tiếp trên file upstream có ledger và lý do. Khi retarget, so ba cây exact old pin / runtime TQSVN / exact target pin, quyết định KEEP/PORT/ABSORB/DROP theo từng surface và luật target; không mặc định dùng scratch HEAD hay ghi đè file upstream mới bằng file local cũ. Kiểm audit và packaging thực sự dùng candidate đã review.
- M6 phải có G7 theo mục 12 của kế hoạch SMARTAI-MODULAR: tái dựng từ pin sạch + module/delta có ledger, diễn tập retarget cô lập, kiểm provenance và rollback, cùng G0–G6. Ghi riêng synthetic rehearsal và revision upstream thật, không suy ra khả năng tương thích từ byte trùng hay điểm đánh giá. Mỗi checkpoint ghi pin, owner impact, ledger, digest, test và bước tiếp theo. Đổi pin/release chỉ trong scope được yêu cầu.

## Chrome QA TQS/TQSVN — chốt ngày 26/11/2026

- Khi kiểm tra OAuth trực tiếp, ưu tiên tab TQSVN đang mở trong Chrome của người dùng với tài khoản QA đã đăng nhập. Nếu tab game đã đóng, chỉ mở tab game trong cùng cửa sổ và hồ sơ Chrome đang dùng. Không tạo hồ sơ mới, mở Chrome riêng hoặc chạy enrollment chỉ để kiểm tra phiên đang có.
- Dùng CLI khi cần bằng chứng riêng cho gate tự động và theo phạm vi người dùng yêu cầu. Nếu CLI cần trình duyệt riêng và không thể dùng phiên Chrome hiện tại, ghi rõ giới hạn đó. Kết quả kiểm tra bằng tab Chrome được ghi riêng và không đóng gate CLI.
- Chỉ yêu cầu thao tác của người dùng khi giao diện Google thực sự yêu cầu mật khẩu, xác minh hai bước hoặc xác nhận bảo mật.

## Lệnh nhanh

```bash
npm run codex:resume       # Đọc bàn giao + kế hoạch + trạng thái Git trực tiếp
npm run codex:checkpoint   # Cập nhật ảnh chụp Git trong CODEX_STATE.md
```

## Cách ly build và gate phát hành

- Khi người dùng yêu cầu “commit push deploy” hoặc “triển khai production” cho TQS, đưa **toàn bộ thay đổi của dự án đang chờ phát hành** lên production, gồm cả thay đổi đã push từ trước nhưng chưa có trong gói đang chạy. Coi đây là yêu cầu phát hành đầy đủ, trừ khi người dùng chỉ định phạm vi hẹp hơn trong yêu cầu hiện tại. Đối chiếu cả TQSVN và TQSShop để phát hành đủ ứng dụng bị ảnh hưởng.
- So sánh phiên bản đang chạy của từng thành phần với source cần phát hành. Build và đóng gói mọi thành phần bị ảnh hưởng, gồm web, gateway, native và Lua/runtime nếu có thay đổi tương ứng. Chỉ tái sử dụng artifact hoặc gói từ production cũ sau khi xác minh nó khớp với source phát hành. Sau deploy, đối chiếu manifest/hash của từng thành phần đang phục vụ và chạy smoke phù hợp. Nếu có blocker hoặc một phần chưa lên, nêu rõ phần đó và lý do; chỉ báo phát hành đầy đủ khi đã xác minh đủ. Bản hotfix 21/11/2026 từng mang commit có sửa AI dùng Tửu nhưng gói Lua sao chép từ bản cũ, nên sửa đổi đó đã bị bỏ sót.

- Shop build/clean qua `npm run build` / `npm run clean`, chỉ dùng `dist-shop/`.
  Giữ guard trong `build/` và không đặt output về root `dist/` đang tracked.
  Game build ở `game/web/`, ghi `game/web/dist/`. Chạy build tuần tự để đối chiếu
  hash trước/sau chính xác; không tự đồng bộ/xóa artifact legacy.
- Khi sửa build/output/Vercel, chạy `npm run test:build-safety`,
  `npm run check:build`, build → clean → rebuild shop và kiểm `git diff -- dist`.
  Chạy `npm run typecheck:all` để kiểm cả shop/API/tests, game app và game tools;
  không mở lại phạm vi root TypeScript sang `scratch/` hoặc bản sao của game.
- `vercel build --prod` là build local; chỉ ghi hosted/production PASS khi có
  deployment và smoke tương ứng. Push branch có auto-deploy cũng là phát hành;
  không suy ra quyền push/deploy từ một nhiệm vụ sửa mã hoặc checkpoint.
- Quy trình và mẫu evidence thiết bị thật: `docs/deploy/SHOP_BUILD_RELEASE.md`.
  Không đóng gate thiết bị thật bằng Chrome mô phỏng hoặc bằng nghiệm thu bản cũ.
- Dùng `npm run changes:plan` và `npm run test:pipelines` khi sửa CI hoặc phạm vi
  phát hành. Giữ shared policy/auth/Firebase trong mapping cả hai ứng dụng;
  đường dẫn chưa biết và thiếu lịch sử phải kiểm cả hai, không tự skip.
- CI game cần `npm --prefix game/web run prepare:upstream` trước audit/build.
  Không coi checkout `scratch/upstream` sẵn có là dependency mặc định của CI.
  Giữ SHA pin, không ghi đè checkout upstream dirty hoặc đổi pin để lấy PASS.
- Cloudflare `tqsvn` đang Direct Upload, không tự nối Git hoặc thêm auto-deploy.
  Vercel ignore chỉ quyết định phạm vi build; CI không tự cấp quyền phát hành.

Các bài test web game nằm trong `game/web/package.json`; chạy bộ test liên quan trước khi đánh dấu hoàn thành. Tài liệu kế hoạch tổng thể cho game ở `docs/web-client/MOBILE_PLAYABLE_MASTER_PLAN.md`.

## Bài học vận hành đã ghi nhớ — SMARTAI native QA (20/10/2026)

- Với PreCardEffect nhắm vào bài, toCard có thể tồn tại khi to nil. Kiểm huoshui-effect-source-probe.lua trước khi kết luận lỗi SmartAI. Với Bushi, đối chiếu residued_list theo đích của distribution_select_skill, không cho qua mọi trường số. Khi observer từ chối, kiểm riêng schema Yigui trueName và analepticRecover boolean bằng CBOR giả lập. Số dòng lỗi không xác định được payload lịch sử.
- Nếu native dừng ở Qianxi, đối chiếu @re__qianxi-turn với SP sp_re/skills/qianxi.lua:49. Chỉ cho phép danh sách màu hạn chế công khai red/black và reset 0, kiểm cả SetPlayerMark, Reconnect, Observe. Tách lỗi PreCardEffect ở huoshui.lua:73 khỏi lỗi projection và loại các lượt chưa GameOver khỏi mẫu hoàn trận.

Các quy tắc dưới đây được rút ra từ lỗi thật trong SMARTAI-FACTION-P1-02. Khi gặp lỗi mới cùng loại, cập nhật mục này và tạo checkpoint; không chỉ ghi trong cuộc trò chuyện.

- Kiểm tra contract của runner/UI trước khi chạy native. `game/web/scripts/multiplayer-e2e/run.ts` từng tìm form username/password cũ trong khi `LoginScreen.tsx` chỉ còn Google OAuth. Nếu cần chạy runner legacy, chỉ dùng bridge/build test-only ngoài production; sau test phải tháo bridge và build lại bundle mặc định. Không quy lỗi UI/auth này cho native server.
- `GameAdapter.createRoom()` gọi refresh Firebase session trước khi tạo phòng. Session giả lập chỉ đủ để đi qua bước `login`; runner test-only phải bypass refresh bằng cờ rõ ràng hoặc dùng auth thật. Nếu không, UI có thể hiện “phiên hết hạn”, native chỉ thấy login rồi disconnect và phòng không được tạo.
- `selectPair()` phải chọn `.general-choice`, không lấy toàn bộ `button` trong nhóm. Nút xem thông tin kỹ năng cũng là `button`, còn popup overlay có thể che nút chọn/reset. Đây là lỗi selector/UI test, không phải lỗi chọn tướng hay luật native.
- Khi native báo MD5 mismatch, không tự đổi `runtime/flist.txt` hoặc pin. Đối chiếu `flist.txt` và package text byte-for-byte giữa client với runtime; dùng client root tạm thời, cách ly, nếu cần. Không ghi đè checkout upstream đang dirty.
- Với catalog QA có `seatRosters`, `GamePrepared` phải cập nhật cả `player.general`/`player.deputyGeneral` và các mark/fake-skill tương ứng. Chỉ thay mark khiến UI vẫn hiện cặp tướng ngẫu nhiên và các event hậu kỳ có thể index sai deputy.
- `fk.GameFinished` là nil-target event; không khóa cleanup/trace bằng `player == room.players[1]`, vì người đang giữ `room.current` lúc GameOver có thể là ghế khác. Dùng room hiện hành và cờ `emitted` để đảm bảo phát một lần.
- Ván tự nhiên có thể dừng ở Card Wire dù AI chưa có phản hồi sai. Với `mobile__jiaohua`, kiểm danh sách loại bài đã chọn theo producer pin, gồm lần gửi loại thứ ba trước khi reset về 0. Giữ lịch sử cho chủ kỹ năng vì bài nhận úp. Kiểm cả SetPlayerMark, Reconnect và Observe, không mở kiểu bảng tùy ý hay tính ván lỗi vào mẫu hoàn trận.
- Với `ty_heg__jinghe_skills`, server giữ bảng để thu hồi kỹ năng, client nhận thay đổi qua sự kiện cấp/mất kỹ năng. Chiếu 0 cho bảng này ở thông báo và snapshot. Khi kiểm GameOver, chờ client hoàn tất ghi trước khi hủy socket và đếm riêng Broken pipe trước/sau GameOver. Kết quả thắng hợp lệ chưa đủ xác nhận vòng đời sạch.
- Port QA native có thể chỉ bind nội bộ dù production port public. Khi vậy phải chạy gateway cạnh đúng runtime QA và dùng SSH tunnel riêng; không trỏ local gateway vào port QA public giả định, và không sửa firewall/production để làm test chạy được.
- Native A/B phải phân biệt rate theo request với rate theo thời gian. `illegal_reply` được phân loại qua `invalid_details`; `feasibility_rejected` nghĩa là reply đã qua structural validation nhưng handler `feasible()` từ chối, chưa phải semantic root cause cuối. Không suy ra faction regression từ dữ liệu theo thời gian hoặc phép kiểm định trên các request tương quan.
- A/B gameplay chưa ghép seed, cặp tướng và request-state chỉ là exploratory. Muốn đóng gate non-regression phải có deterministic replay/snapshot tương đương và telemetry bounded cho unknown active fallbacks; không chuyển sang tactical optimization khi gate này còn mở.
- QA native dùng room quota và port cô lập. Sau khi probe đã chạy, ghi log/seed/evidence trước khi thử lại; dọn process và tunnel ở cuối; xác nhận port QA đã tắt còn port production vẫn hoạt động. Không để process QA sống hoặc nhầm QA PASS với production/device PASS.
- Log và evidence QA chỉ chứa metadata đã sanitize: không credentials, `.env`, prompt, card ID, target ID, private hand/general data hoặc raw exception.
- Cùng seed chưa đủ để chứng minh cùng AI input: Hegemony rút hand trước khi QA `shuffleTail` áp seed. Bounded `ai-trace` phải cấp `fixedHands` với semantic `trueName+suit+color`, gọi đúng `player.ai:makeReply()` thật (không chỉ dựng `SmartAI:new` fixture), và so sánh fingerprint/shape đã sanitize giữa baseline/candidate.
- `selectPair()` exhaustive search phải reset lựa chọn trước từng cặp `(a,b)`. Nếu chỉ reset khi đổi `a`, một cặp không hợp lệ làm selection cũ còn sót và runner có thể báo giả `No valid native general pair`.
- Scenario native bounded kết thúc bằng `GameOver` không được đi qua nhánh Trust/full-match hoặc chờ nút `Về sảnh`; runner phải coi `GameOver` packet là điều kiện hoàn tất và chỉ đóng browser sau khi evidence đã ghi.
- Native QA restart sau lỗi `RoomThread` không được giả định unit `freekill-asio` theo tên process: binary có thể hiện `comm=MainThread` và chạy dưới `root`. Phải xác thực đúng PID/process owner, dừng process QA root, relaunch `run-server.sh` với auth environment của máy QA (không in giá trị), chờ log `server is ready` và kiểm `9527/9000` trước khi rerun. Nếu không, room/account stale có thể làm lượt control tiếp theo fail ở lobby và tạo evidence nhiễu; cleanup phải xác nhận `tqsQa=false`, package/symlink QA absent.
- QA macOS với FIFO `TQS_QA_WORKER_STARTS` phải giữ đầu đọc đến khi nhận đúng bản ghi của worker, xác minh cả `NOTE_EXEC` và executable Lua sau chuyển. Đọc một lần ngay khi có sự kiện từng làm wrapper kẹt ở `open`, giữ cả socket 19681/9000 sau khi native thoát. Nếu đăng ký lỗi, xác minh worker theo executable trong stage riêng, UID, parent và process group trước khi dừng wrapper bị kẹt. Kiểm lại cả PID và cổng trước khi dọn stage.
- Native cold boot có FIFO giữ stdin có thể còn sống sau `SIGTERM`. Kết thúc qua `quit` rồi chờ có giới hạn. Nếu process vẫn còn, đối chiếu lại PID, executable, cwd staging và network namespace trước khi kết thúc tiến trình QA. Chốt evidence khi PID QA đã thoát, thư mục `boot-qa.*` đã dọn và process production vẫn phục vụ.
- Trước staging native, đo dung lượng trống trên filesystem đích và kích thước thực tế của dữ liệu cần copy. Khi dùng hardlink cho package tĩnh trên cùng filesystem, tách file Lua thay đổi và DB ra inode riêng trước mọi ghi, rồi so lại hash ở cả candidate và rollback.

- Native QA macOS phải chuẩn bị đúng contract `deploy/freekill-native/scripts/lua-runtime.sh`: binary exec literal `lua5.4`, không dùng generic `lua` (host có thể là 5.5). Thiếu PATH/module của worker có thể để login/lobby PASS rồi chết ở StartGame với Broken pipe; không quy thành lỗi card-wire. Runtime mới cần `server/` và các init SQL riêng; không sao chép DB account để sửa bootstrap.
- Public `ShowCard`/`ShowVirtualCard`/`GameLog` và card marks có thể tới client trước `MoveCards` dù server đã đổi area. Public metadata phải giữ standing source handle; chỉ packet di chuyển thu hồi handle cũ và gửi retired refs. Chạy lại cả draw/reconnect và choice sau sửa; riêng choice PASS không chứng minh draw/reconnect không regression.
- Draw/manual QA dùng timeout ở RoundStart để kết thúc, nên quota `maxDurationSeconds` và grace của runner phải tương thích. Ghi rõ GameOver bounded qua QA timeout; không đổi nó thành full-match/winner-law proof. Native privacy audit chỉ đóng channel có packet thực tế, không suy ra shuffle/observer/hidden-hand từ Prepare/Sync/Reconnect PASS.

## Bài học responsive E2E (25/10/2026)

- Fixture đo layout phải dùng đúng shell classes của App và ẩn debug heading như production. Tiêu đề debug trong flex stage từng chiếm thêm chiều cao khác nhau giữa font macOS/Linux, làm browser E2E báo giả center đè chân dung ở 320×568 dù full-App matrix PASS. Chờ `.sg-game-board` thay vì yêu cầu debug heading visible; giữ nguyên assertions chống chồng/cắt và chạy lại CI. Không sửa tọa độ production chỉ để bù chiều cao do fixture tự thêm.
