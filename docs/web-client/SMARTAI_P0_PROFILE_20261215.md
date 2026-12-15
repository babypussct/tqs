# SmartAI Quốc Chiến — đo quyết định và đối chứng Suchao, 15/12/2026

## Hai ván tự nhiên bổ sung

Cùng candidate03 ngày 14/12, native ARM64 loopback, 7 ghế (5 robot, 2 Trust), một observer, không ép GameOver. Pin Hegemony `e8d93acd34a357f96b0105aef7d661708c211626`, manifest MD5 `1081e0b537335e3a8734b180acd38ad1`, 5.679 mục, ZIP khớp 125 tệp AI. Giữ nguyên luật, điểm AI và pacing. Cả ba kết nối thống nhất người thắng trong từng ván. Observer kiểm được 97 và 113 lần di chuyển bài ẩn. Không suy rộng sang reconnect thật hoặc mọi kênh privacy.

| Ván | Vòng / lượt | Người thắng | Yêu cầu / dự phòng | Mẫu đo | P50 / P95 / P99 thực (ms) | CPU user + sys (s) | RSS đỉnh (byte) |
|---|---|---|---|---|---|---|---|
| match01 | 4 / 19 | 3 | 272 / 106 | 267 | 1,050 / 43,112 / 66,271 | 5,30 + 1,85 | 146636800 |
| match02 | 7 / 28 | 2 | 345 / 141 | 340 | 1,478 / 49,100 / 103,076 | 8,11 + 2,40 | 146866176 |

Cả hai qua kiểm vòng đời, 0 invalid, 0 lỗi worker, không ghi nhận hiệu ứng Suchao hay Chengliu. RSS và CPU tiến trình gồm khởi động và tắt. Loại 5 CustomDialog trước GameStart mỗi ván khỏi đo latency, giữ trong tổng yêu cầu. Đo 607 lần makeReply bằng socket.gettime và os.clock, tính lại phân vị theo hạng làm tròn lên trên mẫu gộp. Không cộng ván cũ.

## Vì sao P95/P99 cao

P50/P95/P99 gộp 1,266 / 45,081 / 96,775 ms. PlayCard chiếm 222/607 mẫu nhưng toàn bộ 31 mẫu từ P95 và 7 mẫu từ P99. Trong 31 mẫu này, 28 được chấp nhận và 3 kết thúc pha. Thời gian thực cộng dồn 2,324 s trên 5,496 s toàn bộ mẫu.

- Đếm các hàm chọn bài, kỹ năng, mục tiêu, bỏ chọn và xác nhận. Trung vị 38 lần gọi ở PlayCard dưới P95, 102 ở nhóm từ P95 và 198 từ P99. Nhóm này chiếm 77,15% và 77,82% CPU tương ứng. Mẫu chậm nhất 207,363 ms có 197 lần gọi, 178,337 ms CPU thuộc nhóm này.
- Trong `ltk/server/ai/smart_ai.lua`, handlePlayCard duyệt chiến lược, thử lựa chọn, khôi phục trạng thái và duyệt chuyển đổi bài. Các hàm select trong `ltk/server/ai/ai.lua` có thể gọi handler:update. Số lần gọi gồm cả hàm lồng nhau và thao tác không làm thay đổi trạng thái. Thời gian CPU đã loại phần lồng nhau giữa các nhóm. Chưa tách được chi phí từng handler:update hay xác định thao tác nào có thể bỏ an toàn.
- Probe QA có chi phí đọc đồng hồ và bọc lời gọi. Mẫu nhỏ, khác ván, không dùng để kết luận thoái hóa. Tiếp theo tách update theo loại thao tác, kiểm cùng đầu vào và lựa chọn trước khi tối ưu. Giữ tie-break, RNG và kiểm hợp lệ.

## Phân loại 247 lần dự phòng trên 617 yêu cầu

Đã đối chiếu tổng, loại lệnh và lý do với bộ đếm engine. Có 370 phản hồi được chấp nhận.

