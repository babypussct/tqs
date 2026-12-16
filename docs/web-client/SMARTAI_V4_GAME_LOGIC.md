# SmartAI V4 · Quốc Chiến

Nền afac49ec, mode new_heg_mode. [Ledger](SMARTAI_V4_LOGIC_LEDGER.csv) ghi 22 đường dẫn, owner, yêu cầu, blob pin và hash trước/sau. Dùng tiếp registry và addAI của V3. Không thay luật tướng hay pin. Các trọng số là ước lượng để chọn giữa các nước hợp lệ. Chỉ engine quyết định kết quả thực tế.

| Mục | Logic được tích hợp hoặc kế thừa | Biên áp dụng |
|---|---|---|
| 01 | attack_setup, knowledge xét Né, Long Đảm, Khuynh Quốc, Khán Phá và nguy cơ Vô Giải | Dữ liệu đã biết và số bài, không đoán ID |
| 02 | shared/retaliation tính giá Trí Ngu, Cương Liệt, Di Kế, Tiết Mệnh và Phản Quỹ, kế thừa Gian Hùng từ horizon | Chỉ kỹ năng công khai, chi phí dự kiến |
| 03 | logic tính phản kích sau giảm HP, riêng từng đích truyền xích và sau xử lý giáp | Ước lượng Thiên Hương ở phía tấn công. Các kỹ năng chuyển khác chưa bao phủ hết |
| 04 | play_card tạo kế hoạch mới mỗi PlayCard, xét Kỳ Tập điểm thấp cho Sát điểm cao | Mỗi lần chỉ trả một quyết định |
| 05 | hegemony_view_as giữ tài nguyên cứu, thủ và giá trị trang bị khi chuyển hóa | Chính sách riêng cho Quốc Sắc, Kỳ Tập, Đoạn Lương |
| 06 | turn_planner nhận thêm Võ Thánh, Long Đảm từ Xuanhuo, trừ vật liệu liên hoàn và phá giáp | Lựa chọn phụ và interaction phức tạp vẫn do handler gốc thực hiện nguyên bước |
| 07 | weapon_tactics loại vật liệu Sát ảo và ID lặp khỏi chi phí Quán Thạch, Tam Tiêm | Dùng tiếp 44 hồ sơ trang bị V3 |
| 08 | horizon phân biệt Đào, Tửu, Cấp Cứu khi xét bài mình, Hoàn Sát và người bị loại tạm thời | Mức cứu dự kiến không bảo đảm được cứu |
| 09 | board_policy cân nhắc tiếp tục ẩn lúc khỏe, chưa bị đe dọa và không có lợi ích lộ | Chỉ hủy khi có lựa chọn |
| 10 | faction_inference giữ tối đa 64 hành động công khai, đặt lại khi đổi người hoặc phòng | Hành vi chưa xác nhận không đổi quan hệ luật |
| 11 | board_policy giảm lợi ích dọn đường nếu đồng đội sắp phán xét Lạc | Giữ thứ tự ghế và kiểm tra úp mặt |
| 12 | responses lần theo chuỗi Vô Giải, tránh vòng lặp và giữ lá cuối với công cụ đơn mục tiêu giá trị thấp | Giữ phân nhánh Vô Giải phe |
| 13 | board_policy, discard_skill bảo vệ bài cứu, Né, Khán Phá, xem áp lực và nhu cầu đồng đội | Chỉ sắp xếp bài được phép bỏ |
| 14 | horizon ước lượng thưởng theo phe công khai, phe độc lập, thưởng thêm và phạt giết bạn | Không gọi reward_punish, không suy phe ẩn |
| 15 | horizon ưu tiên mục tiêu trống tay có thể kết liễu, xét cứu viện | Không thay đổi giới hạn xuất bài |
| 16 | faction_inference tính thêm úp mặt, Lạc và tái sử dụng điều kiện tàn cuộc horizon | Không tự xử thắng |
| 17 | skills/alliance giảm nguy cơ cấp Sát sét cho người có thể đánh đồng đội 1 HP | Dùng chính sách Hợp Tung hiện tại với chín tên bài |
| 18 | general_pair bổ sung Kỳ Sách, Trí Ngu và phối hợp Di Kế, Gian Hùng | Chỉ xét cặp được mời, đúng vị trí |
| 19 | 399 kỹ năng có vai trò, chính sách chọn cặp, thời điểm dùng và chi phí. Kiểm tra phản hồi đúng/sai theo nhóm cho 540 điểm gọi | Dùng chung tình huống kiểm tra theo loại yêu cầu, không mô phỏng riêng 540 sự kiện |
| 20 | 233 tướng, 13.086 cặp có thứ tự, 44 phối hợp cụ thể, ma trận điểm 399 × 82 | Phân biệt chủ và phó, giữ điều kiện của engine. Điểm ước lượng không đo tỷ lệ thắng |
| 21 | Trừ lá đã tiêu, không dùng trùng nguyên liệu và không tính hai lần lá trả phí | Chỉ với vật liệu đã mô hình hóa |
| 22 | knowledge ràng buộc bộ nhớ với tracker, chồng bỏ, số bài của mình, danh mục, phòng và ghế | makeReply tạo bộ nhớ mới, không phục hồi bài ẩn |
| 23 | Dùng chung điểm Sát cơ sở, lựa chọn giáp trong cùng kế hoạch | Không giữ dự đoán qua lần yêu cầu sau |
| 24 | Kiểm tra ledger V3 và V4, hồi quy Lua, bản dịch, trạng thái bàn, privacy | Không bao gồm thử nghiệm trận thực tế |

