# SmartAI Quốc Chiến • Rà soát bộ bài ngày 15/12/2026

> Đây là ảnh chụp trước [đợt P0–P2](SMARTAI_HORIZON.md). Các ghi chú về Trượng Bát, Phương Thiên, Lục Kiếm, ngựa phòng thủ và ngưỡng 1 HP bên dưới mô tả phiên bản trước.

## Phạm vi

Dùng `Fk.game_modes.new_heg_mode:buildDrawPile()` với danh sách gói của chính mode trong fixture Lua. Khi bật đủ bốn gói, 108 lá hegemony_cards, 52 strategic_advantage, 52 nine_variations và 9 lord_cards cho 221 lá đăng ký. Chồng rút gồm 110 lá cơ bản, 67 công cụ và 38 trang bị. Năm trang bị được thay thế và Cửu Đỉnh nằm ngoài chồng rút. Tắt lord_cards còn 211 lá trong chồng rút, 1 lá ngoài và 73 tên bài. Đây là hai cấu hình kiểm thử, số lượng thực tế tùy phòng.

Trong bảng, cột Rút và Ngoài đếm bản vật lý khi bật đủ bốn gói. Mã lá dùng đúng tên trong engine. Mỗi dòng ghi trọng tâm chiến thuật đang có hoặc giới hạn, bao gồm cả phần giữ từ V2. Chỉ một số lá được lập chuỗi riêng. Các phản hồi phòng thủ được tính khi engine hỏi.

## Thay đổi so với V2

- `strategies/card_skill.lua` cùng `tqsvn/play_card.lua` chuyển điểm của từng mục tiêu Sát vật lý hợp lệ vào kế hoạch của yêu cầu hiện tại. `tqsvn/turn_planner.lua` so thêm các cơ hội rút và đổi bài. `tqsvn/attack_setup.lua` so tầm và hiệu ứng trước khi lắp, kể cả khi trong tầm đã có mục tiêu. Chỉ gửi một lựa chọn đã có trong handler. Tính lại sau khi trạng thái đổi.
- `tqsvn/weapon_tactics.lua` dùng số bài công khai và tài nguyên của chính bot. Các addAI hiện hữu trong axe.lua, triblade.lua và halberd.lua xử lý yêu cầu trả phí hoặc thêm mục tiêu. Giữ nguyên luật và chủ đăng ký. Kiểm tra tính khả thi sau mỗi lần thêm mục tiêu Phương Thiên, bỏ chọn theo thứ tự ngược.
- `equipment.lua` đánh giá thêm Bạch Kỳ Lân, Tư Mệnh Bút và điều kiện bốn trang bị Cửu Biến. Điểm là ước lượng, khả năng kích hoạt do engine quyết định.
- [Sổ thay đổi 9 tệp Lua](SMARTAI_DECK_LEDGER.csv) ghi SHA-256 trước và sau so với gói V2, pin và blob upstream. Kiểm tra parity ghi nhận riêng Huoshui đã có trong ledger M7 và V2, không sửa luật. Khôi phục cục bộ bằng đúng chín đường dẫn từ gói V2, bỏ module mới và đồng bộ lại manifest cùng các hash overlay. Chưa phát hành.

## Kiểm tra và giới hạn

`game/web/scripts/smart-ai-response.test.ts` kiểm tra registry hai cấu hình, sử dụng hoặc phản hồi 38 tên bài ngoài trang bị, lắp và thay 44 trang bị, cùng các ca thứ tự và mục tiêu. SmartAI 22/22 trên source và 22/22 khi ghép chín tệp vào gói V2 đã lưu, Prompt 4 đạt 5/5. Kiểm tra upstream đạt 14 pin và đối chiếu 520 tệp Lua Hegemony. Đã kiểm tra cú pháp Lua và MD5 manifest cả chín tệp. Nhật ký cục bộ ở `scratch/evidence/weapon-turn-v3/`.

