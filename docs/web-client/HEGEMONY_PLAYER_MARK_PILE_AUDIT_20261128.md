# Rà soát Player Mark và Special Pile — Quốc Chiến 28/11/2026

## Kết luận

Cơ chế chung đã phát hành, nhưng còn thiếu hợp đồng dữ liệu đồng nhất giữa native Card Wire v1, client Lua và React. Ưu tiên xử lý schema bảng mark ở máy chủ trước khi mở rộng UI. Rà soát tĩnh phát hiện 8 key trong danh sách công khai của web chưa được server hỗ trợ theo dạng bảng tương ứng, 1 key tương tự thuộc gói nos ngoài whitelist mặc định. Đây là nguy cơ lỗi khi chiếu packet, chưa có lần kích hoạt thực tế được quan sát trong lượt này.

Candidate sau lượt triển khai đã có 22/22 pile qua kịch bản native giới hạn, gồm quyền nhìn trực tiếp, hai reconnect, Observe và thao tác theo luật. Full browser fixture 75/75. Lượt Huyễn Hoặc bị lỗi `table.insert` lúc kỹ năng trùng đã có overlay khóa SHA và native callback hồi quy. Xem trạng thái nghiệm thu mới nhất và lệnh tái hiện tại [CODEX_STATE](../CODEX_STATE.md). Các mục phát hiện bên dưới giữ làm mốc audit ban đầu.

## Nguồn và giới hạn

- Checkout b84debd1, sạch trước khi ghi báo cáo. Đọc ZIP thực tế tải từ production alias, SHA-256 `061072bf22545bac634789afb3fbeda89005f6c258908bd1e6e469edb1dd65cc`, native manifest `1ca429fa86f33efeb465579440d0a12c`, bundle `ed06e4be7cab441d`, 5.339 tệp. 520 Lua Hegemony. Có 4 file khác nội dung với runtime local (new_hegemony_mode.lua, turban_shell_cup.lua, util.lua, remove_general.lua), nên lấy ZIP làm nguồn luật cho audit.
- 346 khai báo tướng ở 15 package, 318 ở package có whitelist mặc định, 28 ở hegemony_nos ngoài whitelist đó. 600/600 ID skill được gắn bằng chuỗi literal tìm thấy khai báo trong các file skills của ZIP. Đây là inventory khai báo tĩnh, không phải registry live hay danh sách tướng được bật trong mọi phòng. Skill cấp động, helper, related skills và key ghép chuỗi cần đối chiếu bổ sung bằng trace có kiểm soát. Phụ lục ghi các vị trí ứng viên để tiếp tục rà.
- Nguồn web: `game/web/src/engine/hostLua.ts` (284–340, 510 trở đi), `boardState.ts` (175–195, reducer), `PlayerPhotoPanel.tsx` (MarkValue, PlayerStatus). Native ZIP: `packages/freekill-core/lua/server/card_wire_projection.lua` (projectNamedTableMark, stringTableMarks); bản mirror QA `deploy/freekill-native/qa/card-wire-projection.lua`. QML tham chiếu: `scratch/upstream/freekill-core/LunarLtk/LtkLuaUtil.qml` (368–455), Photo.qml.

## P0 — schema và quyền nhìn

| Mark / nhóm | Phát hiện | Điều kiện nghiệm thu |
| --- | --- | --- |
| `@hs__tieqi-turn`, `@hs__duanchang` | Web cho danh sách general/slot; server chưa có schema bảng tương ứng | Giá trị slot/general đúng nguồn và reset; không lộ tướng úp |
| `@jianan_skills`, `@ld__xuanhuo_skills-turn` | Web cho danh sách skill; server thiếu schema | Chỉ danh sách skill công khai hợp lệ |
| `@ol_heg__chenglue-turn`, `@ty_heg__zhente-turn`, `@xiongnve-turn` | Web cho suit/color/kingdom; server thiếu schema | Enum đúng kiểu, reset theo thời hạn |
| `@$ld__yigui-turn` | Web cho danh sách tên bài; server thiếu schema | Chỉ tên loại bài công khai |
| `@nos_heg__xiongnve_kingdom-phase` | Cùng lỗi nếu bật nos | Kiểm riêng khi package được bật |
| `@[private]&ld__hun`, `@[private]&m_heg__jiancai` | U.setPrivateMark lưu value/players; QML công khai số lượng, chi tiết cho người có quyền. Web loại bảng, server thiếu hợp đồng chiếu riêng | Owner, người được cấp quyền, outsider, observer và reconnect thấy đúng phần được phép; không gửi danh sách bí mật sang outsider |
| `@[yingshis]` | Renderer riêng QML của OL Tư Mã Ý có điều kiện buddy/play/hasSkill để xem đỉnh chồng bài. Web thiếu giao diện tương ứng | Kiểm quyền ở native, chỉ đối tượng được phép nhận danh tính lá |

Native chấp nhận hai stringTableMarks `@hs__luanji-turn`, `@jilei-turn` và nhóm `@&` (cùng một số schema đặc thù). Với bảng công khai ngoài schema, projector có nhánh lỗi 'public player mark must be a finite scalar or an audited table'. Không mở đường cho bảng tùy ý. `@&ld__xing`, `@&massacre` đã có đường server, cần kiểm nội dung thực tế và UI.

## P1 — coverage danh sách và cách hiển thị

| Key | General ID / phạm vi | Thiếu |
| --- | --- | --- |
| `@jilei-turn` | os_heg__yangxiu | Server nhận, web thiếu |
| `@bingqing-phase` | os_heg__maojie | Web thiếu schema |
| `@guanchao-phase` | os_heg__yanjun | Web thiếu schema |
| `@os__jianming-turn` | os_heg__wangyue | Web thiếu schema |
| `@quanbian-phase` | ol_heg__simayi | Web thiếu schema |
| `@re__qianxi-turn` | momentum/Mã Đại | Web thiếu schema |
| `@wenji-turn` | os_heg__liuqi | Web thiếu schema |
| `@zhaoran-phase` | ol_heg__simazhao | Web thiếu schema |
| `@$os__shenyi` | os_heg__liubei | Web thiếu schema |
| `@os__mibei` | os_heg__wangling | Ba bộ đếm basic/trick/equip, cần schema số riêng |
| `@m_ex__yaoming` | os_heg__quancong | Ứng viên cần xác nhận shape thực tế trước khi thêm |

QML hiển thị nhãn `@@` mà không hiện value. Các ứng viên bảng gồm `@@ld__congcha`, `@@heg__fengguo`, `@@ty_heg__mingfa_delay`, `@@ofl_heg__dianhu`, `@@os__chengxi_target`, `@@weiming`, `@@nos_heg__zhidao-turn`. Native có schema cho congcha, fengguo, dianhu, nos zhidao; các key còn lại cần kiểm schema theo nguồn. Web chưa xử lý bảng nhóm này. Với scalar @@, web cần hiển thị nhãn đúng QML. Với @& và @$, web đang hiển thị text thay cho popup tướng hoặc loại bài; @!! thiếu mô tả. Không suy diễn tính công khai từ prefix.