## Trí Ngu

Kỹ năng ld__zhiyu so màu toàn bộ tay sau khi rút. Nguồn còn sống có bài phải bỏ đúng một lá hợp lệ trên tay khi cùng màu. Khi chỉ có một lá hợp lệ, engine tự bỏ. Không cưỡng ép bỏ trang bị hay bài bị cấm.

Room:askToDiscard có thể nhận bảng trả lời chứa danh sách rỗng, sai số lượng hoặc sai ID. Bổ sung kiểm tra tại biên chung cho yêu cầu bắt buộc đúng một lá, không gồm trang bị và không phải chỉ hỏi lựa chọn. Dùng lại nhánh chọn thay của engine. Đây là đường lỗi tìm được từ mã, chưa xác định là nguyên nhân ván người chơi phản ánh.

Fixture smart-ai-response gọi effect thực, askToDiscard, bộ chọn SmartAI, throwCard và CardManager.applyMoveInfo. Fixture dùng moveCards, bước dịch dữ liệu và MoveCards:main thật, thay bộ lập lịch bằng lời gọi đồng bộ. Kiểm tra BeforeCardsMove, thông báo di chuyển từ tay vào chồng bỏ, callback của từng tracker và AfterCardsMove. Các trigger khác, truyền mạng và bên nhận tracker được mô phỏng. store.test kiểm tra cập nhật handcardNum lặp không bị trừ hai lần. Không giả định hiển thị thực tế từ hai phép kiểm riêng lẻ.

## Bảo trì

Chạy python3 game/web/scripts/check-smart-ai-v3.py tại root để kiểm kê hai phiên bản. Với gói Card Wire phải ghép riêng thay đổi askToDiscard vào room.lua V3 đang có sender. Không chép đè room.lua hoặc flist local. Hoàn nguyên bằng cách gỡ đúng delta trên cùng nền, đối chiếu hash và tái tạo manifest. Không dùng ledger V3 để đóng gói V4.

## Thiên Hương khi AI chủ động tấn công

Đối chiếu hegemony/pkg/standard/skills/tianxiang.lua và hongyan.lua. Phía Tiểu Kiều giữ module hs__tianxiang để chọn bài, đích và nhánh thực tế. Phía tấn công dùng shared/retaliation.redirectRisk để giảm điểm kỳ vọng của đòn có lợi, gồm cả phần lan truyền. Đếm chất cơ đã biết, thêm bích khi Hồng Nhan công khai. Bài chưa biết dùng tỷ lệ giả định 1/4 hoặc 1/2 mỗi lá. Bỏ qua khi cả hai lựa chọn đã dùng. Xét mất HP xuyên giáp và sát thương có bù bài trên các đích cùng phe có thể bị chuyển.

Mỗi lựa chọn hợp lệ được tính trên bản sao trạng thái ngay trước đòn đánh. Nhánh mất HP dùng loseHp, nhánh sát thương dùng damage thường một điểm và xét bù bài nếu sống. Chọn nhánh bất lợi nhất cho bên đánh trong các đích gồm AI và đồng đội công khai. Trọng số chuyển bằng 80% xác suất có nguyên liệu ước tính. Horizon.finish tính trên bàn chính và tối đa bảy nhánh phụ. Đòn sau tiếp tục trên từng nhánh còn sống, có ghi nhận lựa chọn Thiên Hương đã tiêu. Giới hạn này tránh mở thêm nhánh vô hạn.

V4-06 kiểm tra ID nguyên liệu và ID lựa chọn phụ trong hai tập riêng khi replay. Từ chối lặp trong cùng bước, giữ khả năng chọn hai đối tượng khác ID có cùng nội dung. Kiểm thử thêm hai phản hồi lặp buộc tìm lại đáp án hợp lệ.

## Quân Lệnh và chuỗi kỹ năng

Nguồn luật gồm hegemony/utilevent/core/command.lua, events/command.lua, pkg/gamemodes/skills/command_skill.lua và các kỹ năng phát lệnh. hegemony_trigger chuyển do_command qua board_policy.command, dùng event Command hiện hành. Lệnh bắt buộc được Room trả trực tiếp nếu chỉ có một lựa chọn. Khi có Cancel, bot so điểm thực hiện và từ chối.

