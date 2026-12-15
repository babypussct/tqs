# SMARTAI-MODULAR M2d.7 — Trạng thái của người trả lời

Sáu owner đăng ký exact key ở Registry qua `earlyInvokePrompt`, sau các nhóm shared offer và trước `contextualOffer`. Boolean tại key khớp kết thúc dispatch. Các prompt dùng bài, board choice và generic follow-up tiếp tục theo đường gọi hiện hành. Canonical invoke profile và reveal profile giữ như trước.

| Canonical | Exact invoke prompt | Điều kiện giữ nguyên |
| --- | --- | --- |
| `heg__fangzi` | `#heg__fangzi-invoke` | Phó của AI còn ẩn và hand < 2. |
| `zhaoran` | `#zhaoran-invoke` | Hand ≥ 3 và Play phase có lựa chọn hữu ích theo shared policy. |
| `ld__lianpian` | `#ld__lianpian-invoke` | Hand + 1 < max HP. |
| `nos_heg__shenzhi` | `#nos_heg__shenzhi-invoke` | Bị thương, hand ≥ HP và shared weakPlayPhase. |
| `ol__huishi` | `#ol__huishi-invoke` | Số ở field 4 ≥ 5, giá trị không hợp lệ dùng 0. |
| `ol_heg__shantong` | `#ol_heg__shantong-invoke` | Có bài sát thương trong hand của **người nhận request**, có thể là đồng đội khác với chủ kỹ năng. |

KEEP 6 rule tại exact pin trong [review contextualOffer](SMARTAI_MODULAR_CONTEXTUAL_OFFER_REVIEW.md). PORT 8 đường dẫn AI và một overlay projector theo [ledger](SMARTAI_MODULAR_M2D7_AI_LEDGER.csv).

Pilot Chiêu Nhiên M2d.6 phát invoke thật rồi V1 từ chối `@zhaoran-phase` vì bảng chất bài chưa có schema. Projector hiện xác thực đúng tên chất và `log_nosuit` đọc từ producer pin, trên SetPlayerMark và reconnect. Probe 47 ca và guard cập nhật predecessor PASS. Control đã sửa projector giữ 90/90 file AI M2d.6. Matched baseline và candidate dùng cùng projector.

## Evidence

- Pilot trên control 22/22 qua rule thật. Phóng Tứ dùng Giả Nam Phong chủ wild và kiểm hai trạng thái phó. Các skill còn lại kiểm chủ/phó và ngưỡng ra quyết định. Tuệ Thức phát ArrangeCards thật ở nhánh đồng ý. Thiện Thống hỏi ghế đồng phe đã lộ và xác minh ẩn tướng khi đồng ý.
- Baseline `scratch/evidence/smartai-modular-m2d7-preflight/`, 22 ca × 3 lượt, matched baseline 66/66. Ngưỡng được freeze trước khi thay AI, SHA256 `436946855ba9836aca266dcc7899edee17e8f517dd683e95f8f029a868385301`.
- Candidate 96/96 AI Lua, syntax 8/8, SmartAI 17/17, Prompt4 5/5, Card Wire coverage 6/6, exact audit 419 requests, 0 missing skill, 0 failure. Native 66/66 quyết định và 66/66 lượt hiệu ứng, 0 invalid/worker error.
- G5 screening 22/22 median và 66/66 vị trí CPU/RSS sau đối chứng. Mẫu Tuệ Thức phó khác command mix được giữ log và chạy bù đúng mix. Phóng Tứ đã lộ phó từng đo CPU 0,96 s và 0,99 s trên ngưỡng 0,94 s. Bốn cặp đo xen kẽ có cùng fingerprint, command mix và ngưỡng cũ PASS ở cả hai lane. CPU candidate 0,91–0,93 s. Median CPU worker riêng phase control 9,09 ms và candidate 9,30 ms. Đây là kết quả screening đã đối chứng; hai mẫu vượt ngưỡng nằm nguyên trong evidence. `g5-profiled-disposition.json` SHA256 `6b1145dc66c909ac1f7d0d1f2bc5db75b3fc972246e84f87f3d513ae04c1af26`.
- Packaging PASS từ 5.588 file pin + ledger, QA manifest 5.650 mục MD5 `2a805aa2dd0796e35c683def324d4670`; QA/release Gateway ZIP 5.400 file mỗi gói. Tái dựng và rollback M2d.6 byte-equal. QA tree SHA256 `98449ed30aada3dcbd0a095f402cc6c431255dbc137a9c9ccd65e0559a17386f`, release tree SHA256 `b70331ba5960b4f1cd12ee4fff8795d0c3482412d5c8645ea964e9293cc80925`.
