# SMARTAI-MODULAR M2c.1 — Bối Loạn và Luận Đạo

| Canonical | Rule provenance | Surface |
| --- | --- | --- |
| `heg__beiluan` | Hegemony `pkg/jin_zqdl/skills/beiluan.lua`, pin `e8d93acd34a357f96b0105aef7d661708c211626`, blob `955ee361d1cf49d12842d8b9d7d7a9877d5c0e3a` | `Damaged` hỏi `#heg__beiluan-invoke::<source>`. Rule ghi mark và filter bài không phải trang bị. |
| `lundao` | tenyear `pkg/tenyear_huicui/skills/lundao.lua`, pin `91a769c87f48006cce3e1ded90e4a1beb028f7ad`, blob `fc221b3e3da7c6fdeb8f928cabb38a1f12bfa9ec` | `Damaged` hỏi `#lundao-invoke::<source>` khi nguồn có nhiều bài hơn. Chọn bài đi qua handler `AskForCardChosen` chung. Khi nguồn có ít bài hơn, rule rút một lá qua cost tự động. Kinh Hợp có thể cấp skill này. |

Hai prompt cùng dùng quyết định nhắm đối thủ, với ID thứ ba từ prompt. `false` là từ chối dứt khoát. Giữ precedence hiện tại của Marks, accepted custom cost, reveal-after-cost, contextual invoke và skeleton fallback. Bài úp vẫn đi qua opaque sentinel của handler chung. Không chuyển filter, tính hợp lệ, rule damage hoặc luật nhận Kinh Hợp sang module AI.

Fixture chạy một Turn thật, kiểm Bối Loạn bỏ qua sát thương từ đồng minh và áp mark lên đối thủ, Luận Đạo bỏ bài úp khi đối thủ có nhiều bài hơn và rút bài khi có ít hơn. Luận Đạo được cấp trực tiếp qua API engine để cô lập effect sau khi nhận kỹ năng.

## Nghiệm thu

- Baseline M2b.6, 73/73 file AI identity, 24/24 fingerprints và 24/24 effects trong sáu lượt chủ/phó. Ngưỡng chốt trước migration tại `scratch/evidence/smartai-modular-m2c1-baseline-j7wnvxhv/baseline-screening-thresholds.json`, SHA-256 `a89749b525be1f4a95cf195837f5caf6b0bd88eaf4ac53d7bd163ebb97b8bade`.
- Hai owner đăng ký reveal và invoke prompt riêng, dùng chung policy xác định đối thủ. Giữ `false`, thứ tự dispatch và downstream opaque card choice. [Ledger](SMARTAI_MODULAR_M2C1_AI_LEDGER.csv) ghi năm file. Wasmoon SmartAI 17/17, gồm xác nhận fake-cost và từ chối theo prompt, Prompt4 5/5, audit candidate 419 requests/0 missing.
- Candidate `scratch/evidence/smartai-modular-m2c1-candidate-zhakj6fs/`: 24/24 fingerprints và 24/24 effects trong sáu lượt chính, thêm 4/4 quyết định và hiệu ứng khi kiểm tài nguyên. 0 invalid/worker errors, bounded GameOver/cleanup 7/7. G5 8/8 median và tài nguyên 6/6 cùng command mix; một lượt phó chính có thêm fallback CustomDialog ngoài trace.
- Tái dựng từ 5.588 file exact pins + delta khớp candidate và rollback. Manifest QA 5.630 mục, MD5 `3ec16204f78529bbe5c9290982a87bf9`. Hai ZIP QA/release staging khớp 5.380/5.380 file mỗi gói. Xem `comparison.json`, `package-verification.json` và `reconstruction-ledger.json`.