## Special Pile — 22 ID ứng viên tĩnh

| Nhóm | ID |
| --- | --- |
| Ứng viên công khai | ld__dengai_field, yuji_sorcery, ld__zhonghui_power, ol_heg__zhonghui_quan, hs__buqu_scar, ld__mengda_letter (hai biến thể skill), ld__gongsunyuan_infidelity, heavenly_army, lord_fenghuo, ofl_heg__lifeng_liang, zhanglu_mi, jueyong_desperation, os__chivalry |
| Phụ thuộc visibility từng lần di chuyển | zither |
| Theo người nhận quyền | heg__yicheng |
| Hạn chế quyền nhìn | $m_heg__qianxun, $ol_ex__pojun, $shefu, $yinbing, $kuangbi, $os__glory, $sa_carriage |

Client Lua lọc pile nội bộ #, hidden/anonymous aliases và Self.cardVisible trước khi gửi sang React. Candidate sau 17:08 gửi tổng count của mọi pile khác # có lá, kể cả khi không thấy mặt bài; badge/sheet hiển thị count, popup chỉ lá thấy được. Store 52/52, typecheck:all, Chrome/Wasmoon 2/2 (count-only, mixed count, thu hồi, chọn Ảo, reconnect fixture). Log `scratch/evidence/player-mark-p0-20261128/{store-pile-count-only,typecheck-pile-count-only,browser-pile-count-only}.log`. QML `Photo.qml`/`LtkLuaUtil.qml` hiển thị count khi pile khác # có lá, kể cả visibleIds rỗng (khi đó không có ViewPile). `Player:cardVisible` của core pin áp prefix `$` ở đích PlayerSpecial kể cả moveVisible=false; candidate projector MoveCards đã đồng bộ với SetPlayerPile/snapshot cho đích non-$, giữ quyền owner/named viewer và cách ly audience. `heg__yicheng` dùng addToPile visible=false và `zither` mirror moveVisible=true; cả hai non-$ theo quy tắc pin. Source 46/46 (47 ca projector), manifest `bce320bf52fbb10e70b846c8e7c554bf`; native boot và producer đã kiểm trên manifest này. Còn kiểm từng producer, quyền xem live/snapshot, hồi bài, Observe/ChangeSelf, và tương tác ViewPile riêng. Danh sách trên là ứng viên từ source, chưa chứng nhận 22 pile live.

Native 17:18: `special-piles` session 10738 exit 0, 3 producer thực (Nghi Thành giữ 2 lá sau Sát và trả TurnEnd; Không Thành chuyển quà và trả Draw; Khiêm Tốn hủy Quyết Đấu và dọn khi mất skill), 3 người chơi nhận live, 2 reconnect và Observe; so sánh canonical identity, opaque ref riêng từng physical audience, retire ID công khai khi vào pile kín và resolve mỗi standing ref một lần khi rời pile. 4/4 GameOver/lobby/write end, zero worker errors, cleanup PASS. Log `scratch/evidence/player-mark-p0-20261128/native-special-piles-identity.log`.

Native 17:23: session 53838 exit 0, Nghi Thành chọn 2/3 bài tay qua AskForPoxi v1, 3 opaque token/standing không face, retire đúng hai standing khi vào pile, trả đúng hai lá. Khiêm Tốn giữ Tiết qua TurnEnd theo Lua pin; dọn khi mất skill. Độ Thế có nhánh tiêu 3 Tiết để dùng bài sát thương lửa, cần kiểm riêng. 4/4 GameOver/lobby/write end, zero worker errors, cleanup PASS. Log `scratch/evidence/player-mark-p0-20261128/native-special-piles-choice-rerun.log`; lượt đầu recorder bỏ qua request, timeout/default choice, đã sửa và rerun.

Native 17:25: session 7635 exit 0, Khiêm Tốn tích đủ 3 Tiết từ Quyết Đấu và 2 Thiết Tác Liên Hoàn, lá thứ tư có hiệu lực; 3 Tiết giữ qua TurnEnd. Độ Thế dùng Hỏa Sát qua PlayCard v1 sau reconnect, token đúng snapshot owner, tiêu 3 lá thật vào discard, gây 1 sát thương, history phase=1. 6 opaque refs live và 9 opaque refs snapshot cách ly physical audiences, 4/4 GameOver/lobby/write end, zero worker errors, cleanup PASS. Log `scratch/evidence/player-mark-p0-20261128/native-special-piles-duoshi.log`, typecheck:all PASS. Bounded QA chưa bao phủ các biến thể Độ Thế, SetPlayerPile, ChangeSelf, 19 producer còn lại hoặc trận production.

Native 17:30: `formation-piles` session 82022 exit 0, Điền từ Đồn Điền off-turn loss và phán xét 2 nonheart, heart không thu; Huyễn từ 2 lần đồng đội chịu sát thương với hai chất khác nhau. Hai pile public có canonical refs giống nhau ở 3 live, 2 reconnect và Observe. Sau gate, Thiên Huyễn dùng 2 token qua choose_cards_skill để hủy Sát sole-target và BeforeCardsMove của bài trì hoãn; Kỳ Tập dùng Điền qua PlayCard v1 thành Thuận Thủ, Tư Lương chuyển Điền còn lại cho đồng đội. 4 removal audiences đúng đích và mỗi ref resolve đúng một lần, 4/4 GameOver/lobby/write end, zero worker errors, cleanup PASS. Cùng manifest `bce320bf52fbb10e70b846c8e7c554bf`; regression special-piles và typecheck:all PASS. Logs `scratch/evidence/player-mark-p0-20261128/{native-formation-piles-first,native-special-piles-formation-regression,typecheck-formation-piles}.log`. Tổng 5/22 producer thực bounded, còn 17 pile, capacity/trùng chất Thiên Huyễn, distance Đồn Điền, SetPlayerPile/ChangeSelf/ViewPile và P2.

Native 17:35: `power-piles` session 19905 exit 0, hai Quyền Chung Hội sinh qua damage thật, lord giới hạn riêng 1/lượt nhận/gây và maxcards đúng, online 2 lần nhận damage. Sẹo Chu Thái sinh từ 2 dying khác điểm, hồi HP1. Sau reconnect/Observe, Bài Dị lord dùng token Quyền từ PlayCard v1, tiêu 1 và rút 1, giảm maxcards; Bất Khuất trùng điểm bỏ đúng lá mới và Đào vật lý cứu qua AskForUseCard v1, hai lá cũ giữ nguyên; mất skill dọn Quyền/Sẹo. Bài Dị online dùng hai token snapshot qua ex__choose_skill ở Discard end, chuyển đúng bài và damage. Canonical refs và retirement/đích đúng ở 4 removal audiences, 4/4 GameOver/lobby/write end, zero worker errors, cleanup PASS. Manifest `bce320bf52fbb10e70b846c8e7c554bf`. Regression formation-piles, special-piles, typecheck:all session 20382 exit 0. Logs `scratch/evidence/player-mark-p0-20261128/{native-power-piles-duplicate,native-formation-piles-power-regression,native-special-piles-power-regression,typecheck-power-piles}.log`. Tổng 8/22 producer thực bounded, còn 14 pile; Bài Dị lord damage/limit7, online discard/Yaopan, SetPlayerPile/ChangeSelf/ViewPile và P2 chưa hoàn tất.