Kịch bản ngựa dùng khoảng cách giả lập ở hai yêu cầu. Các ca Phương Thiên kiểm tra bộ lọc mục tiêu và hoàn tác trong handler. Chưa đo trận native, tỷ lệ thắng, độ trễ hoặc production. Bot vẫn thận trọng với mục tiêu phụ còn bài tay, bỏ qua lập chuỗi chung khi bản thân còn tối đa 1 HP và không tìm toàn bộ cây lựa chọn qua nhiều lượt. Hiệu ứng bị vô hiệu, đổi trang bị và chuyển hóa ảo phức tạp có thể làm dự báo khác kết quả thực.

## Cơ bản • 7 tên bài

| Mã lá | Rút | Ngoài | Cách AI xử lý |
|---|---:|---:|---|
| `slash` | 38 | 0 | Chọn địch theo sát thương, HP, số bài và hiệu ứng vũ khí. Tính lại sau khi lắp. |
| `fire__slash` | 8 | 0 | Dùng chung xếp hạng Sát. Tính giáp, xích và lan lửa. |
| `thunder__slash` | 13 | 0 | Dùng chung xếp hạng Sát. Tính miễn sát thương thuộc tính và lan sét. |
| `analeptic` | 7 | 0 | So sát thương tăng thêm với Sát khả dụng. Giữ luồng tự cứu riêng. |
| `peach` | 16 | 0 | Hồi phục và cứu người. Loại khỏi chi phí tự nguyện của Quán Thạch và Tam Tiên. |
| `jink` | 24 | 0 | Phản hồi Sát. Tránh bỏ để trả phí hai vũ khí khi còn tối đa 2 HP. |
| `rob__jink` | 4 | 0 | Phản hồi Thiểm và quyết định lấy trang bị Cửu Biến. |

## Công cụ thường • 28 tên bài

| Mã lá | Rút | Ngoài | Cách AI xử lý |
|---|---:|---:|---|
| `amazing_grace` | 1 | 0 | So lợi ích lượt chọn bài của mình với các phe. |
| `archery_attack` | 1 | 0 | Tính sát thương diện rộng, giáp và phe. Có xét phối hợp Dẫn Hổ. |
| `savage_assault` | 2 | 0 | Tính sát thương diện rộng và phản hồi bằng Sát. Có xét Dẫn Hổ. |
| `await_exhausted` | 2 | 0 | Ước lượng lợi ích đổi bài theo phe. So với các phương án rút trước. |
| `befriend_attacking` | 1 | 0 | Tính bài hai bên nhận. So với các phương án rút trước. |
| `collateral` | 1 | 0 | So lợi ích lấy vũ khí và khả năng người bị ép đánh Sát. |
| `dismantlement` | 3 | 0 | Ước lượng phá giáp hoặc bài tay trước Sát, tránh kích hoạt Không Thành. |
| `duel` | 2 | 0 | So nguồn Sát của mình và ước lượng phòng thủ công khai của địch. |
| `ex_nihilo` | 2 | 0 | Rút trước các phương án gần điểm, sau đó tính lại. |
| `fire_attack` | 2 | 0 | Giữ chất bài trả phí và tránh phá lá tay cuối của mục tiêu. |
| `god_salvation` | 1 | 0 | Cân lượng hồi phục cả hai phe. |
| `heg__nullification` | 5 | 0 | Phản hồi Vô Giải và lựa chọn phạm vi phe. |
| `nullification` | 4 | 0 | Đánh giá hiệu ứng đang cần vô hiệu hóa theo quan hệ phe. |
| `iron_chain` | 3 | 0 | So nối địch và gỡ xích đồng đội, xét sát thương thuộc tính và tái chế. |
| `known_both` | 2 | 0 | Ước lượng thông tin có thể thu được từ bài tay hoặc tướng ẩn. |
| `snatch` | 3 | 0 | So lợi ích lấy bài trước Sát và giữ điều kiện Hỏa Công. |
| `alliance_feast` | 1 | 0 | Tính hồi phục, rút bài và gỡ xích theo phe. |
| `burning_camps` | 3 | 0 | Đánh giá sát thương lửa lên đội hình và miễn nhiễm. |
| `fight_together` | 2 | 0 | So giá trị nối xích hoặc rút bài theo nhóm. |
| `imperial_order` | 1 | 0 | Cân lợi ích từ việc buộc người chưa lộ tướng phản ứng. |
| `lure_tiger` | 2 | 0 | Xét loại tạm đồng đội khỏi các đòn diện rộng có sẵn. |
| `sa__drowning` | 2 | 0 | So tổn thất trang bị với sát thương sét. |
| `threaten_emperor` | 3 | 0 | Trừ giá trị bỏ dở pha dùng bài và kiểm tra bài trả phí lượt thêm. |
| `overbearing` | 4 | 0 | Đánh giá sát thương và lựa chọn đổi phó tướng. |
| `part_ways` | 1 | 0 | So tài nguyên, chi phí chia tay và chọn bài trao. |
| `reveal_intention` | 3 | 0 | Xét tầm đánh mới và trang bị Cửu Biến từ chồng bỏ. |
| `tricky_heist` | 3 | 0 | Ước lượng lợi ích lấy trang bị theo số bài tay công khai. |
| `unworthy_continuation` | 2 | 0 | Xét trang bị còn trong chồng bỏ theo thứ tự nhận, hoặc rút bài. |