| Phân loại | Số lần | Bằng chứng |
|---|---:|---|
| unsupported_command | 29 | Toàn bộ EmptyRequest dùng cho animDelay |
| no_strategy | 11 | 7 AskForSkillInvoke và 4 AskForUseActiveSkill. Chưa xác định owner. Không lặp lại AskForUseCard thiếu chiến thuật của đợt trước |
| no_decision | 207 | 125 AskForUseCard, 51 PlayCard, 13 AskForSkillInvoke, 10 AskForResponseCard, 8 AskForUseActiveSkill |

Trong 207 no_decision, có 38 yêu cầu cứu với shouldProtect trả về sai, 60 trường hợp lần đọc đầu của cả hai danh sách bài và kỹ năng đều trống, 46 lần kết thúc PlayCard khác, 11 lần chỉ xác nhận danh sách bài trống và 52 ca chưa phân giải thêm (30 dùng bài, 3 cứu, 13 hỏi kích hoạt và 6 kỹ năng chủ động). Mỗi mẫu chỉ thuộc một nhóm. Danh sách trống ở lần đọc đầu chưa chứng minh không còn lựa chọn hợp lệ. Ưu tiên xác định owner của 11 no_strategy, sau đó kiểm 30 ca dùng bài chưa phân giải.

Bằng chứng local tại `scratch/evidence/smartai-p0-profile-20261214/` theo tên thư mục lúc bắt đầu. Chạy `python3 analyze.py match01 match02` trong thư mục này. SHA256 natural.json `2531efa14077908924bf9c220f51b7012a8b3e30b3daf5e9fadc9968fe3347b5`.

## Suchao so với bỏ qua

Bốn ca native bounded, 39 yêu cầu, 9 dự phòng, 0 invalid và 0 lỗi worker. Dùng cùng manifest với ván tự nhiên. Trong từng cặp, cùng seed, đội hình đã lộ và tay bài cố định. Cả hai nhánh gọi AI thật, kiểm cùng đề xuất hợp lệ 1 mục tiêu, điểm 267. Nhánh bỏ qua không thực thi đề xuất và kết thúc pha thử, không cho AI đánh thay bằng hành động khác. Đây là so sánh hậu quả tức thời, không phải AI tự chọn bỏ qua. GameOver do fixture.

| Tình huống | HP mục tiêu cuối pha | Bài người dùng | Bài phe mục tiêu | Chi phí cứu đã tính trong biến động |
|---|---:|---:|---:|---|
| Bỏ qua, cả hai ca | 1 | 0 | 0 | Không |
| Dùng, phe thứ ba cứu | 2 | −1 | −1 | Phe thứ ba mất 1 dấu companion tạo Đào ảo |
| Dùng, đồng đội cứu | 2 | −1 | −2 | Đồng đội mất 1 Đào thật |

HP người dùng không đổi. Khi bên thứ ba cứu, bỏ qua giữ địch thấp hơn 1 HP và giữ thêm 1 lá cho mình, đổi lại không làm đối phương mất lá phản kích và không tiêu hao dấu của phe thứ ba. Khi đồng đội cứu, dùng kỹ năng còn làm đối phương tốn Đào. Không thể xếp hạng hai lựa chọn chỉ từ số bài. Chưa đo lượt kế tiếp hoặc thắng phe. Không sửa điểm AI.

Cả bốn trùng fingerprint input/output và 568 lựa chọn. Cặp phe thứ ba khớp fingerprint offer, cặp đồng đội khác fingerprint offer ở lượt đầu, chưa xác định nguyên nhân. Bằng chứng `python3 verify_pair.py`, pairs.json SHA256 `1417c2fecbb3b901d6df3b9e1060ab891a920fadb550b6f37a8ea89817bebb95`.

Lặp riêng allyretryskip.log vẫn có offer khác nhánh dùng, kết quả bỏ qua không đổi, không cộng vào bốn ca.

## P0 ngày 15/12 — truy vết theo request

