# Phát hành đầy đủ Production — Đồng bộ hiển thị lá bài, Hợp Tung, SmartAI Horizon & Pregame • 15/12/2026

Đã commit, push lên `origin/main` (`efc41b2248f80142b2859cb77997c16ae56c628b`) và triển khai đầy đủ trên production cho TQSVN Web, Native/Lua runtime, Gateway và TQSShop.

## Phạm vi đã lên production

- **Đồng bộ hiển thị lá bài Quốc Chiến (`game/web/`):** chiếu đầy đủ metadata từ Lua (`type`/`subtype`/`color` gồm `NoSuit = 5`, tầm đánh động `range`, cự ly tọa kỵ `uiName`, `virtName`, dấu bài `marks` gồm `@@alliance-public` "Hợp", `specialSkills`, `dynamicName`/`dynamicDesc`, `prohibitReason`, `cardTip`); sửa tên/mô tả chuẩn nguồn (`sa__blade` = `Thanh Long Yển Nguyệt Đao`, `:imperial_order` `không do sử dụng`, giữ nguyên `heg__nullification` = `Vô Giải Khả Kích · Quốc`, gỡ rút gọn sai luật ở `vietnamese.ts`); gỡ nhãn góc trên-phải tự đặt che ảnh gốc; dựng `CardDetailSheet` theo `CardDetail.qml` với rich text JSX an toàn và liên kết `<a href=':rare_treasure'>Kỳ Trân</a>` có nút quay lại; mở xem chi tiết bằng chuột phải/nhấn giữ trên bài bị khóa, hộp thoại, trang bị và vùng phán xét; sửa `sortHandcards` đúng `DashboardModel.qml`.
- **Native / Lua Runtime (`17` tệp delta từ [SMARTAI_ALLIANCE_LEDGER.csv](SMARTAI_ALLIANCE_LEDGER.csv)):** bao gồm SmartAI Deck Review, SmartAI Horizon P0–P2 (`hs__liegong`, `horizon.lua`, `weapon_tactics.lua`, `axe`/`triblade`/`halberd`), và Hợp Tung (`alliance.lua`, `tqsvn_card_marks.lua`, gửi lại dấu `@@alliance-public` trong `gameflow.lua`/`movecard.lua`, `tqsvn/skills/alliance.lua`). Giữ nguyên pin Core `3c40e0f8dc54608a3b862c0cfcad80e5e61f5e02`, Hegemony `e8d93acd34a357f96b0105aef7d661708c211626`, binary native `69d29ff30d927d45561087102e7e2bed68fb373b0a165dfa3880ae9368fcab17` và toàn bộ guard Card Wire v1 của bản Turn Planner V2.
- **Git & TQSShop:** gộp đầy đủ thay đổi chờ (PREGAME M1–M7.5, SmartAI Modular M0–M7 / Turn Planner V2 / Horizon / Hợp Tung, Quân Lệnh / thắng theo phe, hiển thị lá bài) vào `origin/main` (`efc41b22`).

## Xác minh & đối chiếu production

Bằng chứng cục bộ lưu tại `scratch/evidence/card-display-alliance-20261215/`.

- **TQSVN Web (`https://tqsvn.pages.dev` & `https://d9ce0e45.tqsvn.pages.dev`):**
  - Build với `TQS_UPSTREAM_ROOT=$PWD/scratch/evidence/smartai-close-20261215/pins`, `VITE_TQS_GAME_SAME_ORIGIN_GOOGLE_AUTH=true`, `VITE_GATEWAY_URL=/gateway`, triển khai từ `game/web/` kèm `Functions bundle`.
  - `buildId` = `swVersion` = `cff6db7d5e2afee34e069852c21e0a6704b973d0351f2231b6d3859d4ca46736`.
  - Khớp byte-for-byte 5/5 trên cả hai URL: `version.json` (`f43c187021db`), `index.html` (`33ea8cc92f8c`), `assets/index-lSa7oHgD.js` (`824385b9b93b`), `assets/index-B1JBqYAp.css` (`2ce8e6852929`), `sw.js` (`f52d74a19fe4`).
  - `GET /__/auth/handler` → `200` (`cache-control: no-store`), `POST /api/game/session` (không xác thực) → `401`.
