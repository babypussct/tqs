# SmartAI V3 — kế hoạch logic Quốc Chiến

Ngày 16/12/2026 · Nền a962d5ad · Chỉ new_heg_mode. Mục tiêu là tăng cơ hội thắng của phe, giữ đúng luật, bí mật và quyền quyết định tại từng ghế. Phần cuối ghi kết quả đối chiếu mã và phạm vi kiểm tra thực tế.

## Phạm vi và thứ tự

- Không đổi luật, pin, giao thức, UI, Shop hoặc production. Không yêu cầu đấu native, A/B, tỷ lệ thắng, thiết bị, đo CPU/RAM hay latency. Chỉ dùng đọc mã, Lua fixture xác định và kiểm tra tĩnh. M3a.4 vẫn đang thực hiện.
- A — Nền an toàn và hợp đồng hành động. P2-05, P2-06 chạy xuyên suốt. Bắt đầu bằng lát cắt P0-02 độc lập, sau đó P0-01 và phần còn lại P0-02. Kiểm kê P1-10 ngay khi mở A.
- B — Thông tin và tài nguyên. P0-04 → 05 → 09. Chỉ dùng sự kiện được chiếu cho từng ghế. Nếu thiếu thông tin, trả về chưa biết.
- C — Mô phỏng giao tranh. P0-03 → 10 → 08 → 07 → 06. So sánh cùng mục tiêu và cùng tài nguyên trước khi đổi thứ tự.
- D — Chiến thuật phe. P1-08 → 05 → 04 → 06 → 07 → 09. Điều kiện thắng và quan hệ thật của engine ưu tiên trên mọi suy đoán.
- E — Kỹ năng và phản ứng. P1-01 → 02 → 03 → hoàn tất 10 → 11. Dùng kết quả B–D cho các quyết định ngoài lượt.
- F — Giới hạn tìm kiếm và bảo trì. P2-03 → 02 → 01 → 04 → 07. Rà lại 05, 06 và toàn bộ tình huống A–E.

## Hợp đồng chung

Đường dẫn dưới đây tương đối với runtime/packages/freekill-core/ltk/server/ai/. Module mới đặt trong tqsvn/. Dùng addAI của package trước, duy trì canonical ID, alias, request, thứ tự ưu tiên và phân biệt false với nil. Không thêm nhánh kỹ năng vào smart_ai.lua.

1. Thu thập từ handler hiện tại. Ứng viên giữ reply gốc, owner, đích, vật liệu, hạn mức, chi phí, điều kiện và điểm. Không tự tạo reply từ dự báo. Hành động chưa mô hình hóa giữ chiến thuật hiện hành.
2. Tách thông tin chắc chắn, ước lượng và chưa biết. Chỉ mô phỏng trên bản trạng thái cục bộ. Mỗi nhánh tiêu vật liệu một lần, cập nhật tầm, ô trang bị, số lần Sát, trạng thái, lượt và hiệu ứng theo pin. Không sửa Room thật hoặc tiêu RNG.
3. So chiến thắng hợp lệ, nguy cơ thua, lợi ích phe và tài nguyên còn lại. Trừ phản kích, tự sát, hại đồng minh, chi phí mất kỹ năng. Không cộng hai lần cùng hiệu ứng. Hòa điểm giữ quyết định cũ.
4. Phát đúng một reply đã xác nhận. Sau phản ứng, rút, lộ tướng, thay đổi phe hoặc trang bị phải tính lại. Khi mô phỏng không đủ dữ liệu, giữ owner cũ. Hoàn tác selection, interaction và trạng thái tạm cả khi hủy.

## P0 — 10 hạng mục