Đọc lại 607 dòng TQS_PROFILE của hai log gốc trong `scratch/evidence/smartai-p0-profile-20261214`. Chạy `python3 classify.py` tại `scratch/evidence/smartai-update-20261215`. Chỉ số dưới đây là thứ tự quyết định sau GameStart trong từng log.

* match01, vị trí 9, 69, 188, 240 thuộc AskForUseActiveSkill. Không tìm thấy ActiveStrategy và mandatoryDashboard không trả lời được.
* match02, vị trí 24, 73, 108, 140, 181, 316, 333 thuộc AskForSkillInvoke. Policy trả nil và thiếu InvokeStrategy.
* Cả 11 có tra chiến thuật, không gọi nhóm liệt kê hay chọn. Log không giữ canonical ID. Không thể gán owner kỹ năng bằng cách ghép ván khác.

| 52 no_decision còn lại | Số | Liệt kê | Tra chiến thuật | Chọn hoặc xác nhận |
|---|---:|---|---|---|
| AskForUseCard thường | 30 | có | có | không |
| AskForUseCard cứu | 3 | có | không | không |
| AskForUseActiveSkill | 4 | có | không | không |
| AskForUseActiveSkill | 1 | có | có | không |
| AskForUseActiveSkill | 1 | có | có | có |
| AskForSkillInvoke | 13 | không | không | không |

Theo handleAskForSkillInvoke, 13 trường hợp không tra chiến thuật là nhánh HegemonyMarks hoặc HegemonyTrigger trả false. 39 trường hợp khác chỉ xác định đường gọi. Không suy ra thiếu bài hợp lệ, chủ động bỏ cứu hay lỗi AI từ số lần gọi. Cần ghi mã nhánh trả về ngay tại owner trong QA để phân biệt.

### PlayCard

Trong nhánh Quốc Chiến có selectSpecialUse và best_val dưới 25, chỉ định giá các lá có special_skills chứa recast khi có ít nhất hai ứng viên. Trước đó sortCards gọi getCardValue cho mọi lá enabled. Vẫn kiểm tra offer trực tiếp trong scene, xác nhận qua doOKButton và ưu tiên ID nhỏ khi bằng điểm. Thay đổi thuộc điều phối chung, không đổi đăng ký skill, luật hay pin. Xem [ledger](SMARTAI_P0_PLAYCARD_LEDGER.csv). flist chỉ đổi MD5 smart_ai.lua thành `c4b2c050d3d8c2e160008daa0e5f179a`. Regression PlayCard ranks thất bại trước sửa, sau sửa test:smart-ai 18/18, test:prompt4 5/5, test:bundle 4/4. Chưa chứng minh giảm P95/P99 bằng A/B ghép trạng thái.

### Các lần chạy cách ly

Thư mục `scratch/evidence/smartai-update-20261215` giữ run.py, natural-qa-init.lua và log đã lọc. Hai lần đầu không có GameOver, loại khỏi mẫu hoàn trận.

* first.log dừng ở Qianxi. SP pin ab42a3fbba1e15e424b942e29ac8e0157c7086fc, pkg/sp_re/skills/qianxi.lua:49 khớp bản staging, chỉ đưa màu hạn chế công khai vào @re__qianxi-turn. Bổ sung schema màu vào projector, hostLua và boardState. SHA256 projector mới ffdfdbe047d5daf9bda0c884ec6ff264fd2e8334927a2a8d6394f65653044bc8. Probe Lua 5.4 qua 47 nhóm gồm SetPlayerMark, Reconnect và Observe giả lập. store, card-wire-coverage và bundle qua 63/63. Chưa xác nhận tái hiện cùng mark trên native sau sửa.
* second.log dừng ở 128 yêu cầu. PreCardEffect huoshui.lua:73 gọi compareKingdomWith(data.to, player), util.lua:31 đọc kingdom trên nil. Cần xác nhận loại effect thiếu đích bằng probe riêng trước khi cân nhắc sửa luật upstream. Hai lượt có 3 AskForUseCard và 1 AskForSkillInvoke no_strategy ngoài danh sách canonical được phép ghi.
* third.log dừng tại card_wire_request.lua:373, đường gọi ld__bushi → askToYiji → distribution_select_skill trong staging room.lua:1241. Cần cô lập residued_list bằng fixture, giữ nguyên kiểm tra từ chối trường số chưa duyệt.