| Lệnh | Giá trị thực hiện |
|---|---|
| 1 | Mô phỏng một sát thương từ người chấp hành, tránh gây tử thương cho đồng đội. Mục tiêu đã chết khác với thiếu dữ liệu mục tiêu |
| 2 | Rút một, giá chuyển tối đa hai lá theo phe và lượng bài còn lại |
| 3 | Mất một HP trước thưởng. Tránh mất HP cuối |
| 4 | Khóa bài tay và kỹ năng trong lượt, xét số bài, lượt hiện tại và trạng thái đã khóa |
| 5 | Xét hướng lật và cấm hồi, trừ phần hồi của Tướng Lược |
| 6 | Tính tổn thất riêng tay và trang bị, bỏ qua bài cấm bỏ. Dùng cùng hàm định giá khi chọn qua #command6-select |

Tướng Lược thưởng cho người còn sống trong succeed_list kể cả khi không còn sát thương. Hai bản ld__duwu và nos_heg__duwu tính sát thương lên người từ chối và bài người phát lệnh rút. heg__xiejian dùng chi phí ước lượng cho lệnh thay thế bí mật. m_heg__xingshi và forced_list tôn trọng bắt buộc. Không thay luật, không đọc lệnh dự phòng. Với nos_heg__duwu, ước lượng thêm nguy cơ người phát mất HP nếu người nhận còn 1 HP, không có giáp và có Đào hoặc Tửu. Không giả định biết bài cứu của người khác.

Các owner hiện hữu phụ trách giữ nguyên liệu Quỷ Đạo, Lôi Kích, Cấp Cứu, Thiên Hương, Quốc Sắc và Liên Hoàn. shared/retrial nhận đúng #eight_diagram_skill và hs__hongyan. hegemony_trigger xét sát thương sét khi chọn đích Lôi Kích. general_pair thêm Quỷ Tài với Lạc Thần, Truân Điền, Thiên Đố. shared/resource_cost tính mất bài ngoài lượt và Không Thành. play_card chỉ cộng Tập Trí cho công cụ thường không chuyển hóa có giá trị dương.


## V4-19 và V4-20 · Phối hợp chủ–phó

[Danh sách kỹ năng và vai trò](SMARTAI_V4_SKILL_ROLES.csv) nối từng mã với nguồn luật và các cặp có trọng số riêng. Cột owner và request_rows kế thừa kiểm kê M0, kể cả các ghi chú chưa xác định ở thời điểm đó. Vai trò chỉ phục vụ chấm điểm. Quyền dùng kỹ năng và tính hợp lệ của nước đi tiếp tục do engine, addAI và các module hiện có quyết định.

- general_pair dùng 15 nhóm, loại kỹ năng trùng, kiểm tra vị trí và cộng điểm bổ trợ có giới hạn. Bỏ chín tổ hợp không xuất hiện trong bất kỳ cặp hợp lệ nào ở pin này. Chỉ tính kết hợp riêng khi hai kỹ năng thuộc hai vị trí khác nhau.
- board_policy dựng lại tập kỹ năng hiệu lực của chính bot cho mỗi yêu cầu. Dùng thông tin tướng của chính mình do lựa chọn lật tướng cung cấp. play_card điều chỉnh tối đa 35 điểm cho ứng viên đã có lợi. Không thay đổi quyết định bị từ chối. hegemony_trigger phân thứ tự khi chưa có ưu tiên chuyên biệt.
- active_profiles và shared/active_damage tính chi phí cứu mạng, mất trang bị, hỗ trợ đồng đội, đấu điểm và liên hoàn khi còn lá gây sát thương nguyên tố. tiandu nhường lá đen cho Lạc Thần và cân nhắc giữ lá phán xét cho điền đầu tiên của Truân Điền. Ưng Dương dùng điểm đã công khai khi quyết định tăng ba điểm.
- Đính chính phạm vi Quân Lệnh của báo cáo trước. Sáu nguồn gọi qua askToCommand gồm ld__jieyue, jianan__ld__jieyue, quanjin, ld__buyi, ld__weidi và ofl_heg__hongju. Phân biệt thưởng rút bài, hồi máu, đổi tay và tạm rời bàn. Cộng với năm nguồn gọi trực tiếp trong mã gói. Đây là số nguồn trong mã, không khẳng định mọi biến thể đang được mở trong phòng.

### Phạm vi kiểm tra

smart-ai-general-pair.test.ts dùng pin để xét điểm và tính hợp lệ của từng cặp có thứ tự. smart-ai-response.test.ts dựng lại tập kỹ năng theo vị trí trên runtime, kiểm tra đủ 44 cặp có ít nhất một tổ hợp tướng phù hợp. 32.718 tổ hợp kỹ năng đơn và tên bài kiểm tra biên điểm, giữ nguyên ứng viên âm và tính toàn vẹn tập bài bỏ. 540 điểm gọi tương ứng 545 đường phản hồi do năm điểm có hai dạng. Kiểm tra cấu trúc bằng validator Lua thật trên dữ liệu mẫu dùng chung của từng nhóm. Các trường hợp chiến thuật riêng như Thiên Đố, Ưng Dương và Quân Lệnh đi qua makeReply. Chưa đo độ mạnh qua trận hoặc kiểm chứng độc lập mọi chuỗi sự kiện có thể xảy ra.