## Công cụ trì hoãn • 3 tên bài

| Mã lá | Rút | Ngoài | Cách AI xử lý |
|---|---:|---:|---|
| `indulgence` | 2 | 0 | Chọn mục tiêu để hạn chế pha dùng bài. |
| `lightning` | 1 | 0 | Tránh tự gây rủi ro khi ít máu hoặc đang bị xích. |
| `supply_shortage` | 2 | 0 | Chọn mục tiêu để hạn chế pha rút bài. |

## Vũ khí • 17 tên bài

| Mã lá | Rút | Ngoài | Cách AI xử lý |
|---|---:|---:|---|
| `crossbow` | 1 | 0 | Xét nhiều Sát dùng được, tránh đổi mất khả năng xuyên giáp. |
| `double_swords` | 0 | 1 | So giới tính qua compareGenderWith, kể cả địch khác trong tầm. Kiểm tra kích hoạt. |
| `axe` | 1 | 0 | Chỉ dự tính phá Thiểm khi còn đủ hai lá trả phí. Lọc lại theo yêu cầu thật. |
| `triblade` | 1 | 0 | Xét địch cách nạn nhân một bước và lá tay còn lại sau Sát. Chọn lại khi gây sát thương. |
| `sa__halberd` | 1 | 0 | Cập nhật mục tiêu sau từng lần chọn. Ưu tiên địch hết bài và tránh Bát Quái vì một Thiểm có thể vô hiệu cả đòn. |
| `dragon_phoenix` | 1 | 0 | Tăng ưu tiên khi có thể buộc mục tiêu bỏ bài. |
| `kylin_bow` | 1 | 0 | Ưu tiên nếu địch có ngựa để phá. |
| `ice_sword` | 1 | 0 | Cân phá hai trang bị khi không cần kết liễu. |
| `fan` | 1 | 0 | Xét chuyển Sát thường thành lửa khi gặp Đằng Giáp. |
| `qinggang_sword` | 0 | 1 | So sát thương sau khi bỏ qua giáp. |
| `spear` | 1 | 0 | Chuyển hai lá thành Sát qua xử lý chuyển hóa. Chưa dự tính chuỗi lắp rồi chuyển hóa. |
| `six_swords` | 0 | 1 | Định giá trang bị và tầm. Chưa dự tính đòn đánh lượt sau của đồng đội. |
| `sa__blade` | 1 | 0 | Tăng ưu tiên với mục tiêu còn tướng chưa lộ. |
| `scaly_wings` | 1 | 0 | Ước lượng tầm theo HP mất và ngăn địch trong tầm cứu mục tiêu. |
| `serpent_slayer_sword` | 1 | 0 | Ưu tiên khi bị thương hoặc gặp Dã Tâm, Quân Chủ đã lộ. |
| `yangsui_spear` | 1 | 0 | Tính cơ hội sát thương lửa thêm trên địch sống sót, chưa cộng thưởng khi xích. |
| `nemesis_slayer` | 1 | 0 | Giảm thưởng theo nguy cơ mất vũ khí khi đòn bị né. |

