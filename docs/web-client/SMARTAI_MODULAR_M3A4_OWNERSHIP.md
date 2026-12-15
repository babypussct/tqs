# SMARTAI-MODULAR M3a.4 — active damage

## 15/12/2026 — Đóng phần logic

Đóng migration hai active profile ở cấp mã nguồn. Registry nạp mỗi owner một lần. heg__chengliu giữ shared.active_damage và lựa chọn đổi trang bị ở hegemony_active. ol_heg__suchao giữ owner riêng, phản kích AskForUseCard do engine điều phối. Không thay luật hoặc pin. Điều chỉnh điểm cứu người thuộc ticket chiến thuật riêng. Thông tin candidate bên dưới là lịch sử. G7 toàn runtime thuộc M6. Không chạy thực nghiệm theo yêu cầu.


## 14/12/2026 — SMARTAI M3a.4 (candidate): Chengliu và Suchao

- Tách đúng 2 active profile `heg__chengliu`, `ol_heg__suchao` vào owner riêng; giữ công thức điểm, shared active_damage, registry precedence, factory, lựa chọn target/material và pin. Rule từ Git pin `e8d93acd34a357f96b0105aef7d661708c211626` khớp blob/SHA256 và runtime 2/2. Chengliu có nhánh swap/repeat; Suchao gây damage rồi cuối phase hồi máu và cho phép Sát phản kích theo luật. Tactic hiện tại chưa tính đầy đủ chi phí hậu kỳ Suchao; cần ticket độc lập sau migration.
- Baseline SmartAI 17/17; candidate SmartAI 17/17, Prompt4 5/5, audit 127/127 decision registration, 419 request sites, 0 missing. Lua 5.4 syntax 4/4, manifest MD5 và SHA256 4/4, git diff --check PASS. Lần đầu gọi luac5.4 lỗi không nằm trong PATH, runtime chưa sửa; đã dùng đường dẫn Homebrew Lua 5.4 và chạy lại PASS.
- Inventory M3 gồm 128 dòng/127 canonical ID. Sửa 4 dòng M3a.1 stale theo owner thực và evidence historical 66/66; 2 dòng M3a.4 candidate có native pending. Còn 39 dòng active_profile cần review migration; tổng 66 dòng mọi surface, ngoài nhóm giữ/review generic. Đây là số dòng review, không phải số kỹ năng cần sửa.
- Evidence `scratch/evidence/smartai-modular-m3a4-20261214/report.json` SHA256 `e7b509ec6ccea50cdd14318165a1e2c048b24adafb53935490eb5e569c2241bb`, ledger `docs/web-client/SMARTAI_MODULAR_M3A4_AI_LEDGER.csv`; lưu before/after bytes và manifest để đối chứng/rollback. Chưa chạy matched native Chengliu/Suchao, chưa kiểm bundle/clean-pin reconstruction/rollback, chưa đóng batch. Không chi phí mới, không commit/push/deploy.
- Tiếp theo: chạy native ca Chengliu damage/swap và Suchao damage/recover/Slash cuối phase trước khi chỉnh chiến thuật Suchao; kiểm full natural match và privacy/latency trong M6.


## 14/12/2026 — SMARTAI M3a.4 native A/B và đóng gói local