| ID | Mã phụ trách và việc cần làm | Điều kiện đóng bằng logic |
|---|---|---|
| P0-01 | play_card, turn_planner, hegemony_view_as. Chuẩn hóa bài thật, kỹ năng chủ động, bài chuyển hóa và lựa chọn phụ sau replayViewAsCandidate. | Tửu và Sát chuyển hóa không tiêu cùng lá. Tôn trọng lượt dùng, prompt phụ và nút OK. Hủy không đổi trạng thái. |
| P0-02 | turn_planner, attack_setup. So giá trị bước chuẩn bị với đổi bài và kết thúc lượt. Giữ reload, cứu nguy, ưu tiên chủ kỹ năng. | Sát điểm thấp có lợi khi lắp Thư Hùng khác giới. Cùng giới không được thưởng. Thử thêm phá giáp, rút, liên hoàn, kỹ năng, hòa điểm và cạn nguyên liệu. |
| P0-03 | equipment, weapon_tactics, attack_setup. Lập bảng theo danh mục thật từng cấu hình. Tính vật liệu, khả năng kích hoạt, trang bị bị thay và chi phí mất tầm. | Mỗi trang bị có ca lợi và ca bất lợi hoặc lý do dùng luật chung. Quán Thạch đủ/thiếu hai lá, Tam Tiêm có/không đích phụ, Phương Thiên đúng giới hạn phe, Liên Nỏ giữ số Sát. |
| P0-04 | faction_inference và bộ nhớ mới theo ghế. Theo dõi bài công khai, phản ứng, mất dấu, vòng đời ván. | Bỏ qua Né không đồng nghĩa hết Né. Mất dấu sau di chuyển kín, xào hay reconnect thiếu lịch sử. Không mang dữ liệu sang trận mới. |
| P0-05 | Bộ đếm mới dùng P0-04 và danh mục đã bật. Trừ quan sát hợp lệ một lần, không đọc thứ tự chồng rút. | Xử lý Void, gói Quân Chủ, bài tái sử dụng, xào, mẫu rỗng. Xác suất trong [0,1], không đếm đôi lá chuyển vùng. |
| P0-06 | horizon, turn_planner và đánh giá kết liễu. So chuỗi phá thủ, tăng sát thương, cứu lại, đòn tiếp và thưởng phạt. | Ưu tiên thắng chắc theo luật. Không kết luận chết khi còn cứu viện khả thi. Dừng chuỗi khi mất mục tiêu hoặc hết hạn mức. |
| P0-07 | horizon.exposure, shared/resource_cost. Dự báo đến lượt kế theo ghế, khống chế, tầm và nguồn tự cứu. | Khi 1 HP không tiêu lá cứu cuối vào đòn ít lợi. So với ca thắng ngay, được bảo vệ và nguy cơ dây chuyền. |
| P0-08 | logic, shared/damage_card_value. Tái dùng mô phỏng engine cho nguyên tố, giáp, chuyển thương, thứ tự lan. | Đằng Giáp, miễn thương, tháo xích đồng đội, mục tiêu chết giữa chuỗi. Mỗi hiệu ứng áp đúng lần theo pin. |
| P0-09 | horizon.rescue, shared/retaliation và owner Suchao. Xét số HP cần cứu, tự cứu, kỹ năng đã lộ, cấm dùng, thứ tự cứu và tiêu hao. | So hai ca cùng 1 HP nhưng khác nguồn cứu. Tính lợi ích ép mất Đào và thiệt hại phản kích, không lấy số đích làm tiêu chí thắng. |
| P0-10 | attack_setup.reach, equipment. Tính lại khoảng cách và toàn bộ đích sau đổi ngựa, vũ khí hoặc mất trang bị. | Ngựa -1 mở đích giá trị hơn ngay cả khi đã đánh được người khác. Không dự báo xuyên cấm chọn hoặc mất tầm sau đổi đồ. |

## P1 — 11 hạng mục