### Chi phí handler:update()

Mốc lũy kế 160 quyết định của third.log, chỉ đo handler PlayCard khi makeReply đang chạy. Đơn vị ms CPU os.clock gồm cả lời gọi con và chi phí probe, không cộng các hàng lồng nhau. Không dùng các mốc partial để tính phân vị toàn trận.

| Thao tác | Lần | Tổng ms | Max ms |
|---|---:|---:|---:|
| Chọn mục tiêu | 380 | 112,834 | 34,944 |
| Bỏ mục tiêu | 376 | 107,565 | 2,422 |
| Bật kỹ năng | 68 | 11,849 | 0,400 |
| Tắt kỹ năng | 68 | 93,973 | 5,754 |
| Chọn bài | 88 | 51,727 | 2,112 |
| Bỏ bài | 98 | 3,751 | 0,090 |
| Bên trong updateUnselectedTargets | 1231 | 245,142 | 34,887 |
| Bên trong updateUnselectedCards | 742 | 83,585 | 2,779 |
| Bên trong updateButtons | 1095 | 16,387 | 0,262 |

ReqUseCard:update chuyển Photo và CardItem sang ReqActiveSkill:update. Mỗi updateUnselectedTargets duyệt Photo chưa chọn, gọi targetValidity từng ghế rồi cập nhật trạng thái mục tiêu. Tắt skill tốn gần 8 lần bật trên cùng số lượt. Các cực đại gần nhau chưa chứng minh cùng request hay nguyên nhân GC. Bước tiếp theo là gắn số thứ tự quyết định với số lần targetValidity/cardValidity và đo riêng nhánh bỏ chọn. Không cache xuyên thay đổi selected_targets, pendings hoặc extra_data.

### fourth.log — GameOver tự nhiên, audit observer FAIL

Candidate native MD5 4a87df2eeee711b15a31994ec21d0781, ZIP c6aa30c4bc8ea914 khớp 125 tệp AI. 6 vòng, 24 lượt, 2 người thắng thống nhất trên cả ba kết nối. 248 yêu cầu, 155 accepted, 83 no_decision, 10 unsupported_command, không có no_strategy, invalid hay lỗi worker. Không ghi nhận Suchao/Chengliu. CPU user/sys 7,18/2,10 s, RSS đỉnh 148439040 byte. Cleanup PASS. Observer từ chối 20 lần (17 tại dòng 288, 3 tại dòng 37), client exit 1. Chưa xác định trường cụ thể hay có rò rỉ. Loại khỏi tập PASS và giữ nguyên audit.

243 mẫu có probe, wall P50/P95/P99 1,140/61,220/353,078 ms. 13/13 từ P95 là PlayCard. Ba mẫu dài nhất (58, 97, 127) đều accepted, lần lượt 676/360/446 lời gọi nhóm chọn và xác nhận, chiếm 338,862/289,282/290,509 ms CPU. Đối chiếu wall 415,408/355,666/353,078 ms. Toàn trận updateUnselectedTargets 5512 lần, 1454,856 ms CPU, updateUnselectedCards 3800 lần, 879,924 ms. Bỏ mục tiêu 859,426 ms và bỏ bài 605,057 ms. Chi phí tích lũy qua nhiều lần thử và hoàn tác là trọng tâm tiếp theo. Không cộng thời gian lồng nhau hay so trực tiếp với hai trận cũ khác input và mức đo.

## P0 ngày 15/12 — đo validity, vòng thử PlayCard và Card Wire

