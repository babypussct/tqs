# SmartAI Quốc Chiến — ván tự nhiên và hiệu năng ngày 14/12/2026

**Hai ván cuối hoàn thành theo luật, 401 yêu cầu, 0 phản hồi không hợp lệ và 0 lỗi worker. M3a.4 đang thực hiện.** Cả ba ván có kết quả tự nhiên đều không ghi nhận hiệu ứng Suchao hoặc Chengliu. Chưa có căn cứ về tỷ lệ thắng của phe từ các ván này.

## Hai ván dùng cùng bản sửa Card Wire

| Lần chạy | Vòng / lượt kết thúc | Người thắng | Yêu cầu | Chấp nhận | Dự phòng | Mẫu sau GameStart | Di chuyển bài ẩn đã kiểm ở observer |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| candidate03, bản mới | 4 / 18 | 2 | 219 | 144 | 75 | 214 | 90 |
| control02, đối chứng | 2 / 13 | 2 | 182 | 119 | 63 | 177 | 57 |

Mỗi ván có 5 yêu cầu trước điểm bắt đầu đo. Cả hai đều có 0 invalid, 0 lỗi worker, 0 Broken pipe trước và sau GameOver, native exit 0 và dọn sạch cổng. Trong 138 lần dự phòng, 137 là `no_decision`, 1 là `no_strategy` thuộc AskForUseCard ở bản mới. Riêng AskForUseCard có 50/60 lần dự phòng ở bản mới và 36/45 ở đối chứng. Cần tách trường hợp chủ động bỏ qua hoặc không có lựa chọn khỏi trường hợp thiếu chiến thuật trước khi sửa AI.

| Lần chạy | Thời gian thực P50 / P95 / P99 (ms) | CPU P50 / P95 / P99 (ms) | Tối đa thực (ms) | Tổng CPU makeReply (s) |
| --- | --- | --- | ---: | ---: |
| candidate03 | 1,303 / 50,936 / 104,639 | 1,227 / 50,638 / 104,160 | 164,384 | 2,017 |
| control02 | 0,595 / 66,650 / 168,111 | 0,526 / 63,767 / 167,227 | 177,073 | 1,663 |

| Lần chạy | Native thực (s) | CPU user / system (s) | CPU trung bình quy về một lõi | RSS đỉnh (MiB) |
| --- | ---: | ---: | ---: | ---: |
| candidate03 | 163,30 | 4,64 / 1,48 | 3,75% | 144,42 |
| control02 | 123,96 | 3,72 / 1,14 | 3,92% | 139,80 |

Bản mới có trung vị cao hơn, P95 và P99 thấp hơn. P99 chỉ dựa vào mẫu lớn thứ ba ở bản mới và thứ hai ở đối chứng. Chưa đủ để xác nhận tăng tốc hay thoái hóa. Hai manifest 5.679 mục chỉ khác module Suchao. Cổng G4/G5 có thêm bằng chứng, chưa xác nhận độ ổn định dài hạn hoặc tương đương trên cùng đầu vào.

**Ván chẩn đoán candidate02 được tách riêng.** 9 vòng, 40 lượt, 2 người thắng, 439 yêu cầu, 0 invalid, 200 dự phòng (162 no_decision, 3 no_strategy, 35 unsupported_command thuộc EmptyRequest dùng cho animDelay). Có 434 mẫu, P50/P95/P99 thực 0,432 / 19,936 / 60,946 ms, CPU 0,404 / 19,794 / 60,717 ms. Native 264,46 giây, CPU 4,86 + 1,86 giây, RSS đỉnh 135,78 MiB. Kiểm observer qua 130 lần di chuyển bài ẩn. Không gộp các mẫu này vào hai ván cuối.

## Phương pháp

Chạy từng phòng `new_heg_mode` trên native macOS ARM64 qua loopback. Mỗi ván dùng DB mới, 5 robot, 2 người chơi QA chuyển sang Trust, 1 người quan sát và Card Wire v1. Để engine chọn tướng, chia bài, điều phối lượt và kết thúc trận. Giữ nguyên độ trễ trình diễn. Không cài tay bài, ép phản hồi, gọi GameOver hoặc đổi luật trong các ván tự nhiên. Hạn 1.440 giây chỉ dừng phép thử khi quá giờ.