| ID | Mã phụ trách và việc cần làm | Điều kiện đóng bằng logic |
|---|---|---|
| P1-01 | skills/alliance, turn_planner. Chấm 9 tên bài theo giá trị giữ, rút bù, lợi ích người nhận và nguy cơ phản công. | Có/không dư bài, chưa rõ phe, ngoại lệ kỹ năng, 1–3 lá, không cho đối thủ tài nguyên cứu mạng chỉ để đổi bài. |
| P1-02 | responses, hegemony_requests. So Vô Giải thường và Quốc Chiến theo phạm vi, người được cứu, phản Vô Giải và chi phí giữ lại. | Bảo vệ chủ lực trước khống chế, bỏ qua hiệu ứng ít hại, không hủy lợi ích đồng đội, xét chuỗi đảo hiệu lực. |
| P1-03 | selection_requests, shared/card_selection và resource_cost. Chọn cả tập bỏ theo khả năng sống, chất, màu, vật liệu và kỹ năng mất bài. | Đúng số, vùng và cấm bỏ. So cùng tay bài ở 1 HP và khi an toàn. Không phá cặp chuyển hóa cần thiết nếu có lựa chọn tốt hơn. |
| P1-04 | hegemony_trigger, hegemony_marks. So ẩn, lộ chủ, phó, cả hai theo lợi ích kích hoạt và nguy cơ bị tập trung. | Theo đúng các lựa chọn được mời, khóa lộ, cứu đồng đội và thay đổi thế lực. Không xem tướng ẩn người khác. |
| P1-05 | faction_inference. Đánh giá nhân số, HP, thứ tự ghế, tầm, tài nguyên và sức ép từ kỹ năng công khai. | Phe đông nhưng kiệt sức có thể thấp hơn phe ít người khỏe. Không đếm người chết vào lực lượng hành động. |
| P1-06 | faction_inference, shared/enemy. Tách đối trọng tạm thời khỏi đồng minh theo luật. | Tình huống 4–2–1–1 có thể giữ phe yếu để kiềm chế phe mạnh. Không áp nhầm thưởng, cứu hay luật cùng phe. |
| P1-07 | shared/target_selection, responses. Chuẩn bị đích cho lượt đồng đội, cân nhắc phá giáp, cứu viện, tránh phá phối hợp. | Đảo thứ tự ghế hoặc bỏ lượt làm thay đổi giá trị chuẩn bị. Không dùng bài kín của đồng đội. |
| P1-08 | hegemony_marks, faction_inference và owner cấp/mất kỹ năng. Truy nguồn Quân Chủ, Dã Tâm Gia, đổi phe, kỹ năng mượn. | So Quần Hùng có/không Quân Chủ, Quân Chủ tử trận và kỹ năng từ nguồn khác. Không tự cấp hay thu hồi ngoài luật. |
| P1-09 | horizon và bộ đánh giá tàn cuộc. Đối chiếu hàm xác định phe thắng của new_heg_mode. | 1v1, 2v1, 1v2, ba phe, đồng đội đã chết, phe thứ ba sắp thắng. Không phát GameOver giả. |
| P1-10 | registry, active_profiles, skills, handler gốc. Xuất danh sách theo canonical ID × request × owner cho mọi gói đang bật, phân loại fallback, luật chung và chuyên biệt. | Mỗi dòng có pin, alias, nguồn luật, đường gọi và tình huống hợp lệ/từ chối. Không suy từ số file ra độ phủ. Xử lý trước chuyển hóa, cứu, phản kích, đa đích, phán định. |
| P1-11 | general_pair, turn_planner, skills. Chia sẻ đặc tính tác dụng và chi phí chủ–phó, kiểm tra điều kiện thực lúc chơi. | Mất trang bị → rút, mất HP → phản kích, đổi màu → chuyển hóa. Tắt một kỹ năng thì mất đúng lợi ích liên quan. Không đổi gate PREGAME. |

## P2 — 7 hạng mục