- **Native Server & Lua Bundle (`/opt/freekill-hegemony/current`):**
  - Release: `tqsvn-native-release-1aa96b01-alliance-cards`, `flist.txt` MD5 `1aa96b012aba039175c46715011e52fd` (`5.692` mục), binary `69d29ff3...` trên cổng `:9527`.
  - Cold-boot cô lập `unshare --net` PASS: `flist.txt` khớp byte, `12/12` TCP challenge, `12/12` UDP discovery, Lua 5.4, fresh SQLite DBs.
  - Drained cutover hoàn tất trong `21.644 ms` tại `0` trận, `0` phòng, `0` kết nối; `tqs-gateway` và `tqs-quick-tunnel` giữ nguyên `InvocationID`; SQLite `6/6` `PRAGMA quick_check` ok; dọn sạch stage tạm.
  - Public Gateway: `/gateway/healthz` = `ok`, `/gateway/manifest.json` (`bundleHash=6d05b8bcb271d65d`, `fileCount=5442`, `cardWireVersion=1`), tải `bundle.zip?v=6d05b8bcb271d65d` (`zipSha256=22c5253027d3e2f0590dbc8d938fdc6d9b6730ea64672bc667e26f33bf20a04c`) và đối chiếu khớp **5.442/5.442 tệp byte-for-byte** gồm đủ 17 tệp delta.
  - Public WebSocket `wss://tqsvn.pages.dev/gateway/ws` (`Origin: https://tqsvn.pages.dev`): HTTP `101` + nhận challenge `NetworkDelayTest` (`458` bytes).
- **Gateway (`/home/ubuntu/tqs-gateway`):** khớp 6/6 SHA-256 với `game/gateway/`, `diff -ru gateway/src game/gateway/src` sạch, `npm --prefix game/gateway test` PASS.
- **TQSShop (`https://tqsshop.vercel.app`):** Vercel auto-build từ `efc41b22` → `dpl_2ncYTGKmJ1ssHByTs87SHM9kCNfX` (`https://tqs-2j0c4wfo5-babypusscts-projects.vercel.app`) trạng thái `Ready`, HTTP `200`.
- **Kiểm thử trước phát hành:** `test:pipelines` 14/14, `test:build-safety` 8/8, `check:build`, `typecheck:all`, Shop tests + build/clean/rebuild (`dist/` gốc nguyên trạng), `check:upstream-baseline`, `test:smart-ai` 23/23 (cả local và cây ứng viên đóng gói), `test:prompt4` 5/5 (cả 2 cây), đủ unit tests web + full `game/web run build` (6 audit), `test:e2e:auth-popup`, `test:e2e:pwa`, `test:e2e` 46/46, `test:e2e:lua` 81/81 PASS.

## Rollback

- Bản sao lưu rollback trên máy chủ lưu tại `/opt/freekill-hegemony/backups/alliance-cards-20261215-1aa96b01/` (gồm `rollback-db`, `delta.json`, `summary.json`, `gateway.sha256`, `verify.py`, `activate-drained.sh`).
- Rollback Native về `tqsvn-native-release-82d5601e-turn-v2` (`md5=82d5601ee48c7ae28559fcd9ad00cf99`, `bundleHash=63935693d6c2623a`) và Pages về `42c1c7ac.tqsvn.pages.dev` nếu cần; luôn bảo toàn DB mới nhất từ `current/server/` khi chuyển symlink.
- Chưa thực hiện kiểm thử trực tiếp trên thiết bị vật lý (iOS Safari / Android Chrome) hoặc full-match benchmark native trong đợt phát hành này.