- Yêu cầu đúng một GameOver cho từng kết nối với tập người thắng giống nhau, duy nhất và không rỗng. Tại GameFinished kiểm tập người thắng trùng toàn bộ người còn sống và không đầu hàng. Đã so trực tiếp `hegemony_rule.lua` và phần `winner_getter` tại pin Hegemony `e8d93acd34a357f96b0105aef7d661708c211626`. Đây là quan sát engine theo pin, chưa phải bộ kiểm luật độc lập cho mọi tình huống.
- Đo từng lời gọi `SmartAI.makeReply` kể từ GameStart. Tách số yêu cầu trước GameStart khỏi mẫu đo. CPU dùng `os.clock()` của tiến trình Lua, thời gian trôi qua dùng `socket.gettime()`, không gồm chờ trình diễn sau lời đáp. Phân vị theo thứ hạng làm tròn lên. Đối chiếu từng mẫu với tổng theo lệnh và tính lại phân vị bằng Python. Ghi riêng CPU user/system, thời gian thực và RSS đỉnh do `/usr/bin/time -l` báo cho lệnh native. Các số này gồm khởi động và tắt, không tách riêng bộ nhớ AI hay đo tổng RSS đồng thời của mọi tiến trình.
- Bản đối chứng dùng Suchao trước thay đổi cách chấm điểm, SHA256 `0573a262a34adc5bc49ed40295db3399f8974809cabc8eb62f063cf69945c3f1`. Bản mới dùng `37cba73b1e1e7a46e20b244ef5ebd54dc858b1b96c44662b84c5734e7023444a`. Các ván ngẫu nhiên khác nhau về diễn biến và cơ cấu lệnh. So sánh mô tả từng ván, không suy ra chênh lệch do thuật toán, tỷ lệ thắng hoặc tương đương hiệu năng.
- Kiểm quan sát viên trên các gói thực nhận, gồm snapshot khi vào, bài ẩn khi di chuyển và kết quả. Không suy rộng sang reconnect thật, shuffle hoặc kênh chưa gặp. Kiểm thử Lua mô phỏng được ghi riêng.

## Lỗi trong đợt chạy và cách xử lý

| Lần chạy | Kết quả | Xử lý |
| --- | --- | --- |
| candidate01 | Dừng sau 2 lượt hoàn tất, Card Wire từ chối bảng của Jiaohua | Kiểm 1–3 loại bài khác nhau trong basic, trick, equip và reset 0. Chỉ chủ kỹ năng nhận lịch sử chọn loại vì bài nhận úp. |
| candidate02 | Kết thúc tự nhiên, cả ba kết nối thống nhất. Kiểm vòng đời thất bại vì 4 Broken pipe | Client cũ hủy socket ngay sau GameOver. Bản chạy sau chờ thông báo cuối, hoàn thành ghi trước khi đóng. Log đầu không đủ mốc thời gian để quy nguyên nhân cả 4 lỗi. |
| control01 | Dừng sau 1 lượt hoàn tất, Card Wire từ chối bảng của Jinghe | Server cấp kỹ năng qua `handleAddLoseSkills` và dùng bảng để thu hồi ở TurnStart/BuryVictim. Chiếu 0 cho mọi kết nối, giữ nguyên bảng phía server. |

Cả hai lỗi bảng đều tái hiện được bằng probe trước khi sửa. Kiểm sau sửa gồm SetPlayerMark, Reconnect và Observe. Không mở quyền gửi bảng bất kỳ. Các lần dừng trước GameOver được lưu riêng, không tính vào mẫu hoàn trận.

## Nguồn và cách kiểm lại

Thư mục cục bộ `scratch/evidence/smartai-fullmatch-20261214/` giữ runner và log đã lọc. Mỗi tên lần chạy ứng với một thư mục manifest và tệp cùng tên đuôi .log. Dùng `python3 summarize.py <tên-lần-chạy>` trong thư mục này để kiểm lại số liệu từng ván đã kết thúc. Giữ tên mới khi chạy lại để không ghi đè bằng chứng.

