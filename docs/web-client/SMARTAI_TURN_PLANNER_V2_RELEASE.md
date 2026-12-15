# Turn Planner V2 • 15/12/2026

Đã phát hành trên tqsvn.pages.dev từ working tree 48ed5baa có thay đổi chưa commit. [Thông báo người chơi](THONG_BAO_SMARTAI_2026-12-15.md) chưa đăng ra kênh cộng đồng.

## Phạm vi và giới hạn

- Core 3c40e0f8dc54608a3b862c0cfcad80e5e61f5e02, Hegemony e8d93acd34a357f96b0105aef7d661708c211626. [Ledger 5 tệp](SMARTAI_TURN_PLANNER_LEDGER.csv) ghi trước và sau M7. Giữ binary native 69d29ff30d927d45561087102e7e2bed68fb373b0a165dfa3880ae9368fcab17 và các overlay quyền riêng tư.
- PlayCard trong new_heg_mode thu thập reply vật lý từ strategy. Hook strategies/card_skill.lua giữ các lựa chọn hợp lệ chung default_equip_skill để vũ khí không bị loại sớm vì giá trị đơn lẻ. logic.lua dành riêng Tửu đã tiêu hao khi mô phỏng Hưởng Lạc. Không thay đổi luật.
- tqsvn/turn_planner.lua so thứ tự tối đa 7 lựa chọn và tối đa 8 tổ hợp chuẩn bị cho mỗi trong 3 phương án Sát. tqsvn/attack_setup.lua xét tầm đánh dự kiến, giáp, chất bài, số bài công khai, hiệu quả phá bài và cơ hội liên kích. Tối đa 6 mô phỏng bổ sung cho nhánh mở tầm. Chỉ gửi hành động đầu, kiểm tra lại qua request sau. Khi HP ≤ 1 giữ chiến thuật cũ.
- Xác suất Thiểm, Vô Giải và cứu người là trọng số ước lượng khi cân nhắc phá bài, không phải tỷ lệ đo được. Tầm đánh sau thay trang bị là dự báo, không đảm bảo mô hình hóa đủ mọi kỹ năng. Không chứng nhận tỷ lệ thắng, hiệu năng, full-match, OAuth hay thiết bị thật.
- Web có mô tả Quân Lệnh và hiển thị đồng đội tử trận cùng phe thắng. Không thay thống kê native. Giữ luật Thiên Lộc cấp kỹ năng Quân Chủ.

## Phát hành và khôi phục

Bằng chứng cục bộ trong scratch/evidence/turn-v2-20261215. Web build với TQS_UPSTREAM_ROOT trỏ pins của smartai-close-20261215, VITE_TQS_GAME_SAME_ORIGIN_GOOGLE_AUTH=true, VITE_GATEWAY_URL=/gateway. Pages 42c1c7ac, build 513e90523a5c5ef28c6640bd583acfc47323d474f9069f9421feb7771d555e51. Alias khớp version.json, HTML, JS, CSS và SW. Shop dpl_Gp69KcJN5KhoWxhgzni6DckyeqLL Ready đúng HEAD, không có delta Shop. Gateway giữ nguyên và khớp checksum.

Native 82d5601e-turn-v2, manifest 82d5601ee48c7ae28559fcd9ad00cf99 gồm 5.687 mục. Bundle 63935693d6c2623a, SHA-256 a1aca172177d79219e4be558f3040d105d22f9282514193bad2531a58cbcfb8a. Đã tải ZIP public và so byte 5.437 tệp với M7 cộng delta. Kiểm lại từ root bằng lệnh sau trên source phát hành.

```sh
V=scratch/evidence/turn-v2-20261215
python3 "$V/reconstruct.py" scratch/evidence/smartai-close-20261215
```

SmartAI 22/22 cả local và cây đóng gói, Prompt 4 5/5, choices/store/Card Wire 64/64, Vietnamese 4/4 đợt giao diện. typecheck và build PASS. Cold boot cô lập TCP và UDP mỗi loại 12/12. Không trận, phòng hoặc kết nối native tại cutover. PID và binary đúng, SQLite 6/6, cleanup, health và WSS challenge PASS. Không khởi động lại gateway hay tunnel.

Rollback dự phòng về Pages 8768eeb7, native 181f3b8f-smartai, bundle e4098a05e36c440e. Backup và script gốc lưu tại /opt/freekill-hegemony/backups/turn-v2-20261215-82d5601e trên máy chủ. Khi rollback lấy khóa vận hành, chờ hết người và phòng, sao lưu DB hiện hành rồi dừng native, bảo toàn DB hiện hành theo hàm rollback của activate-drained.sh, đổi symlink và kiểm lại native, gateway, WSS, SQLite. Không chạy script theo chiều tiến để rollback. Không đảo bản live trong lần này.