Hai ván 7 ghế tự kết thúc, 5 robot và 2 Trust, 3 kết nối thống nhất kết quả. Không ép GameOver. Native và ZIP khớp 125 tệp AI. Cả hai qua kiểm tra observer đang dùng trong từng ván, không traceback, 0 invalid, dọn tiến trình và cổng thành công. Không phát sinh Suchao/Chengliu. Dữ liệu tại `scratch/evidence/smartai-update-20261215`, xem `python3 summary.py fifth.log sixth.log`. Bộ đo QA trong natural-qa-init.lua ghi số thứ tự quyết định, số lần và micro giây CPU targetValidity, số lần và micro giây CPU cardValidity, micro giây wall. Loại 5 yêu cầu trước GameStart mỗi ván khỏi phân vị.

| Lượt | Vòng/lượt/người thắng | Yêu cầu / fallback / no_strategy | P50 / P95 / P99 wall (ms) | CPU user + sys (s) | RSS đỉnh (byte) |
|---|---|---|---|---|---|
| fifth, trước sửa | 9/32/1 | 413/134/6 | 1,078 / 30,680 / 63,621 | 7,32 + 2,73 | 149946368 |
| sixth, sau sửa | 8/42/3 | 452/153/3 | 1,407 / 80,223 / 1346,089 | 22,56 + 3,48 | 150896640 |

| Lượt | PlayCard | targetValidity lần / ms CPU | cardValidity lần / ms CPU | Observer kiểm di chuyển bài ẩn |
|---|---:|---:|---:|---:|
| fifth | 143 | 12300 / 793,641 | 2268 / 367,280 | 166 |
| sixth | 178 | 54379 / 11213,723 | 38329 / 1734,935 | 156 |

Năm quyết định chậm nhất của sixth (295, 296, 377, 237, 381) đều PlayCard, tổng wall 8407,586 ms. targetValidity 20254 lần, CPU 6460,250 ms. cardValidity 24537 lần, CPU 829,481 ms. Riêng 295 mất 1932,011 ms, 4670 và 6112 lần gọi tương ứng. Cả ván bỏ mục tiêu 3436 lần, 7285,346 ms CPU. Thời gian bao gồm hàm con và chi phí đo, không cộng các nhóm lồng nhau. Hai ván khác đầu vào nên chưa thể kết luận tăng hay giảm hiệu năng do patch. Tiếp tục tách getUsingCard, cardFeasible, targetFilter theo loại handler và thao tác chọn/bỏ, đối chứng cùng trạng thái trước khi cache.

### Thay đổi và kiểm chứng

- [Ledger](SMARTAI_P0_PLAYCARD_LEDGER.csv) ghi pin, blob và SHA256 của 3 tệp runtime. flist khớp. Không đổi owner, RNG hoặc pin. smart_ai.lua bỏ lần dọn trùng sau vòng so sánh, ngừng liệt kê khi hết budget và tránh sort 0–1 ứng viên. ActiveStrategy bỏ lệnh Photo bỏ chọn dư sau khi đệ quy đã trả về dashboard rỗng trong PlayCard Quốc Chiến. Lua 5.4 paired.lua so với active.before, 120 ca 1–4 đích có và không xét thứ tự, thứ tự kết quả và trạng thái cuối khớp, 6512 xuống 6164 thao tác. Chỉ là fixture.
- Huoshui bỏ qua PreCardEffect không có người chơi đích. Engine chấp nhận toCard khi to nil. huoshui-effect-source-probe.lua tái hiện nil trước sửa, qua 4 nhánh sau sửa.
- Bushi dùng distribution_select_skill qua askToYiji. Tái hiện lỗi card_wire_request.lua:373 trên bản cũ. Chỉ nhận residued_list theo đúng khóa chuỗi thập phân của tập đích, hạn mức nguyên 0–9999, giữ token bài. card-wire-request-projector-source-probe.lua PASS 50 ca. Không tổng quát hóa trường số.
- supplemental audit kiểm danh sách màu, chất, lựa chọn Sishiling và quota. Sau sixth bổ sung Yigui trueName hữu hạn và analepticRecover boolean. raw.py qua 14 fixture CBOR và hai đối chứng Yigui gây lỗi dòng 288/37 trên audit cũ, qua trên bản mới. Không thể định danh 20 packet cũ từ số dòng. Chưa quan sát lại các tình huống Huoshui, Bushi và Yigui cụ thể trong native. Phần Yigui cuối chỉ qua fixture và self-test.
- test:smart-ai 19/19, test:prompt4 5/5, test:bundle 4/4, card-wire-coverage và card-wire-raw-capture 11/11. fifth manifest 4a87df2eeee711b15a31994ec21d0781. sixth chạy candidate.py, manifest 2a0b15e0719924a55064ca547951a899, ZIP 63a7133aec32a890. Không dùng run.py cũ cho candidate vì thiếu overlay Huoshui và request. 9 no_strategy mới thuộc AskForSkillInvoke, chưa xác định ID. M3a.4 đang thực hiện.