| ID | Việc cần làm | Điều kiện đóng bằng logic |
|---|---|---|
| P2-01 | Cache trong một lần quyết định, chỉ với hàm thuần. Khóa theo trạng thái, lựa chọn, khoảng cách và kỹ năng. | Bật/tắt cache cho kết quả và thứ tự hòa điểm như nhau. Hủy cache sau đổi trạng thái. |
| P2-02 | Giới hạn số nhánh và độ sâu bằng số thao tác xác định. Chỉ mở rộng ứng viên có lợi, dừng ở thông tin chưa biết. | Hết ngân sách vẫn có reply hợp lệ. Không gửi hành động tương lai hoặc tạo vòng lặp. |
| P2-03 | Phân loại không chiến thuật, chủ động bỏ qua, bị cấm, thiếu dữ liệu, lỗi handler và fallback bắt buộc. | Từng loại có fixture. Không biến false thành nil hoặc ép dùng kỹ năng tùy chọn. |
| P2-04 | Mã lý do cục bộ cho cân nhắc, loại bỏ và quyết định cuối. Mặc định tắt. | Bật/tắt không đổi kết quả. Không ghi ID, bài, tướng, prompt, nội dung lỗi thô hoặc dữ liệu riêng. |
| P2-05 | So cặp trạng thái chỉ khác thông tin ẩn. Chặn truy cập ngoài quyền của ghế ngay từ đầu vào. | Cùng quan sát, cùng RNG cho cùng tập ứng viên và reply. Không chia sẻ bộ nhớ giữa ghế, kể cả khi reconnect. |
| P2-06 | Rà owner, thứ tự đăng ký, alias, replay và rollback selection sau mỗi lô. | Một owner theo từng đường xử lý, không đăng ký trùng, giữ fallback và API. Có kiểm tra biên cho mỗi nhánh mới. |
| P2-07 | Đối chiếu pin, blob, API, ledger, flist và khả năng hoàn nguyên từng lô ở mức mã. | Tệp mới có trong manifest, hash khớp, biết bản trước và thứ tự gỡ. Không thay pin, đóng gói phát hành hay diễn tập production. |

## Sổ nghiệm thu logic ngày 16/12/2026

Bản local kế thừa a962d5ad. Bảng dưới ghi phần đã triển khai hoặc tái sử dụng trong cả 28 hạng mục. Có mã tích hợp không đồng nghĩa đã đạt mọi điều kiện đóng ticket ở trên. Các mô hình điểm và xác suất chỉ là ước lượng. Các ca logic có kiểm soát không chứng minh tỷ lệ thắng hay hiệu năng. M3a.4 vẫn đang thực hiện.