- Native ARM64 loopback 4/4 lifecycle PASS, 2/2 matched input/offer/output/score và 2/2 matched effect, tổng 48 AI requests, 0 invalid, 0 worker errors, 4 fallback no_decision (2/lane Suchao). Chengliu score 200, damage 1, choice 1, swap 0 (Cancel); Suchao score 582, damage 3, recover 3, Slash offers/uses 3/3 ở cả hai lane. Fixture fixed hands/roster, extra Play phase và GameOver bounded, không phải full natural match; Chengliu nhánh swap/repeat chưa được quan sát.
- Chengliu control→candidate wall 11,21→11,21 s, CPU user/sys 0,57/0,35→0,58/0,35 s, RSS 91.029.504→91.045.888 B; Suchao 18,27→18,27 s, CPU 0,72/0,39→0,74/0,39 s, RSS 98.222.080→98.107.392 B. Mỗi lane n=1, đây là process aggregate chứ chưa đủ chứng minh decision latency hoặc performance parity.
- Native stage từ frozen M3a.2 + migration M3a.3 + tactical Zaoyun cả hai lane, candidate thêm đúng 4 delta M3a.4; manifest 5.677→5.679 entries, 4 entries đổi/thêm, reverse entry map về baseline exact, 4/4 byte ledger PASS. Native candidate vẫn lệch working-tree flist 32 entries thêm và 97 hash khác ngoài batch; không suy ra whole-runtime parity hoặc clean-pin reconstruction/retarget.
- Gateway actual working-tree ZIP local 5.414 files, 4/4 module/facade/registry SHA256 khớp ledger, flist MD5/bundle hash PASS, không QA package, gateway cleanup PASS; test:bundle 4/4 và git diff --check PASS. Không xác nhận production. Evidence native `scratch/evidence/smartai-modular-m3a4-20261214/native/report.json` SHA256 `21a71d83f8085218562a787fe68ecebf913d246572fae974b60bedb0c0682fa2`, gateway report SHA256 `e220dd91341f7f784a4cedfddb32a7a868b3a5ec47667a73a09c9cb75974de21`. 4 native runs shutdown/ports/temp cleanup PASS.
- M3a.4 migration bounded native & bundle đã xác minh; giữ open Chengliu swap/repeat, full clean-pin reconstruction/rollback và full-match. Việc chiến thuật kế tiếp: Suchao hiện chấm 582 dù ba mục tiêu sống hồi 1 và dùng Sát phản kích, cần chấm lợi ích sau hồi máu/rủi ro phản kích chỉ dựa public state. Kiểm ca quyết định thay đổi và ca đòn kết liễu; không sửa luật/pin, không dùng bài/tướng ẩn, không chi phí mới, không commit/push/deploy.

## 14/12/2026 — Chengliu swap và lặp kỹ năng (bổ sung native)

- Native A/B 2/2 bounded, 18 AI requests, 0 invalid/worker errors, 1 CustomDialog fallback no_decision ở candidate. Cả hai lane AI thực chọn địch mang Jade Seal, đổi trang bị (2 ↔ 1), tiếp tục request theo luật, AI chọn địch khác hợp lệ và thực gây damage lần hai. Tổng 2 damage, 2 choices, 1 swap, 1 repeat request/accepted. Cả hai active request khớp fingerprint input/offer/output/count và điểm 200/180. Không ép reply hay sửa luật. Fixture chủ động thiết lập trang bị, HP/giáp và roster/hands; GameOver bounded, không phải trận tự nhiên.
- Control/candidate CPU user/sys 0,65/0,37 → 0,63/0,35 s, RSS 92.831.744 → 92.717.056 B, wall 11,26 → 11,78 s. n=1/lane, không suy ra decision latency. Manifest 4 delta đúng ledger, reverse map exact. Control shell wrapper lỗi `status` là biến read-only của zsh sau khi runner hoàn tất; log native xác nhận lifecycle PASS và port check sạch; candidate wrapper exit 0. Không thay đổi runtime trong lượt này.
- Evidence `scratch/evidence/smartai-modular-m3a4-20261214/chengliu-repeat/report.json` SHA256 `980018eb706292d58bb45f1708f973856a568deaf9ab026de216d23f04b46c31`. Chengliu cancel và swap/repeat đã có evidence bounded thực. M3a.4 vẫn giữ OPEN cho clean-pin reconstruction/rollback, full-runtime parity và full natural match. Tách ticket chiến thuật Suchao ở `SMARTAI_TACTICAL_SUCHAO.md`.

## 14/12/2026 — Đối chiếu native tự nhiên và gateway sau thay đổi Suchao

M3a.4 đang thực hiện. Không thay đổi owner, registry hoặc ledger AI. Đã đối chiếu lại 4 dòng ledger M3a.4 và delta riêng Suchao. Hai ván cuối hoàn thành tự nhiên, 401 yêu cầu, 391 mẫu sau GameStart, 0 invalid và lỗi worker. Không ghi nhận hiệu ứng Suchao hoặc Chengliu trong các ván tự nhiên. [Bằng chứng vận hành, lỗi và hiệu năng](SMARTAI_NATIVE_FULLMATCH_20261214.md) và [kiểm cứu người Suchao](SMARTAI_TACTICAL_SUCHAO.md) được tách riêng. Gateway working tree và native candidate đều khớp 125 tệp AI, còn khác ngoài AI. Cần thêm ván tự nhiên, kiểm chiến thuật, quyền riêng tư, tái dựng từ pin sạch, retarget và rollback.