Native 17:40: thêm lane `letter-infidelity-piles` (0x31), manifest candidate `bce320bf52fbb10e70b846c8e7c554bf`. Cầu An nhận Sát vật lý thật qua PlayCard v1, giữ đúng lá Hàm, chặn damage; Sát tiếp theo gây damage khi pile đầy 1. Hoài Dị PlayCard active, chọn đỏ bỏ 2 lá, chọn 2 mục tiêu, lấy đúng trang bị vào Dị và bài thường vào tay qua 2 AskForCardChosen v1; history phase=1. Tứ Tuy tăng DrawNCards 2→3. Sau 2 reconnect và Observe, Lượng Phản chọn đúng token Hàm snapshot qua userealcard_skill, Sát gây damage và lấy đúng bài nguồn; mất Tứ Tuy dọn Dị. 3 live/2 reconnect/Observe/4 removal audiences, canonical identity và đích Processing/Discard đúng, từng standing ref resolve 1 lần; 4/4 GameOver/lobby/write end, zero worker errors, cleanup PASS. Native session 58889 exit 0 (chunk 5b4e91), QA TS SHA `35046eed49e817e1579e608bb57ec12be096d36fc1d8fc6723c8bae2c733f912`, Lua SHA `2f5f36ce38f2217e50e7f2856aca614c104240e38e61371faa39f8c732e066e5`. Regression power-piles và typecheck:all session 28195 exit 0 (chunks fa491a,16430c). Logs `scratch/evidence/player-mark-p0-20261128/{native-letter-infidelity-first,native-power-piles-letter-regression,typecheck-letter-infidelity}.log`. Tổng 10/22 producer thực bounded; còn 12 pile. Chưa kiểm Lượng Phản không damage mất HP, Tứ Tuy Finish chết khi pile vượt maxHp, biến thể NOS nếu bật. Bước tiếp: Thiên Quân theo pin, attach/consume/view-as qua các audience, sau đó các pile còn lại, SetPlayerPile/ChangeSelf/ViewPile và P2. Candidate chưa phát hành.

Native 17:44: lane `heavenly-army-pile` (0x32) PASS trên candidate `bce320bf52fbb10e70b846c8e7c554bf`. Hoằng Pháp acquire thật gắn kỹ năng cho lord/đồng minh Quần, không gắn đối thủ Ngụy; Start lấy đúng 2 lá theo số nhân vật Quần, lần trigger thứ hai không thêm. Sau 2 reconnect và Observe, chọn token Thiên Quân từ snapshot qua AskForUseActiveSkill v1 ngăn mất HP, đồng minh dùng lá còn lại làm Sát qua PlayCard v1 (ComboBox chuỗi zh_CN), gây damage; mất Hoằng Pháp tháo kỹ năng. 3 live/2 reconnect/Observe/4 removal audiences, canonical identity và đích Discard/Processing, mỗi ref resolve một lần, 4/4 GameOver/lobby/write end, zero worker errors, cleanup PASS. Native session 42933 exit 0 (chunk 510a77), QA TS SHA `ae26bf153d28136833b1f7386729b4f321b1b74e08dbd1becfd96af1d70ed978`, Lua SHA `aa767b1a1d64a28a47b02b853201eef923db4f2e6b46cc181ffe34d6e01dcc0b`. Regression letter-infidelity và typecheck:all session 84195 exit 0 (chunks b97d47,7932c9). Logs `scratch/evidence/player-mark-p0-20261128/{native-heavenly-army-first,native-letter-infidelity-army-regression,typecheck-heavenly-army}.log`. Tổng 11/22 pile có producer thực bounded. Fixture cố định bài đầu deck, trigger phase/loseHp trực tiếp; chưa chứng minh ComboBox với locale Việt, response Sát, Wuxin hoặc mất Hoằng Pháp khi pile còn lá. Tiếp theo `lord_fenghuo`, `ofl_heg__lifeng_liang` và các pile còn lại, SetPlayerPile/ChangeSelf/ViewPile, P2. Candidate chưa phát hành.

Native 17:49: lane `beacon-grain-piles` (0x33) PASS, candidate `bce320bf52fbb10e70b846c8e7c554bf`. Gia Hòa lật tướng gắn skill đúng thế lực; lord và đồng minh Ngô mỗi người dùng PlayCard v1 đặt đúng một trang bị vào Phong Hỏa, history phase=1. Đồn Trữ rút 4 thay vì 2, chọn 2/4 lá tay bằng token, cấm Sát rồi hết hiệu lực khi reset turn. Sau 2 reconnect và Observe, Sát và Quyết Đấu gây damage thật, chọn đúng hai token Phong Hỏa từ snapshot; Thâu Lương bỏ đúng một Lương để đồng minh rút 2, không kích hoạt với địch; mất Đồn Trữ dọn lá Lương còn lại, mất Gia Hòa/Phong Hỏa tháo skill. 3 live/2 reconnect/Observe/4 removal audiences, canonical identity/retirement, cả hai pile vào discard đúng, 4/4 GameOver/lobby/write end, zero worker errors, cleanup PASS. Native session 66289 exit 0 (chunk 4654d5); regression heavenly-army-pile và typecheck:all session 94611 exit 0 (chunks 0c482e, 9199a5). QA TS SHA `b4ce943ee717d719bd0124896e4bf7f6007a919d1208599c1ebf06c6de847c46`, Lua SHA `d356fd3193caca5a652d56e71f717123513e0988cfa8550e1c7e8c8799c26bc5`. Logs `scratch/evidence/player-mark-p0-20261128/{native-beacon-grain-first,native-heavenly-army-beacon-regression,typecheck-beacon-grain}.log`. Tổng 13/22 pile có producer thật bounded. Còn kiểm Phong Hỏa cấp skill Start/turn cleaner thật, ngưỡng 5, Hoàng Long, mất skill khi pile còn; Đồn Trữ từ chối/0/1 lá và khoảng cách Thâu Lương. Bước tiếp: `zhanglu_mi`, đối chiếu skill import của tướng Quốc Chiến đang bật, kiểm producer, chọn/dùng, reconnect và Observe; sau đó 8 pile khác, SetPlayerPile/ChangeSelf/ViewPile và P2. Candidate chưa phát hành.

