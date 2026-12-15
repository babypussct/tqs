# SMARTAI-MODULAR M2d.9 — Chi phí và điều kiện chiến thuật

Ba owner đăng ký exact prompt trong early Registry, giữ field 3 và boolean tại key khớp. Canonical invoke/reveal profile và generic follow-up giữ theo M2d.8.

| Canonical | Invoke prompt | Predicate giữ nguyên | Rule và follow-up |
| --- | --- | --- | --- |
| `liyu` | `#liyu-invoke` | Địch rỗng tay có trang bị, AI HP ≥ 3 và giữ ít nhất hai Sát. | Damage từ Sát, board choice và `#liyu-ask` chọn đích Đấu. |
| `lieren` | `#lieren-invoke` | Địch và AI giữ ít nhất một lá có số ≥ 10. | Damage từ Sát, Pindian rồi board choice theo kết quả. |
| `ty_heg__shejian` | `#ty_heg__shejian-invoke` | Địch, AI tối đa một lá và `weakPlayPhase`. | TargetConfirmed đơn đích, choice và chọn bài generic. |

Exact pin/rule/blob ghi trong [review contextualOffer](SMARTAI_MODULAR_CONTEXTUAL_OFFER_REVIEW.md). KEEP ba rule đã so byte-equal; PORT năm file AI theo [ledger](SMARTAI_MODULAR_M2D9_AI_LEDGER.csv).

- Pilot native 12/12 qua rule thật. Baseline 36/36 có đủ chủ/phó và nhánh từ chối trên M2d.8. Ngưỡng freeze SHA256 `ee2542b7012cff66ada1abfc696989f99febaf1e966da679b4e95d5f314f8a1b`.
- Candidate 103 AI Lua, syntax 5/5, SmartAI 17/17, Prompt4 5/5, exact audit 419 requests, 0 missing và 0 failure. Native matched/effects 36/36, 0 invalid/worker error. QA manifest 5.657 mục MD5 8c255369778419774acc65894abf8dcb, QA/release ZIP 5.407 file mỗi gói. Tái dựng 5.588 pinned files + ledger và rollback M2d.8 byte-equal PASS.
- G5 đã đóng 12/12 median và 36/36 CPU/RSS theo ngưỡng freeze gốc. Đối chứng bổ sung 18 lượt native (9 cặp), giữ toàn bộ mẫu lệch mix: liyu phó đồng ý có hai cặp hợp lệ 16 request/2 fallback qua hai đợt seed 20261205 (candidate CPU 1,07/1,04 s ≤ 1,09 s; RSS 92.651.520/92.553.216 B ≤ 93.716.480 B); shejian chủ đồng ý có hai cặp profile hợp lệ (0,94/0,94 s ≤ 0,96 s; RSS 89.276.416/89.325.568 B ≤ 90.406.912 B), worker scenario control 28.124/31.174 µs và candidate 30.893/31.000 µs. Final disposition `scratch/evidence/smartai-modular-m2d9-candidate/g5-final-disposition-20261204.json` SHA256 `b3f33574bc2a3de99d889c7250fe31f3babdbb8681802e52170deec2e5af657a`. Các cặp đúng mix đều khớp trace/effects; TCP 19681/9000 và UDP 19681 đã đóng. Fixture chẩn đoán tạm thời, không đổi runtime/rule/pin hoặc ngưỡng.