## P0 ngày 15/12 — chi phí lọc mục tiêu khi bỏ chọn

Bộ đo QA tại `scratch/evidence/smartai-update-20261215`. Chạy `python3 analyze-deep.py seventh.log eighth.log` và `python3 summary.py seventh.log eighth.log` trong thư mục này. deep.py tạo natural-qa-init.lua từ validity.lua. Chỉ đo bên trong targetValidity/cardValidity của handler PlayCard trong makeReply. Phân loại theo thao tác, loại skill và thứ tự quyết định, không lưu ID bài hay người chơi. Đo os.clock bao gồm lời gọi con và ảnh hưởng của probe. targetFilter được bọc trên skill đã đăng ký tại GameStart. Không suy ra thời gian các hàm ngoài phạm vi đó.

| Ván | Vòng / lượt / người thắng | Yêu cầu / mẫu đo | Fallback / no_strategy | P50 / P95 / P99 wall ms | CPU user + sys s | RSS đỉnh byte |
|---|---|---|---|---|---|---|
| seventh trước sửa | 4/22/3 | 239/234 | 65/2 | 0,909 / 29,761 / 60,694 | 4,40 + 1,79 | 147521536 |
| eighth sau sửa | 3/16/2 | 254/249 | 97/3 | 0,858 / 37,287 / 159,015 | 5,10 + 1,69 | 147783680 |

Cả hai dùng candidate.py với audit mới, qua GameOver tự nhiên, observer, shutdown và cleanup. 0 invalid, 0 lỗi worker. Observer kiểm 73 và 76 di chuyển bài ẩn. Không có Suchao hay Chengliu. Chưa chứng minh từng packet Yigui có xuất hiện. Cả 5 no_strategy là AskForSkillInvoke ngoài allowlist ID. ZIP khớp 125 file AI mỗi ván. Manifest/ZIP lần lượt 2a0b15e0719924a55064ca547951a899 / 63a7133aec32a890 và 0c2b86abf8462f53ceae0ee949fd9acf / 4b1eb80b0abb61c1.

| Ván | PlayCard | getUsingCard lần / ms CPU | cardFeasible lần | targetFilter lần / ms CPU | Trong đó bỏ mục tiêu bài thật lần / ms CPU |
|---|---:|---:|---:|---:|---:|
| seventh | 79 | 318 / 0,441 | 0 | 5807 / 531,580 | 1974 / 209,343 |
| eighth | 71 | 228 / 0,348 | 0 | 9389 / 1230,398 | 3802 / 690,174 |

Quyết định 109 ván eighth được chấp nhận, wall 345,113 ms. CPU targetFilter 306,560 ms gồm 197,030 khi bỏ mục tiêu, 81,220 khi chọn mục tiêu, 22,933 khi chọn bài và 5,377 trong cardValidity ngoài update. Chưa tái hiện đuôi trên một giây của sixth. Fixture PlayCard rechecks chạy các phương thức handler thật với skill và người chơi giả lập, 7 lần viewAs, 5 lần kiểm tra cấm sử dụng trong cardFeasible và 4 lần chạy bộ lọc của lá bài. Không gộp với native.