- Native Mễ/Tuyệt: lần đầu gameplay qua nhưng runner fail với 3 traceback ở projector. Mark nội bộ `jueyong` chứa cặp ID lá thật và ID người dùng ban đầu. Candidate chiếu reset 0 trong SetPlayerMark, Reconnect và Observe; trigger native giữ nguyên bản ghi. Lượt lại trên manifest `51f01de1d69a661e16576d38997a608a` qua Yishe, Bushi, Midao và Tuyệt Dũng phát lại Sát/Quyết Đấu theo thứ tự. 3 live, 2 reconnect, Observe, 4 removal, 4/4 GameOver/lobby/write end, zero worker errors, cleanup PASS. Regression Phong Hỏa/Lương, Player Mark và source 46/46 PASS. Evidence `scratch/evidence/player-mark-p0-20261128/{native-rice-desperation-piles-jueyong,native-beacon-grain-piles-jueyong,native-player-marks-jueyong,upstream-source-jueyong-final}.log`.
- Native Hiệp Nghĩa: `@$os__shenyi` nhận danh sách tên bài cơ bản/cẩm nang hợp lệ theo registry pin. Lượt đầu fixture gọi damage tại GameStart nên thiếu lịch sử Turn; chuyển probe vào TurnStart thật. Thân Nghĩa chọn Thiểm, Hưng Hán dùng đúng token Thiểm từ snapshot để tránh Sát ngoài lượt, mark reset khi mất skill. Manifest `72722ec9882f58618291fbf6201aac33`, 3 live, 2 reconnect, Observe, 4 removal, 4/4 GameOver/lobby/write end, zero worker errors, cleanup PASS. Chưa kiểm nhánh Hưng Hán nhiều pile ở Start và trả giá TurnEnd. Evidence `scratch/evidence/player-mark-pile-qa-20261128/{native-chivalry-turn,source-chivalry,store-player-piles}.log` (source 46/46, Store 52/52).
- Tổng 16/22 pile đã có bằng chứng native bounded. Còn `$ol_ex__pojun`, `$shefu`, `$yinbing`, `$kuangbi`, `$os__glory`, `$sa_carriage`; cần phân biệt quyền thấy lúc MoveCards và snapshot, sau đó tiếp tục SetPlayerPile/ChangeSelf/ViewPile và P2. Chạy `bash scratch/evidence/player-mark-pile-qa-20261128/check.sh native chivalry-pile` hoặc thay tên lane để lặp candidate hiện tại. Candidate chưa phát hành.

## Production và trạng thái gate

- Smoke độc lập alias https://tqsvn.pages.dev chạy `node scratch/evidence/player-piles-20261128/production-smoke.mjs https://tqsvn.pages.dev`, session 87870 exit 0. Build `6a7531340403135ab1b68a4063417c9b5dca0024c9c99fddf84d57a575f5897d`, JS `/assets/index-B4rVo6x0.js`, parity HTML/version/JS/CSS/SW, API unauthenticated 401, OAuth helper 200, gateway health, Chrome headless 390×844 0 page errors. Log phát hành immutable https://3b577497.tqsvn.pages.dev cùng build/manifest/bundle.
- Báo cáo và log trước: Store 51/51, Chrome/Wasmoon 75/75. Fixture Lua client thực với packet mô phỏng mark Loạn Kích, pile Điền/Ảo, ẩn bài, reset/reconnect và reply choose_cards_skill. PASS fixture không phải xác nhận sử dụng ba kỹ năng trong trận production.
- Gameplay production cho từng skill, privacy owner/outsider/observer trong trận thật, reconnect theo skill và thiết bị điện thoại thật: OPEN.
- Không sửa code gameplay, không commit/push/deploy trong audit này.

## Thứ tự xử lý tiếp theo

1. P0: tạo schema cụ thể và kiểm từng key theo nguồn production, test giá trị hợp lệ/sai kiểu, reset và snapshot; projection theo audience riêng cho mark private, không bypass fail-closed. Native v1 hai client + observer với packet thật, reconnect, không lỗi worker.
2. P1: đồng bộ web schema và UI với QML, popup general/card, nhãn @@ và mô tả; test từng nhóm pile public/mixed/restricted, chọn lá qua request thật và đổi quyền nhìn.
3. Sau khi được phép phát hành, xác nhận hash production; thực hiện ván OAuth qua Chrome đang đăng nhập, đối chiếu packet đã sanitize, GameOver/reconnect và thiết bị thật. Giữ riêng gate CLI và gate thiết bị.

## Phụ lục A — inventory tướng theo package