- Binary SHA256 `6432e4d7a05067ecf885c3d58c63f4f8bc8916c8ef92126a54b05ecd65b5cb0e`. Nền native M3a.2 đóng băng, cộng mã AI M3a.4, thay đổi chiến thuật Zaoyun, Suchao theo từng bản và bản chiếu Card Wire tương ứng. Đối chiếu 5.679 mục manifest theo chuẩn xuống dòng của native, trong đó 11 tệp CRLF. Bản native mới có thêm 32 mục và khác 97 hash so với runtime trong working tree. Không xác nhận toàn bộ hai cây giống nhau.
- Gói gateway local từ working tree có 5.414 tệp, bundleHash `9ab2ed7ef1546f45`, 125/125 tệp AI khớp byte, không có gói QA. Gói native có 5.429 tệp và có projector, khác với gói working tree. Không có kiểm chứng production.
- Các tệp sửa thuộc `deploy/freekill-native/qa/card-wire-projection.lua`, `card-wire-projection-source-probe.lua` cùng thư mục và `scripts/upstream-first-card-wire-projection-guard.mjs`. Pin Mobile `dcd523cc887e5bd010b26b7450486ab26f54d5ac` và Hegemony giữ nguyên. Không đổi handler AI hay runtime/flist.txt.

## Kiểm lại hai lỗi Card Wire

- `mobile__jiaohua` có producer SHA256 `57647764360998160ba78cc969f892a5c8d67ccfabcf267ebe0564babf49893a`. Native bounded 8 yêu cầu, AI thực dùng kỹ năng 3 lần trong 2 pha, người nhận tăng 1 bài mỗi lần, server phát 4 cập nhật gồm lần reset. Không ép câu trả lời AI.
- `ty_heg__jinghe` có producer SHA256 `2271650f0a6eff3ac963c21bbbd7b2c5aaec9060691ff91c351e0b8cc9056685`. Native bounded 7 yêu cầu, 1 lần sử dụng, 1 kỹ năng được cấp thật. Bảng thu hồi vẫn có trên server. Chưa chạy đến lượt sau để xác minh thu hồi thực tế.
- Cả hai ca dùng đúng manifest candidate03, 0 invalid và 0 lỗi worker. Hai ca có GameOver do fixture, không tính vào ván tự nhiên. Kiểm quyền xem từng loại mark mới bằng source probe, không coi lượt native có kích hoạt kỹ năng là kiểm đủ mọi đối tượng nhận gói.
- Projector trong bản sao M3a.2 có SHA256 `ae5f80052ceb9200c54faf9d0c569b108bd48a2cd6b7f7fa95b14a72a6523f77`, sau Jiaohua là `58aba4a5764e45a8a4027541f8696a97815b931414b5110e238f562085ddd358`, sau Jinghe là `10db9a97b149d69028bb526205142bf68ec2c1bfec80ec313b74b831f701649e`. Guard --apply/--check trên bản sao riêng đạt, chỉ projector thay đổi so với core đầu vào. Bản cuối có native manifest MD5 `1081e0b537335e3a8734b180acd38ad1`, bundleHash `586c3e062ba6e7c0`. Đối chứng có MD5 `c0aa809e1d13f644abe3811f51f8fd88`, bundleHash `bd0e7b05bafac9ef`.
- Kiểm tại chỗ đạt 11/11 test chọn lọc trong `upstream-first-source.test.mjs` gồm probe 47 ca, 3/3 `card-wire-native-source.test.mjs`, 17/17 SmartAI, 5/5 Prompt4 và 4/4 bundle. Bộ giải mã GameOver qua 12/12 ca tổng hợp. Không tính trùng probe vào tổng test.

## Chiến thuật và bằng chứng

[Phân tích Suchao 1 HP](SMARTAI_TACTICAL_SUCHAO.md) tách riêng 4 ca có kiểm soát với 72 yêu cầu. Bản mới bảo toàn thêm 1 HP và 1 lá cho người dùng, phe mục tiêu cũng giữ thêm 1 lá. Cần so với phương án không dùng kỹ năng trước khi kết luận lợi ích cho phe.

Để tái kiểm số liệu từ log đã lọc, chạy `python3 report.py candidate02 candidate03 control02` trong thư mục bằng chứng. Tệp `report.json` có SHA256 `c5110e944ef745f235885244401696b0f637eb45afc347943da2d44f12ecaf58`. Các lần chẩn đoán dùng client cũ, hai ván cuối dùng `drain.mjs`. Cả hai dùng cùng `natural-qa-init.lua` để đo thời gian. Đã kiểm lại TCP 19681/9000 và UDP 19681 trống, không còn thư mục chạy tạm.