### Đối chứng thay đổi khóa tổ hợp

ActiveStrategy.searchTargetSelections dùng ID số cho một mục tiêu và nối ID ứng viên vào bản sao danh sách ID cho nhiều mục tiêu. Khóa rỗng và khóa nhiều đích vẫn là chuỗi. Không lưu kết quả hợp lệ và không sửa danh sách mục tiêu khi tạo khóa. Helper chung cũng được các caller ngoài PlayCard sử dụng. [Ledger](SMARTAI_P0_PLAYCARD_LEDGER.csv) giữ pin và hash. flist đã kiểm MD5. Không đổi luật, owner, RNG hay pin.

Lua 5.4 benchmark.lua so prekey.lua với runtime/packages/freekill-core/ltk/server/ai/strategies/active.lua. 120/120 fixture khớp thứ tự và trạng thái cuối, cùng 6164 thao tác. 5 lần đo 600 lượt tìm kiếm giả lập mỗi bên, trước 50/52/51/50/55 ms, sau 40/40/39/38/39 ms. Trung vị 51 xuống 39 ms. Không quy thành mức giảm latency native vì các ván khác đầu vào. test:smart-ai 20/20, test:prompt4 5/5, test:bundle 4/4, git diff --check PASS. Bước tiếp theo tách chi phí targetFilter theo số mục tiêu đã chọn và điều kiện khoảng cách, cấm chọn, giới hạn mục tiêu. Đối chứng cùng trạng thái trước khi thay đổi vòng hoàn tác.

## 15/12 — targetFilter và hoàn tác một mục tiêu

Trong scratch/evidence/smartai-update-20261215, ninth.log dùng candidate.py trước sửa, tenth.log dùng undo.py với overlay use_card.lua. Cả hai GameOver tự nhiên, observer PASS, 0 invalid, 0 lỗi worker, dọn sạch. ZIP sau sửa 01e501e1c3fbbe52, MD5 native c86794613348db2aee754d55f3acafa4. 125 tệp AI khớp. Không ghi nhận Suchao hoặc Chengliu.

| Ván | Request / PlayCard / fallback | P50 / P95 / P99 wall ms | CPU user + sys s | RSS byte |
|---|---|---|---|---|
| ninth | 354 / 119 / 131 | 0,918 / 61,122 / 125,026 | 7,73 + 2,53 | 149880832 |
| tenth | 190 / 71 / 57 | 1,134 / 73,436 / 170,020 | 5,23 + 1,68 | 149176320 |

Chạy python3 filters.py ninth.log tenth.log và python3 classify-heavy.py ninth.log tenth.log. CPU ms bao gồm probe và hàm con, không cộng chồng khoảng cách với tầm đánh.

| Ván | targetFilter | Khi bỏ chọn | distanceTo | inMyAttackRange | isProhibited | getMaxTargetNum |
|---|---:|---:|---:|---:|---:|---:|
| ninth | 1420,424 | 605,303 | 1115,083 | 611,553 | 30,279 | 22,976 |
| tenth | 572,106 | 297,980 | 218,273 | 178,612 | 192,832 | 17,752 |

Phân nhóm thăm dò từ 50 ms wall. Ưu tiên nhóm đầu tiên có CPU vượt nửa wall theo thứ tự bỏ chọn, targetFilter, cardValidity, targetValidity, mô phỏng, chọn/xác nhận. Trong 40/190 PlayCard đạt ngưỡng có 12 targetFilter, 4 targetValidity, 23 chọn/xác nhận, 1 hỗn hợp. Đây là nhóm lồng nhau, chưa xác định nguyên nhân cuối cho nhóm rộng. cardFeasible ghi nhận 156,574 và 208,458 ms CPU trong phạm vi đo. Không so hiệu quả bản sửa bằng hai trận khác input.