- **formation (9)** — `ld__dengai`, `ld__caohong`, `ld__jiangwei`, `ld__jiangwanfeiyi`, `ld__xusheng`, `ld__jiangqin`, `ld__yuji`, `ld__hetaihou`, `ld__lordliubei`
- **hegemony_nos (28)** — `nos_heg__yuejin`, `nos_heg__ganfuren`, `nos_heg__luxun`, `nos_heg__sunshangxiang`, `nos_heg__lvbu`, `nos_heg__panfeng`, `nos_heg__caohong`, `nos_heg__xusheng`, `nos_heg__chenwudongxi`, `nos_heg__zhangren`, `nos_heg__bianfuren`, `nos_heg__lvfan`, `nos_heg__lukang`, `nos_heg__zhuling`, `nos_heg__liuba`, `nos_heg__wujing`, `nos_heg__zhugeke`, `nos_heg__yanbaihu`, `nos_heg__mengda`, `nos_heg__zhanglu`, `nos_heg__mifangfushiren`, `nos_heg__liuqi`, `nos_heg__tangzi`, `nos_heg__wenqin`, `nos_heg__sufei`, `nos_heg__xuyou`, `nos_heg__pengyang`, `nos_heg__sunchen`
- **jin_jyzs (9)** — `heg__zhanghuyuechen`, `heg__wenyang`, `heg__yanghu`, `heg__yangjun`, `heg__bailingyun`, `heg__wangxiang`, `heg__sunxiuj`, `heg__duyu`, `heg__lordsimayi`
- **jin_zfxp (7)** — `heg__jiananfeng`, `heg__simajiong`, `heg__simaying`, `heg__simayue`, `heg__simayong`, `heg__simayij`, `heg__simawei`
- **jin_zqdl (15)** — `heg__simayi`, `heg__zhangchunhua`, `heg__simashi`, `heg__simazhao`, `heg__simazhou`, `heg__simaliang`, `heg__simalun`, `heg__shibao`, `heg__yanghuiyu`, `heg__wangyuanji`, `heg__weiguan`, `heg__jiachong`, `heg__guohuaij`, `heg__wangjun`, `heg__malong`
- **lord_ex (24)** — `ld__dongzhao`, `ld__zhuling`, `ld__xushu`, `ld__liuba`, `ld__wujing`, `ld__zhugeke`, `ld__yanbaihu`, `ld__huangzu`, `ld__mengda`, `ld__zhanglu`, `ld__mifangfushiren`, `ld__shixie`, `ld__liuqi`, `ld__tangzi`, `ld__xiahouba`, `ld__panjun`, `ld__wenqin`, `ld__sufei`, `ld__xuyou`, `ld__pengyang`, `ld__zhonghui`, `ld__simazhao`, `ld__sunchen`, `ld__gongsunyuan`
- **mobile_heg (31)** — `m_heg__xiahoudun`, `m_heg__xiahouyuan`, `m_heg__dianwei`, `m_heg__ganfuren`, `m_heg__ganning`, `m_heg__luxun`, `m_heg__dingfeng`, `m_heg__panfeng`, `m_heg__caohong`, `m_heg__jiangwei`, `m_heg__jiangwanfeiyi`, `m_heg__jiangqin`, `m_heg__zhangren`, `m_heg__xushu`, `m_heg__pengyang`, `m_heg__duyu`, `m_heg__dongcheng`, `m_heg__xiahoushang`, `m_heg__liaohua`, `m_heg__zhoufang`, `m_heg__liwei`, `m_heg__huaxiong`, `m_heg__gongsunzan`, `m_heg__lordcaocao`, `m_heg__lordliubei`, `m_heg__lordsunquan`, `m_heg__lordyuanshao`, `m_heg__lordcaopi`, `m_heg__lordliushan`, `m_heg__lordsunce`, `m_heg__lorddongzhuo`
- **momentum (9)** — `ld__lidian`, `ld__zangba`, `ld__madai`, `ld__mifuren`, `ld__sunce`, `ld__chenwudongxi`, `ld__dongzhuo`, `ld__zhangren`, `ld__lordzhangjiao`
- **offline_heg (20)** — `ofl_heg__himiko`, `ofl_heg__xurong`, `ofl_heg__caocao`, `ofl_heg__guanqiujian`, `ofl_heg__guohuai`, `ofl_heg__huangquan`, `ofl_heg__lingcao`, `ofl_heg__lifeng`, `ofl_heg__zhugedan`, `ofl_heg__weiyan`, `ofl_heg__liuyan`, `ofl_heg__caoang`, `ofl_heg__caochun`, `ofl_heg__xinxianying`, `ofl_heg__wenyang`, `ofl_heg__guanyinping`, `ofl_heg__xingcai`, `ofl_heg__guansuo`, `ofl_heg__mizhu`, `ofl_heg__quyi`
- **online_heg (27)** — `ol_heg__hetaihou`, `ol_heg__bianfuren`, `ol_heg__zhangchunhua`, `ol_heg__simayi`, `ol_heg__yanghuiyu`, `ol_heg__simashi`, `ol_heg__xiahouhui`, `ol_heg__simazhao`, `ol_heg__wangyuanji`, `ol_heg__duyu`, `ol_heg__shibao`, `ol_heg__simazhou`, `ol_heg__zhanghuyuechen`, `ol_heg__wangrongh`, `ol_ex_heg__xusheng`, `ol_ex_heg__lvbu`, `ol_ex_heg__taishici`, `ol_heg__mayunlu`, `ol_heg__luzhiw`, `ol_heg__chengpu`, `ol_heg__sunjun`, `ol_heg__xuyou`, `ol_heg__jianshuo`, `ol_heg__wuyi`, `ol_heg__caozhi`, `ol_heg__zhonghui`, `ol_heg__liaohua`
- **overseas_heg (76)** — `os_heg__zhugejin`, `os_heg__yangxiu`, `os_heg__chendao`, `os_heg__zumao`, `os_heg__fuwan`, `os_heg__liaohua`, `os_heg__tianyu`, `os_heg__liufuren`, `os_heg__huaxiong`, `os_heg__xiahoushang`, `os_heg__guohuai`, `os_heg__chengjiw`, `os_heg__chengyu`, `os_heg__maojie`, `os_heg__zhongyao`, `os_heg__caizhenji`, `os_heg__zhangchangpu`, `os_heg__zhangchunhua`, `os_heg__yanghuiyu`, `os_heg__wangling`, `os_heg__caorui`, `os_heg__yanrou`, `os_heg__simashi`, `os_heg__guanqiujian`, `os_heg__lizhaojiaobo`, `os_heg__shie`, `os_heg__wuban`, `os_heg__zhaotongzhaoguang`, `os_heg__mayunlu`, `os_heg__huojun`, `os_heg__feiyi`, `os_heg__xingcai`, `os_heg__liwei`, `os_heg__qinmi`, `os_heg__fuqian`, `os_heg__dongyun`, `os_heg__huangquan`, `os_heg__furong`, `os_heg__zhugezhan`, `os_heg__zhangyiy`, `os_heg__fengxi`, `os_heg__sunluban`, `os_heg__sundeng`, `os_heg__quancong`, `os_heg__guyong`, `os_heg__cenhun`, `os_heg__sunyi`, `os_heg__zhugeke`, `os_heg__wuguotai`, `os_heg__bulianshi`, `os_heg__wujing`, `os_heg__lvdai`, `os_heg__zhuran`, `os_heg__zhouchu`, `os_heg__yanjun`, `os_heg__zhuhuan`, `os_heg__lingcao`, `os_heg__liuzan`, `os_heg__dingyuan`, `os_heg__liuxie`, `os_heg__zhanglu`, `os_heg__liangxing`, `os_heg__jiachong`, `os_heg__wangyue`, `os_heg__xiahouzieh`, `os_heg__zhangxiu`, `os_heg__liuqi`, `os_heg__gaolan`, `os_heg__gongsunfan`, `os_heg__duanwei`, `os_heg__yangfeng`, `os_heg__xushu`, `os_heg__liubei`, `os_heg__zhaoyun`, `os_heg__zhangsong`, `os_heg__guanping`
- **power (9)** — `ld__cuiyanmaojie`, `ld__yujin`, `ld__wangping`, `ld__fazheng`, `ld__lukang`, `ld__wuguotai`, `ld__yuanshu`, `ld__zhangxiu`, `ld__lordcaocao`
- **standard (60)** — `hs__caocao`, `hs__simayi`, `hs__xiahoudun`, `hs__zhangliao`, `hs__xuchu`, `hs__guojia`, `hs__zhenji`, `hs__xiahouyuan`, `hs__zhanghe`, `hs__xuhuang`, `hs__caoren`, `hs__dianwei`, `hs__xunyu`, `hs__caopi`, `hs__yuejin`, `hs__liubei`, `hs__guanyu`, `hs__zhangfei`, `hs__zhugeliang`, `hs__zhaoyun`, `hs__machao`, `hs__huangyueying`, `hs__huangzhong`, `hs__weiyan`, `hs__pangtong`, `hs__wolong`, `hs__liushan`, `hs__menghuo`, `hs__zhurong`, `hs__ganfuren`, `hs__sunquan`, `hs__ganning`, `hs__lvmeng`, `hs__huanggai`, `hs__zhouyu`, `hs__daqiao`, `hs__luxun`, `hs__sunshangxiang`, `hs__sunjian`, `hs__xiaoqiao`, `hs__taishici`, `hs__zhoutai`, `hs__lusu`, `hs__zhangzhaozhanghong`, `hs__dingfeng`, `hs__huatuo`, `hs__lvbu`, `hs__diaochan`, `hs__yuanshao`, `hs__yanliangwenchou`, `hs__jiaxu`, `hs__pangde`, `hs__zhangjiao`, `hs__caiwenji`, `hs__mateng`, `hs__kongrong`, `hs__jiling`, `hs__tianfeng`, `hs__panfeng`, `hs__zoushi`
- **tenyear_heg (13)** — `ty_heg__huaxin`, `ty_heg__luyusheng`, `ty_heg__zongyu`, `ty_heg__miheng`, `ty_heg__fengxiw`, `ty_heg__dengzhi`, `ty_heg__xunchen`, `ty_heg__yanghu`, `ty_heg__jianggan`, `ty_heg__nanhualaoxian`, `ty_heg__lvlingqi`, `ty_heg__yangwan`, `ty_heg__zhouyi`
- **transformation (9)** — `ld__xunyou`, `ld__bianfuren`, `ld__shamoke`, `ld__masu`, `ld__lingtong`, `ld__lvfan`, `ld__zuoci`, `ld__lijueguosi`, `ld__lordsunquan`