| Mã | Phần đã tích hợp và giới hạn |
|---|---|
| P0-01 | play_card, turn_planner và logic. Dùng reply sau replay, giữ nguyên owner và kiểm tra vật liệu. Võ Thánh, Long Đảm, Trượng Bát, Kỳ Tập có mô phỏng riêng. Hợp Tung có thứ tự rút. Kỹ năng chưa có mô hình, interaction phức tạp và lựa chọn phụ được đánh giá như một hành động nguyên vẹn. |
| P0-02 | beforeRecast so bước chuẩn bị với sàn 25 sau reload. Giữ quyền cứu nguy. Xét phá giáp, liên hoàn, Tửu và chuyển hóa, không tiêu trùng khi trả phí Hưởng Lạc. Bằng điểm dùng đúng reply làm khóa. |
| P0-03 | Dùng 44 hồ sơ trang bị trong 82 tên bài. Bổ sung áp lực tay bài cho Thư Hùng và Phi Long, xác suất Né cho Quán Thạch và Phương Thiên, giá trị mục tiêu phụ cho Tam Tiêm. Những hiệu ứng còn lại dùng hồ sơ hiện hành. |
| P0-04 | knowledge dùng KnownCardTracker của chính ghế, bỏ uncertain_cards. faction_inference xóa lịch sử khi nguồn sự kiện mất hoặc được thay. Sát công khai gây thương là tín hiệu yếu, không kết luận hết Né. |
| P0-05 | gamelogic lấy thành phần và tập thành viên trước xào theo bộ đã bật. knowledge chỉ trừ lá chắc chắn thuộc tập ban đầu, mỗi lá một lần, tính xác suất lấy mẫu không hoàn lại. room quên chồng bỏ khi tái chế. Không lưu trật tự rút. Thiếu tập thành viên thì không suy diễn thành phần. |
| P0-06 | turn_planner và horizon.finish so lợi ích kết liễu sau từng tổ hợp hợp lệ. Tính lại sau phản ứng thật. Không dự đoán chính xác mọi nhánh quyết định của đối phương. |
| P0-07 | horizon điều chỉnh sức ép theo ghế, úp mặt và nguồn phòng thủ. Giữ Tửu khi nguy cấp trong bước chuẩn bị, không dùng cùng tài nguyên phòng thủ hai lần. |
| P0-08 | Mỗi tổ hợp dùng AIGameLogic mới và các bước sát thương của engine mô phỏng, xét tháo giáp, thay đổi xích, đồng minh và Tửu. Đối chứng không sửa bàn thật. |
| P0-09 | horizon.rescue tính phân bố số lần cứu đủ bù HP thiếu, dùng Đào đã biết, Tửu tự cứu và Cấp Cứu công khai. Áp cấm Đào của Hoàn Sát đã lộ theo lượt hiện hành, xét đúng phe luật kể cả Cấu Nghịch. Giữ giá trị ép tiêu hao. Tỷ lệ chuyển hóa và quyết định cứu vẫn là ước lượng. |
| P0-10 | attack_setup.reach so tầm sau thay đồ, tính Né, Bát Quái và đích đang đánh được. Chỉ phát trang bị đã được phép, không trả Sát giả định. |
| P1-01 | skills/alliance phân biệt chín tên theo giá trị hỗ trợ và nguy cơ giao bài. Có thể đổi bài chưa dùng được khi cần tìm Đào. Hạn chế cấp bài cho phe mạnh, giữ Né cuối khi hỗ trợ đối trọng. |
| P1-02 | responses dùng chuỗi responseToEvent và phạm vi phe. Giữ Vô Giải cuối trước tổn thất nhỏ khi còn nhiều phe, không áp dụng nhánh tiết kiệm cho phản Vô Giải và cẩm nang trì hoãn. |
| P1-03 | discard_skill gọi board_policy đúng phase_discard. Tính lại giá trị biên sau từng lá bỏ theo màu, chất, phòng thủ và nguồn chuyển hóa. Không thay lựa chọn chi phí riêng của kỹ năng. |
| P1-04 | hegemony_trigger giữ ưu tiên của Yigui. board_policy xét lộ chủ, phó, cả hai hoặc hủy chỉ từ lựa chọn được mời. Không thay luật cấm lộ. |
| P1-05 | Tái sử dụng publicStrength và strategicRelation, xét nhân số, tài nguyên công khai, Quân Chủ, phe chưa xác định và Gouni. Hủy suy luận cũ khi lịch sử thay. |
| P1-06 | Dùng dominant và counterweight trong quyết định giao tài nguyên. Đối trọng không được đổi thành đồng minh trên luật. |
| P1-07 | board_policy.followUp duyệt ghế đến đối thủ, bỏ qua ghế chết, úp mặt hoặc bị loại, cộng giá trị phá thủ trước đồng đội đánh tới. Fixture đảo ghế, úp mặt, phe ẩn, không có bài tay. Không giả định phán xét hoặc giai đoạn ở lượt tương lai đã được xác định. |
| P1-08 | Đối chiếu getHegLord, getKingdom và dynamic_equip_skills của tianlu. Quần Hùng đã lộ được Hồng Pháp khi không có Quân Chủ cùng phe. Kiểm tra với và không có Quân Chủ, phe ẩn. Không sửa quy tắc cấp kỹ năng gốc. |
| P1-09 | horizon.finish xét nguy cơ mất đồng minh, đối thủ cuối cùng, số người cùng phe kể cả người chết, Cấu Nghịch và điều kiện Quân Chủ còn sống. Cộng rủi ro cứu viện theo chặn trên khi nhiều đích cùng vào dying. Fixture 1v1, 2v1, 1v2, ba phe, ghế ẩn và người chết. Không gọi winner_getter vì hàm đó có thể lộ tướng. |
| P1-10 | Đối chiếu runtime với M0_SKILLS và M0_REQUESTS. 399 ID, 419 điểm gọi trigger và 121 điểm gọi bài. Đây là độ phủ đăng ký và đường xử lý. Không kết luận từng nhánh của 399 kỹ năng đã được kiểm thử chiến thuật riêng. |
| P1-11 | general_pair bổ sung cặp Kỳ Tập, Kiêu Cơ, Lạc Thần và các cặp hỗ trợ Sát. Khi chơi dùng kỹ năng đang có hiệu lực trong tính giá trị giữ bài. |
| P2-01 | Cache trong ai.mem ràng buộc ghế, phòng, tracker, danh mục. Chỉ tính kho bài và nhu cầu Hợp Tung một lần mỗi lần xét. Không cache tính hợp lệ qua các lần chọn. |
| P2-02 | Dùng tìm kiếm tập con tối đa bảy hành động, 128 trạng thái, tối đa ba ứng viên Sát vật lý x tám tổ hợp mỗi loại chuẩn bị. Các so sánh chuyển hóa giữ riêng vật liệu. |
| P2-03 | Giữ nguyên mã lý do của engine. Tách thiếu chiến thuật bắt buộc và tùy chọn trong chẩn đoán. Hoàn tác chọn dở nếu không đạt số lá, số đích hoặc OK. Không ép hành động tùy chọn. |
| P2-04 | ai.v3Diagnostics mặc định tắt. Khi bật, ai.mem.planReason chỉ chứa mã cố định, không log ID, prompt, tướng hoặc bài riêng. |
| P2-05 | Đối chứng hai tay ẩn cùng kích thước, danh tính sau lọc, discard thô, bài không chắc chắn và đổi tracker. Không đọc bài đối phương để ước tính. |
| P2-06 | Kiểm tra lại owner và số lần xuất hiện theo loại yêu cầu, ID, method và đường dẫn nguồn. Giữ addAI, registry và thứ tự fallback. |
| P2-07 | [Ledger](SMARTAI_V3_LOGIC_LEDGER.csv) ghi 17 file với pin, blob và SHA-256 hai phía. Kiểm tra flist và preimage Git của bản local. Bản ghép và hoàn nguyên riêng hunk room.lua là bằng chứng của lượt trước, chưa xác minh lại trên delta cuối. |

