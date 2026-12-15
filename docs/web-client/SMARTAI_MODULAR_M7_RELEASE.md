# SmartAI Quốc Chiến • phát hành 15/12/2026

Đã phát hành phạm vi tinh giản theo tiêu chí logic và kiểm tra kỹ thuật production. Không có cam kết tăng tỷ lệ thắng hoặc giảm độ trễ. Các ngưỡng thực nghiệm M6 lịch sử chưa được chứng nhận cho bản này.

## Phạm vi và bảo trì

- M2 giữ registry và thứ tự strategy của các batch đã có. M3 chuyển 39 profile và choice sang tqsvn/active_profiles.lua. hegemony_active.lua giữ factory, cache và chặn trùng registry. Giữ 20 policy chuyển bài và 7 policy tiêu ký tại hegemony_view_as.lua và hegemony_marks.lua để dùng chung cost, deferredCost và timing. 32 đăng ký skeleton được xét trước. Trong 17 mục còn lại, recast và spear_skill& có xử lý bài, 15 mục giữ lookup và fallback chung. Đây là phân loại owner, không khẳng định mỗi kỹ năng có chiến thuật riêng.
- M4–M5 giữ makeReply, vòng đời request, reuse và lookup tại smart_ai.lua (2.257 xuống 676 dòng). Năm module tqsvn/active_request, play_card, board_cards, selection_requests, responses nhận phụ thuộc từ facade theo thứ tự đó. PlayCard cung cấp duyệt và phát lại phương án chuyển bài. Selection cung cấp thử active cho response. Giữ owner chuyên trách hegemony_requests, equipment và xiangle hiện có. Không đổi luật hoặc pin.
- Khi thêm skill, tra [inventory](SMARTAI_MODULAR_M3_OWNERSHIP.csv) và skeleton trước, đối chiếu alias, prompt, rule và pin. Chỉ thêm owner riêng nếu policy chung không đủ. Kiểm tra nil/false, fallback, thông tin ẩn, lựa chọn và hoàn tác qua handler. Cập nhật flist, ledger và chạy lại regression với gói thực.
- [Ledger phát hành](SMARTAI_MODULAR_M7_AI_LEDGER.csv) ghi 89 tệp thêm, 10 tệp thay. Riêng player.lua giữ kiểm tra cardVisible của p17 qua smartai-m7-player-privacy.patch. Không sao chép nguyên runtime local lên server.

## Kiểm tra

Bằng chứng cục bộ nằm ở scratch/evidence/smartai-close-20261215. Build mặc định gặp 203 ID thiếu so với baseline 78 vì scratch khác pin. Dựng 14 gói bằng git archive theo upstream-baseline.env, cung cấp metadata Git cho bước audio, giữ nguyên audit. Build web qua với TQS_UPSTREAM_ROOT trỏ pins, VITE_TQS_GAME_SAME_ORIGIN_GOOGLE_AUTH=true và VITE_GATEWAY_URL=/gateway.

- npm --prefix game/web run test:smart-ai đạt 22/22, test:prompt4 đạt 5/5, test:card-wire-coverage đạt 6/6. node --test deploy/freekill-native/qa/card-wire-native-source.test.mjs đạt 3/3.
- M6 đối chiếu pin sạch với overlay p17 và delta nguồn. Trên phạm vi ZIP gateway, rollback có 147 khác biệt so với pin, bản phát hành có 237. Xem rollback.csv, release.csv, rebuild.log và rebuild.py. Tái dựng theo inventory ZIP, không chứng nhận build độc lập toàn bộ native từ pin. Bộ SmartAI trên cây phát hành tái dựng đạt 22/22.
- Thử core 9903bd839d7482ab3ef27ba620a7c39da9d54d4c từ 3c40e0f8dc54608a3b862c0cfcad80e5e61f5e02. PORT ltk/server/room.lua sau xung đột bằng cách thêm prompt mặc định $ChooseCard và giữ trường thứ tư skill_name. KEEP các owner AI. JoinServer.qml ngoài phạm vi web. 22/22 trên cây Lua thử riêng. Không thay pin chính thức, không suy rộng sang HEAD.
- Linux cold boot Lua 5.4 với DB mới trong mạng tách biệt, manifest 5.685 mục khớp, TCP và UDP mỗi loại 12/12. Gateway staging kiểm CRC, hash và delta. Đã dọn QA. Khi chuyển bản không có phòng, trận hoặc kết nối native. Gateway và tunnel liên tục. Sau phát hành kiểm PID, binary, SQLite 6/6, health, WSS challenge, manifest và ZIP công khai. Web khớp version.json, index.html, JS chính và sw.js.

## Định danh và khôi phục

- Pages 8768eeb7, build e2b54cce2936f5660c7cee40a578d4ee1dcf89c45e0be3f56c59ef6681ff941e. Native tqsvn-native-release-181f3b8f-smartai, MD5 181f3b8ff61c687cc3c6ea1c1d62cfa5. Bundle e4098a05e36c440e có 5.435 tệp. Binary giữ SHA-256 69d29ff30d927d45561087102e7e2bed68fb373b0a165dfa3880ae9368fcab17.
- Kiểm lại từ root bằng lệnh dưới. Script xác thực SHA-256 của cả hai ZIP trước khi so từng tệp.

```sh
D=scratch/evidence/smartai-close-20261215
python3 deploy/freekill-native/qa/smartai-m7-verify.py "$D/old.zip" "$D/new.zip"
```

- Bản trước là Pages 126f89f0 và tqsvn-native-release-bbd1319b-p17, bundle af187ec118f78dae. Bản sao lưu và quy trình chuyển bản ở /opt/freekill-hegemony/backups/smartai-20261215-181f3b8f trên máy native. Khi cần rollback, lấy khóa vận hành, kiểm tra hết phòng và kết nối, sao lưu DB hiện hành, dừng native, giữ DB hiện hành nhất quán như hàm rollback trong activate-drained.sh, đổi symlink về p17 rồi khởi động. Kiểm tra manifest, WSS và SQLite. Khôi phục Pages cũ nếu cần. Không chạy lại script chuyển bản theo chiều tiến để rollback. Chưa đảo bản trực tiếp trên production.
- Không chạy thêm trận, đo hiệu năng hay A/B theo yêu cầu. Chưa kiểm OAuth, thiết bị thật hoặc GameOver trên production đợt này. Hai packet observer lịch sử chưa đủ dữ liệu quy nguyên nhân. Không đánh dấu toàn bộ G0–G7 thực nghiệm PASS.