## Giáp • 9 tên bài

| Mã lá | Rút | Ngoài | Cách AI xử lý |
|---|---:|---:|---|
| `eight_diagram` | 1 | 0 | Cân khả năng phòng thủ, phá hoặc xuyên giáp trước Sát. |
| `iron_armor` | 1 | 0 | Mô phỏng chặn các lá lửa liên quan. |
| `nioh_shield` | 1 | 0 | Mô phỏng chặn Sát đen. |
| `sa__breastplate` | 1 | 0 | Cân chống đòn chí tử, tiêu hao giáp trong mô phỏng. |
| `silver_lion` | 1 | 0 | Giới hạn sát thương và xét hồi phục khi tháo. |
| `vine` | 1 | 0 | Cân chặn Sát thường, diện rộng và điểm yếu lửa. |
| `amiantus_robe` | 1 | 0 | Xét phòng sát thương thuộc tính và phí phản kích. |
| `peace_spell` | 1 | 0 | Xét miễn sát thương thuộc tính và chi phí mất giáp. |
| `yan_blood_armor` | 1 | 0 | Ước lượng bỏ bài chống Sát, nguy cơ nhận thêm sát thương khi hết bài. |

## Ngựa phòng thủ • 5 tên bài

| Mã lá | Rút | Ngoài | Cách AI xử lý |
|---|---:|---:|---|
| `liulongcanjia` | 1 | 0 | Xét giảm khoảng cách dù ở ô phòng thủ. Trừ ngựa tấn công bị tháo. |
| `dilu` | 1 | 0 | Định giá phòng thủ chung. Chưa mô phỏng từng lượt đánh trả. |
| `jueying` | 1 | 0 | Định giá phòng thủ chung. Chưa mô phỏng từng lượt đánh trả. |
| `zhuahuangfeidian` | 0 | 1 | Định giá phòng thủ chung. Chưa mô phỏng từng lượt đánh trả. |
| `white_kylin` | 1 | 0 | Mô phỏng sát thương sét cho các bên nhiều HP hơn trước khi lắp. |

## Ngựa tấn công • 5 tên bài

| Mã lá | Rút | Ngoài | Cách AI xử lý |
|---|---:|---:|---|
| `chitu` | 1 | 0 | Xét mục tiêu mới sau giảm khoảng cách một bước. |
| `dayuan` | 1 | 0 | Xét mục tiêu mới sau giảm khoảng cách một bước. |
| `jingfan` | 0 | 1 | Xét mục tiêu mới sau giảm khoảng cách một bước. |
| `zixing` | 1 | 0 | Xét mục tiêu mới sau giảm khoảng cách một bước. |
| `tianlu` | 1 | 0 | Xét giảm khoảng cách ba bước và mất hiệu ứng khi thay ngựa. |

## Bảo vật • 8 tên bài

| Mã lá | Rút | Ngoài | Cách AI xử lý |
|---|---:|---:|---|
| `jade_seal` | 1 | 0 | Cân giá trị giữ bảo vật và chọn người để xem thông tin. |
| `wooden_ox` | 1 | 0 | Tính cả bài cất khi thay trang bị và lựa chọn chuyển giao. |
| `luminous_pearl` | 1 | 0 | Chọn bài đổi theo giá trị giữ. |
| `blood_seal` | 1 | 0 | Cân lợi ích rút thêm và phản hồi xem thông tin chủ bảo vật. |
| `dunjia_book` | 1 | 0 | Ưu tiên biến đổi khi phó tướng trống. |
| `turban_shell_cup` | 1 | 0 | Xét chuyển hóa thành Tửu khi có đòn tiếp theo. |
| `siming_brush` | 1 | 0 | Tăng giá trị hồi máu và bù bài. Phạt nặng tháo bút vì mất toàn bộ HP. |
| `nine_tripod_cauldrons` | 0 | 1 | Ưu tiên đủ bốn trang bị Cửu Biến khi phe đã lộ và ô trống. Không tự tuyên bố thắng. |