### Các điều kiện nghiệm thu còn mở

- P0-01/P0-02: đã có đối chứng vật liệu trùng, Tửu, Kỳ Tập, phá giáp, liên hoàn, recast và hoàn tác. Cần bổ sung hợp đồng ứng viên cho các interaction nhiều bước và các chuyển hóa chưa được mô hình hóa; không đổi owner chỉ để tăng độ phủ.
- P0-03/P0-08/P0-10: 44 trang bị có fixture giá trị ô trống/thay thế chung, kèm ca hiệu ứng riêng cho một số vũ khí. Còn thiếu đối chứng đầy đủ cho từng hiệu ứng phức tạp, sát thương chuyển đích hoặc chết giữa chuỗi, khoảng cách/giới hạn đích động sau thay trang bị.
- P0-04/P0-05/P0-06/P0-07/P0-09: fixture pool, vòng đời tracker, các tổ hợp hữu hạn và cứu viện đã có. Cần thêm tình huống reconnect thiếu lịch sử, phản ứng làm đổi chuỗi, thứ tự cứu và các cấm dùng/chuyển hóa khác Hoàn Sát; không coi xác suất cứu bằng chứng chắc chắn chết hay thắng.
- P1-01/P1-02/P1-03/P1-04: có chiến thuật và fixture tiêu biểu. Còn thiếu bảng đối chứng biên cho đủ chín tên Hợp Tung, phản Vô Giải nhiều tầng, tập bỏ bài có nhiều chuyển hóa và toàn bộ lựa chọn lộ/cấm lộ.
- P1-05/P1-06/P1-07/P1-08/P1-09: 4–2–1–1, ưu thế yếu/khỏe, 10 ghế, rủi ro phe ẩn và tàn cuộc đã có fixture. Sức mạnh phe chưa tính riêng đủ tầm, vị trí và từng kỹ năng công khai; phối hợp chưa mô hình phán xét bỏ giai đoạn tương lai. Cần kiểm Quân Chủ tử trận, nguồn kỹ năng đồng thời và thêm biên thắng phe thứ ba.
- P1-10/P1-11: 399 ID và 540 điểm gọi đã đối chiếu ánh xạ. Cần fixture hợp lệ/từ chối theo từng ID × request × owner và đối chứng vô hiệu hóa từng tương tác chủ–phó; kiểm kê tĩnh không thay thế các fixture đó.
- P2-01–P2-07: đã có giới hạn thao tác, cache theo request, mã lý do, fixture privacy, audit registry và ledger. Cần đối chứng bật/tắt cache và cạn ngân sách trên nhiều loại request, phân loại nguyên nhân fallback theo từng nhánh, rà đối chứng privacy cùng RNG, kiểm biên cho từng owner mới và ghép/hoàn nguyên delta cuối trên candidate cách ly.