[Ledger](SMARTAI_P0_PLAYCARD_LEDGER.csv) ghi ngoại lệ handler dùng chung ReqUseCard. Khi bỏ đúng đích duy nhất của bài thật, giữ card:getSkill và làm mới trạng thái nút cùng mục tiêu, bỏ table.filter tạo danh sách rỗng. Không thay luồng skill hay nhiều đích. Lua 5.4 deploy/freekill-native/qa/playcard-undo-paired.lua với preundo.lua và runtime/packages/freekill-core/ltk/core/request_type/use_card.lua so 140 trạng thái tổng hợp cùng đầu vào, trace và kết quả khớp. Năm lượt xen kẽ 20000 lần bỏ đích, trung vị CPU 33930 xuống 30326 µs. Scene và skill giả lập, chưa phải native replay. test:smart-ai 20/20, test:prompt4 5/5, test:bundle 4/4. Tiếp tục đo phần chọn/xác nhận ngoài validity và đối chứng makeReply cùng snapshot.

## 15/12 — phân tích 23 PlayCard và A/B makeReply native

Trong scratch/evidence/smartai-update-20261215 chạy python3 detail23.py ninth.log tenth.log. 14 + 9 quyết định thuộc nhóm chọn/xác nhận có tổng wall 1600,001 ms, CPU chọn/xác nhận 1064,133 ms. 23 có getUsingCard (88,768 ms), 22 có cardFeasible (184,412 ms), ngoại lệ ninth số 52. targetValidity 598,559 ms, cardValidity 202,914 ms. Các phép đo lồng nhau, không trừ trực tiếp để suy ra phần chưa giải thích. Log cũ không có CPU từng thao tác UI cho từng request.

eleventh.log trước sửa thêm đo trạng thái trong targetFilter. 517 yêu cầu, 0 invalid, GameOver 3 người thắng, P50/95/99 1,195/50,926/98,613 ms. Loại khỏi tập PASS vì observer từ chối hai SetPlayerMark ở dòng 312, thiếu định danh schema. Không nới auditor. Trong 161 PlayCard, distanceTo 10411 lần 1488,540 ms CPU, inMyAttackRange 713,274 ms. isRemoved 121728 lần 461,124 ms trong phạm vi targetFilter, không xác định mọi lời gọi đều từ distanceTo. isProhibited 5577 lần 42,959 ms, callback status_isProhibited 11102 lần 25,565 ms. Không có mẫu getFixed/getCorrect trong phạm vi đo. Probe có overhead. updateUnselectedTargets 1638,458 ms, selectTarget 1371,537 ms, tắt skill 464,299 ms.

[Ledger](SMARTAI_P0_PLAYCARD_LEDGER.csv) ghi RoomScene dùng chung. Bỏ qua cập nhật CardItem và Photo đã selected=false, vẫn xử lý nil, true và giữ phần tử ngoại lệ. Không cache legality hay đổi pin. SmartAI 21/21, Prompt4 5/5, bundle 4/4. Candidate MD5 fd055c1a25ef601e2780043424fe392a, ZIP 90dc4ae74a57e7c9.

A/B bounded qua ab.py old1/new1 rồi new2/old2, variant.py old3/new3. python3 check-paired.py 1 2 3 PASS. Cố định seed, ghế, roster, tay bài theo draw pile đã sắp và kiểm fingerprint ngữ nghĩa gồm tên, chất, màu, số. Gọi player.ai:makeReply() thật trong pha Play. So fingerprint đầu vào và bài, subcards, thứ tự ghế đích. Đây là fingerprint hữu hạn, không chứng minh mọi trường nội bộ giống nhau. 6 lane đều được chấp nhận, 0 invalid, cleanup PASS. GameOver do fixture, không tính full-match. Cặp 1 và 2 cùng snapshot, số update CardItem/Photo 3036 xuống 2648, CPU µs 29590→30476 và 30448→30183. Cặp 3 snapshot khác, 572 xuống 474, 19042→19089. Chưa chứng minh giảm CPU. Chưa có full-match sau sửa.