## Phụ lục B — vị trí ứng viên mark/pile trong nguồn ZIP

Duyệt toàn bộ Lua Hegemony và file skill có tên khớp 600 tham chiếu trực tiếp. Chỉ ghi vị trí và loại thao tác, tránh sao chép nội dung bí mật. Một số dòng là khai báo/đọc hoặc helper; key động và thao tác nhiều dòng cần mở source để xác nhận.

- `packages/hegemony/pkg/formation/skills/qianhuan.lua` — 3: pile; 35: pile
- `packages/hegemony/pkg/formation/skills/tuntian.lua` — 4: pile; 47: pile
- `packages/hegemony/pkg/formation/skills/yicheng.lua` — 34: pile; 57: pile
- `packages/hegemony/pkg/gamemodes/skills/new_battle_royal_event.lua` — 153: mark @battle_royal_shengzheweiwang
- `packages/hegemony/pkg/hegemony_nos/skills/qiuan.lua` — 4: pile; 25: pile
- `packages/hegemony/pkg/hegemony_nos/skills/shilus.lua` — 54: mark @&massacre; 95: mark @&massacre
- `packages/hegemony/pkg/hegemony_nos/skills/xiongnve.lua` — 57: mark @&massacre; 58: mark @nos_heg__xiongnve_choice-phase; 65: mark @nos_heg__xiongnve_kingdom-phase; 97: mark @&massacre; 98: mark @nos_heg__xiongnve_choice; 107: mark @nos_heg__xiongnve_choice
- `packages/hegemony/pkg/hegemony_nos/skills/zhidao.lua` — 35: mark @@nos_heg__zhidao-turn
- `packages/hegemony/pkg/jin_jyzs/skills/duanqiu.lua` — 78: mark @heg__duanqiu_count-turn; 89: mark @heg__duanqiu_count-turn
- `packages/hegemony/pkg/jin_jyzs/skills/huaiyuan.lua` — 37: mark @
- `packages/hegemony/pkg/jin_jyzs/skills/lvxian.lua` — 68: mark @heg__lvxian_record; 78: mark @heg__lvxian_record
- `packages/hegemony/pkg/jin_jyzs/skills/sanchen.lua` — 33: mark @@heg__sanchen_used-phase
- `packages/hegemony/pkg/jin_jyzs/skills/xiace.lua` — 55: mark @heg__xiace_slash-phase
- `packages/hegemony/pkg/jin_zfxp/skills/fengguo.lua` — 45: mark @@heg__fengguo; 56: mark @@heg__fengguo
- `packages/hegemony/pkg/jin_zqdl/skills/beiluan.lua` — 33: mark @@heg__beiluan-turn
- `packages/hegemony/pkg/jin_zqdl/skills/zhuosheng.lua` — 15: mark @@heg__zhuosheng-turn; 27: mark @@heg__zhuosheng-turn
- `packages/hegemony/pkg/lord_cards/init.lua` — 77: mark @@liulongcanjia; 81: mark @@liulongcanjia
- `packages/hegemony/pkg/lord_ex/skills/congcha.lua` — 48: mark @@ld__congcha; 61: mark @@ld__congcha; 82: mark @@ld__congcha; 109: mark @@ld__congcha
- `packages/hegemony/pkg/lord_ex/skills/huaiyi.lua` — 65: pile
- `packages/hegemony/pkg/lord_ex/skills/lianpian.lua` — 32: mark @@ld__lianpian; 65: mark @@ld__lianpian
- `packages/hegemony/pkg/lord_ex/skills/qiuan.lua` — 4: pile; 31: pile
- `packages/hegemony/pkg/lord_ex/skills/quanji.lua` — 3: pile; 38: pile; 64: pile
- `packages/hegemony/pkg/lord_ex/skills/shilus.lua` — 51: mark @&massacre; 71: mark @&massacre; 82: mark @&massacre
- `packages/hegemony/pkg/lord_ex/skills/suzhi.lua` — 28: mark @ld__suzhi-turn; 44: mark @ld__suzhi-turn; 73: mark @ld__suzhi-turn; 91: mark @@ld__fankui_simazhao; 103: mark @@ld__fankui_simazhao
- `packages/hegemony/pkg/lord_ex/skills/xiongnve.lua` — 43: mark @&massacre; 49: mark @xiongnve-turn
- `packages/hegemony/pkg/lord_ex/skills/zisui.lua` — 3: pile
- `packages/hegemony/pkg/mobile_heg/skills/huihong.lua` — 46: mark @m_heg__huihong; 68: mark @m_heg__huihong
- `packages/hegemony/pkg/mobile_heg/skills/jiancai.lua` — 42: private mark; 108: private mark; 130: mark @[private]&m_heg__jiancai
- `packages/hegemony/pkg/mobile_heg/skills/miewu.lua` — 36: mark @m_heg__wuku
- `packages/hegemony/pkg/mobile_heg/skills/qianxun.lua` — 5: pile; 28: pile
- `packages/hegemony/pkg/mobile_heg/skills/wuku.lua` — 24: mark @m_heg__wuku
- `packages/hegemony/pkg/mobile_heg/skills/xingshi.lua` — 49: mark @m_heg__huihong
- `packages/hegemony/pkg/mobile_heg/skills/yicong.lua` — 24: mark @m_heg__yicong_from-round; 38: mark @m_heg__yicong_to-round
- `packages/hegemony/pkg/momentum/skills/heavenly_army_skill.lua` — 81: pile
- `packages/hegemony/pkg/momentum/skills/hengjiang.lua` — 39: mark @hengjiang-turn
- `packages/hegemony/pkg/momentum/skills/hongfa.lua` — 3: pile
- `packages/hegemony/pkg/nine_variations/skills/part_ways.lua` — 38: mark @!!m_role_wild
- `packages/hegemony/pkg/offline_heg/skills/dianhu.lua` — 50: mark @@ofl_heg__dianhu; 60: mark @@ofl_heg__dianhu
- `packages/hegemony/pkg/offline_heg/skills/hongju.lua` — 41: mark @@lure_tiger-turn
- `packages/hegemony/pkg/offline_heg/skills/huxiao.lua` — 26: mark @@ofl_heg__huxiao-turn; 46: mark @@ofl_heg__huxiao-turn
- `packages/hegemony/pkg/offline_heg/skills/qiangwu.lua` — 35: mark @ofl_heg__qiangwu-turn; 48: mark @ofl_heg__qiangwu-turn
- `packages/hegemony/pkg/offline_heg/skills/tunchu.lua` — 3: pile; 21: mark @@ofl_heg__tunchu_prohibit-turn; 42: pile
- `packages/hegemony/pkg/offline_heg/skills/xionghuo.lua` — 40: mark @ofl_heg__baoli; 41: mark @ofl_heg__baoli; 58: mark @ofl_heg__baoli; 87: mark @ofl_heg__baoli; 133: mark @ofl_heg__baoli
- `packages/hegemony/pkg/online_heg/skills/benxi.lua` — 20: mark @ol_heg__benxi-turn
- `packages/hegemony/pkg/online_heg/skills/chenglue.lua` — 89: mark @ol_heg__chenglue-turn
- `packages/hegemony/pkg/online_heg/skills/fushi.lua` — 29: mark @@ol_heg__fushi-zezhu; 31: mark @@ol_heg__fushi-chenggong; 53: mark @@ol_heg__fushi-zezhu, @@ol_heg__fushi-zezhu; 57: mark @@ol_heg__fushi-chenggong, @@ol_heg__fushi-chenggong
- `packages/hegemony/pkg/online_heg/skills/quanji.lua` — 3: pile; 31: pile
- `packages/hegemony/pkg/online_heg/skills/shantong.lua` — 34: mark @@ol_heg__shantong-turn; 78: mark @@ol_heg__shantong-turn
- `packages/hegemony/pkg/online_heg/skills/xijue.lua` — 20: mark @zhanghuyuechen_jue; 40: mark @zhanghuyuechen_jue; 67: mark @zhanghuyuechen_jue; 112: mark @zhanghuyuechen_jue; 159: mark @zhanghuyuechen_jue
- `packages/hegemony/pkg/power/skills/duanliang.lua` — 39: mark @@jianan__hs__duanliang-phase
- `packages/hegemony/pkg/power/skills/jianan.lua` — 90: mark @jianan_skills; 102: mark @jianan_skills
- `packages/hegemony/pkg/power/skills/keshou.lua` — 56: mark @ld__keshou; 68: mark @ld__keshou-turn, @ld__keshou; 69: mark @ld__keshou
- `packages/hegemony/pkg/power/skills/tieqi.lua` — 68: mark @hs__tieqi-turn
- `packages/hegemony/pkg/power/skills/xuanhuo_other.lua` — 77: mark @ld__xuanhuo_skills-turn; 91: mark @ld__xuanhuo_skills-turn; 116: mark @ld__xuanhuo_skills-turn
- `packages/hegemony/pkg/power/skills/zhengbi.lua` — 89: mark @@ld__zhengbi_choose-turn; 98: mark @@ld__zhengbi_choose-turn
- `packages/hegemony/pkg/standard/skills/buqu.lua` — 3: pile; 27: pile
- `packages/hegemony/pkg/standard/skills/duanchang.lua` — 27: mark @hs__duanchang
- `packages/hegemony/pkg/standard/skills/kongcheng.lua` — 49: pile
- `packages/hegemony/pkg/standard/skills/luanji.lua` — 31: mark @hs__luanji-turn
- `packages/hegemony/pkg/standard/skills/luoyi.lua` — 39: mark @@hs__luoyi
- `packages/hegemony/pkg/standard/skills/shuangren.lua` — 73: mark @@shuangren-turn
- `packages/hegemony/pkg/standard/skills/shuangxiong.lua` — 96: mark @hs__shuangxiong-turn
- `packages/hegemony/pkg/standard/skills/tieqi.lua` — 68: mark @hs__tieqi-turn
- `packages/hegemony/pkg/strategic_advantage/skills/blade.lua` — 17: mark @@sa__blade; 36: mark @@sa__blade
- `packages/hegemony/pkg/strategic_advantage/skills/lure_tiger.lua` — 15: mark @@lure_tiger-turn
- `packages/hegemony/pkg/strategic_advantage/skills/wooden_ox.lua` — 17: pile; 103: pile
- `packages/hegemony/pkg/tenyear_heg/skills/boyan.lua` — 38: mark @@ty_heg__boyan-turn; 44: mark @@ty_heg__boyan_manoeuvre
- `packages/hegemony/pkg/tenyear_heg/skills/boyan_mn.lua` — 26: mark @@ty_heg__boyan-turn; 38: mark @@ty_heg__boyan_manoeuvre
- `packages/hegemony/pkg/tenyear_heg/skills/fenglve.lua` — 56: mark @@ty_heg__fenglve_manoeuvre
- `packages/hegemony/pkg/tenyear_heg/skills/fenglve_mn.lua` — 57: mark @@ty_heg__fenglve_manoeuvre
- `packages/hegemony/pkg/tenyear_heg/skills/mingfa.lua` — 18: mark @@ty_heg__mingfa_delay; 57: mark @@ty_heg__mingfa_delay; 68: mark @@ty_heg__mingfa_delay
- `packages/hegemony/pkg/tenyear_heg/skills/weimeng.lua` — 49: mark @@ty_heg__weimeng_manoeuvre
- `packages/hegemony/pkg/tenyear_heg/skills/weimeng_mn.lua` — 54: mark @@ty_heg__weimeng_manoeuvre
- `packages/hegemony/pkg/tenyear_heg/skills/xibing.lua` — 42: mark @ty_heg__xibing_reveal-turn; 49: mark @@ty_heg__xibing-turn
- `packages/hegemony/pkg/tenyear_heg/skills/zhente.lua` — 51: mark @ty_heg__zhente-turn
- `packages/hegemony/pkg/tenyear_heg/skills/zhiwei.lua` — 12: mark @zhiwei; 123: mark @zhiwei
- `packages/hegemony/pkg/tenyear_heg/skills/zhuihuan.lua` — 7: mark @@
- `packages/hegemony/pkg/transformation/skills/huashen.lua` — 31: mark @&ld__xing
- `packages/hegemony/pkg/transformation/skills/jiahe.lua` — 3: pile
- `packages/hegemony/pkg/transformation/skills/jiahe_other.lua` — 35: pile
- `packages/hegemony/pkg/transformation/skills/jihun.lua` — 21: private mark
- `packages/hegemony/pkg/transformation/skills/xinsheng.lua` — 33: mark @&ld__xing; 50: mark @&ld__xing
- `packages/hegemony/pkg/transformation/skills/yigui.lua` — 30: private mark; 156: mark @$ld__yigui-turn; 202: mark @[private]&ld__hun; 220: mark @[private]&ld__hun; 222: private mark; 237: mark @[private]&ld__hun
- `packages/hegemony/util.lua` — 843: mark @!!vanguard; 846: mark @!!yinyangfish; 849: mark @!!companion; 852: mark @!!wild; 876: mark @!!vanguard; 881: mark @!!yinyangfish; 886: mark @!!companion; 891: mark @!!wild; 1299: pile; 1307: pile
- `packages/hegemony/utilevent/core/command.lua` — 276: mark @@command4_effect-turn; 285: mark @@command5_effect-turn
- `packages/mobile/pkg/mobile_lxxh/skills/kuangli.lua` — 41: mark @@kuangli-turn
- `packages/mobile/pkg/mobile_rare/skills/fenyin.lua` — 36: mark @fenyin-turn
- `packages/mobile/pkg/mobile_shiji/skills/yanjiao.lua` — 44: mark @mobile__yanjiao; 65: mark @mobile__yanjiao
- `packages/mobile/pkg/mobile_sp/skills/bingqing.lua` — 119: mark @bingqing-phase
- `packages/mobile/pkg/mobile_sp/skills/hongyi.lua` — 34: mark @@hongyi; 79: mark @@hongyi
- `packages/mobile/pkg/mobile_sp/skills/jueyong.lua` — 3: pile; 46: pile
- `packages/mobile/pkg/mobile_sp/skills/weiming.lua` — 66: mark @@weiming; 92: mark @@weiming
- `packages/mobile/pkg/yj_ex/skills/danshou.lua` — 73: mark @m_ex__danshou_count-turn; 78: mark @m_ex__danshou_count-turn
- `packages/mobile/pkg/yj_ex/skills/yaoming.lua` — 53: mark @m_ex__yaoming; 55: mark @m_ex__yaoming
- `packages/ol/pkg/ol_exyj/skills/pojun.lua` — 41: pile
- `packages/ol/pkg/wende/skills/naxiang.lua` — 23: mark @@naxiang; 37: mark @@naxiang; 49: mark @@naxiang; 64: mark @@naxiang
- `packages/ol/pkg/wende/skills/quanbian.lua` — 49: mark @quanbian-phase
- `packages/ol/pkg/wende/skills/yingshi.lua` — 47: mark @[yingshis]; 51: mark @[yingshis]
- `packages/ol/pkg/wende/skills/zhaoran.lua` — 30: mark @zhaoran-phase; 58: mark @zhaoran-phase
- `packages/ol/pkg/xinghe/skills/shefu.lua` — 3: pile; 59: pile
- `packages/ol/pkg/xinghe/skills/wenji.lua` — 54: mark @wenji-turn
- `packages/ol/pkg/xinghe/skills/yishe.lua` — 3: pile; 36: pile
- `packages/overseas/pkg/overseas_ex/skills/os_ex_bingyi.lua` — 71: mark @os_ex__shenxing
- `packages/overseas/pkg/overseas_ex/skills/os_ex_jingce.lua` — 43: mark @os_ex__strategy
- `packages/overseas/pkg/overseas_ex/skills/os_ex_shenxing.lua` — 32: mark @os_ex__shenxing; 39: mark @os_ex__shenxing
- `packages/overseas/pkg/overseas_ex/skills/os_ex_yuzhang.lua` — 43: mark @os_ex__strategy; 77: mark @os_ex__strategy; 92: mark @os_ex__yuzhang_pro-turn
- `packages/overseas/pkg/overseas_sp/skills/os_fengpo.lua` — 64: mark @@os__fengpo_update; 75: mark @@os__fengpo_update; 81: mark @@os__fengpo_update
- `packages/overseas/pkg/overseas_sp/skills/os_zhengrong.lua` — 62: pile; 112: pile
- `packages/overseas/pkg/overseas_strategizing/skills/chuhai.lua` — 33: mark @os__chuhai; 109: mark @os__chuhai; 118: mark @os__chuhai
- `packages/overseas/pkg/overseas_strategizing/skills/guoyi.lua` — 71: mark @@os__guoyi_prohibit-turn
- `packages/overseas/pkg/overseas_strategizing/skills/mibei.lua` — 38: mark @os__mibei; 45: mark @os__mibei; 63: mark @os__mibei; 69: mark @os__mibei
- `packages/overseas/pkg/overseas_strategizing/skills/xingqi.lua` — 48: mark @@os__xingqi
- `packages/overseas/pkg/overseas_wuxia/skills/chengxi.lua` — 46: mark @os__chengxi_extra; 50: mark @@os__chengxi_target; 51: mark @@os__chengxi_target-tips; 66: mark @os__chengxi_extra; 83: mark @@os__chengxi_target; 99: mark @@os__chengxi_target-tips
- `packages/overseas/pkg/overseas_wuxia/skills/jianming.lua` — 24: mark @os__jianming-turn; 59: mark @os__jianming-turn
- `packages/overseas/pkg/overseas_wuxia/skills/os_shenyi.lua` — 3: pile; 57: mark @$os__shenyi; 63: pile; 115: mark @$os__shenyi
- `packages/overseas/pkg/overseas_wuxia/skills/os_xinshou.lua` — 85: mark @os__xinshou_target; 126: mark @os__xinshou_target
- `packages/overseas/pkg/overseas_yizhu/skills/dingfa.lua` — 122: mark @os__dingfa-turn
- `packages/overseas/pkg/overseas_yizhu/skills/os_shoushou.lua` — 49: mark @os__shoushou; 66: mark @os__shoushou
- `packages/overseas/pkg/overseas_yizhu/skills/os_yangshi.lua` — 32: mark @
- `packages/shzl/pkg/thunder/skills/wanglie.lua` — 28: mark @@wangliec-phase
- `packages/shzl/pkg/thunder/skills/xiongluan.lua` — 40: mark @@xiongluan-turn
- `packages/sp/pkg/sp/skills/jilei.lua` — 35: mark @jilei-turn
- `packages/sp/pkg/sp/skills/qiangwu.lua` — 35: mark @qiangwu-turn
- `packages/sp/pkg/sp/skills/yinbing.lua` — 3: pile; 41: pile
- `packages/sp/pkg/sp_re/skills/qianxi.lua` — 49: mark @re__qianxi-turn
- `packages/tenyear/pkg/tenyear_huicui/skills/quanjian.lua` — 102: mark @@quanjian_prohibit-turn; 107: mark @quanjian_damage-turn; 131: mark @quanjian_damage-turn
- `packages/tenyear/pkg/tenyear_xinghuo/skills/guanchao.lua` — 33: mark @guanchao-phase; 53: mark @guanchao-phase; 66: mark @guanchao-phase; 70: mark @guanchao-phase
- `packages/yj/pkg/yj2014/skills/qiangzhi.lua` — 56: mark @qiangzhi-phase
- `packages/yj/pkg/yj2015/skills/mingjian.lua` — 32: mark @@; 43: mark @@mingjian-turn, @@mingjian; 44: mark @@mingjian; 45: mark @@mingjian
- `packages/yj/pkg/yj2016/skills/kuangbi.lua` — 42: pile