### Kiểm tra lại

Từ root chạy `python3 game/web/scripts/check-smart-ai-v3.py`. Công cụ cần Git có commit nền và checkout pin. Kiểm tra bao phủ các tệp Lua của đợt này so với a962d5ad. Khi phát triển tiếp phải cập nhật ledger tương ứng.

Trong game/web chạy lần lượt `npm run test:smart-ai`, `npm run test:prompt4`, `npm run test:hidden-rule-contract`, `npm run audit:skills`, `npm run audit:skill-activation`, `npm run audit:hidden-skills`, `npm run check:upstream-baseline`, `npm run typecheck:tools`. Bộ kiểm tra gồm các fixture Lua và audit mã. Các nhánh cần ngữ cảnh trong audit activation không được tính là đã chạy đầy đủ.

Kết quả trực tiếp 16/12/2026 trên working tree cuối: SmartAI 24/24, Prompt 4 5/5, hidden-rule-contract 8/8, ba audit, baseline và typecheck tools đều exit 0. Lua 5.4.9 `luac -p` 17/17. `check-smart-ai-v3.py` kiểm 399 kỹ năng, 82 tên bài, 540 điểm gọi và 17 source/manifest/preimage, exit 0. `git diff --check` PASS. Log `scratch/evidence/smartai-v3-20261216/verified-*.log`. Với bộ npm dùng `TQS_UPSTREAM_ROOT=$PWD/scratch/evidence/smartai-close-20261215/pins` từ root; với kiểm ledger bỏ biến môi trường này để dùng checkout pin gốc. Audit activation có nhánh contextRequired; `os_sx__lvmeng:kongzhi` thuộc gói bị tắt. SHA-256 ledger `cdb07ff98480f9ce4803fa726700111e3cb0cda53da9cfbf2137e249f4775cb0`. Không chạy native, A/B, benchmark, thiết bị hoặc deploy.

### Tương thích và khôi phục mã

Báo cáo lượt trước ghi rằng với nền Card Wire ở scratch/evidence/alliance-check/candidate, 16 tệp có cùng bản trước với local hoặc là tệp mới, riêng ltk/server/room.lua chỉ áp phần thay đổi Room:shuffleDrawPile để giữ sender riêng. Báo cáo ghi đã thử áp/gỡ, so byte và SmartAI 24/24 bản ghép. Cây candidate game/web hiện trống tại thời điểm kiểm, nên không tái xác nhận kết quả bản ghép cho delta cuối. Không chép toàn bộ room.lua local đè bản có Card Wire. Khi hoàn nguyên mã, đối chiếu hash trước, gỡ các hook và khôi phục tệp cũ trước khi bỏ hai module mới, đồng bộ flist của đúng nền. Không dùng manifest local thay cho gói phát hành.
