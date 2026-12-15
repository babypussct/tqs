# SMARTAI-MODULAR M3a.3 — Resource Equivalence Protocol V1

08/12/2026 — P0 thiết kế protocol trước batch qualification tiếp theo. Phạm vi ban đầu là `ld__xingzhao` equip main/deputy và 9 resource strata đã phát hiện, sau đó áp dụng cùng phương pháp cho workload còn thiếu khi có fixture hợp lệ. Exact M3a.2 candidate theo quyết định A là control nội bộ. Protocol này chưa chứng nhận Resource Equivalence, Matched Baseline hoặc G5; migration và production tiếp tục LOCKED.

## 1. Identity và dữ liệu đầu vào

- Exact source identity SHA256 `18c6d5f90b46348eadd134478f475bf4311bdf3a7bedfbe9a37045d404f0650c`, native binary SHA256 `6432e4d7a05067ecf885c3d58c63f4f8bc8916c8ef92126a54b05ecd65b5cb0e`. Giữ core/hegemony pin, package manifest, native build, rule, config và runtime exact control. Mọi thay đổi đo là QA-only overlay mới, ghi diff và hash; không sửa AI/rule/pin.
- Input đã tái kiểm bằng `verify-source.py`, `reproduction-repeatability-20261208/review.py` và `matched-baseline-20261208/review-progress.py` dưới `scratch/evidence/smartai-modular-m3a3-preflight/`. Report repeatability SHA256 `72375b0cf5b5752b1e23d869dc1c273d2839f88e4d24acfa81c4ff03d99362dc`, progress 122 SHA256 `7e8e6f06b918c6e77ba4566569db2191bf5e19fbee53fc0a5accc7e5768e13f9`, qualification review SHA256 `73e1e793b695dbb632113c6b11e1b8ba90c84603bca3386b302b8911bbb39d00`.
- 20/20 batch mới, 18/18 controlled cộng pilot, 11/18 actual intervention, 122/122 discovery và 4 supplemental plain. Evidence trước V1 dùng cho discovery/coverage/ước lượng biến thiên sơ bộ. Giữ nguyên mọi attempt. Không đưa số liệu cũ vào kiểm định V1 vì thiếu CPU decision, RSS baseline và điều kiện host đã đăng ký trước.

## 2. Workload eligibility

Khóa stratum theo fixture ID/slot, semantic input, ordered offer fingerprint/count, output/score, rule-effect fingerprint (cost, damage, shield/HP, history, distance, siege, draw/discard), request metrics và toàn bộ sorted command records (total, fallback, invalid, reason, detail). Seed, semantic roster/hands/deck, execution config, source/manifest và fixture hash phải khớp plan. `7/1` và `7/2` là strata khác; A/B/C tương ứng offer `0c422e67`/`238db067`/`6742b3e7`. Không gộp B/C dù output giống. So ordered trace và effect đầy đủ, không chỉ các hash offer trong bảng.

Ba lane trên cùng control, dùng chung instrumentation tối thiểu để nhận diện workload:

- **N (Natural)** — không cài thêm RoomScene observer, giữ map tự nhiên.
- **O (Observer)** — RoomScene hook đọc map, xác minh natural/measured order giống nhau, không thay Photo object/map.
- **C (Controlled)** — cùng hook, tái dựng map theo order đã quan sát, kiểm identity/key set, expected order và actual effect; giữ nhãn actual intervention hoặc no-op order. Báo riêng hai nhóm intervention, không suy diễn B no-op thành evidence về chi phí đổi thứ tự. Khi subgroup chưa có counterpart đủ điều kiện, kết luận cho subgroup OPEN.

Contrasts chính O/N (overhead observer), C/O (chi phí bổ sung của control), C/N (tác động tổng). Cả ba phải đạt trên từng stratum cần dùng C thay N. Chỉ so các attempt có lifecycle hoàn chỉnh, manifest exact, valid reply/rule effect, zero invalid và worker errors, đủ metric và cleanup. Unmatched/failed/missing metric vẫn nằm trong attempt ledger, không thay seed hay loại mẫu theo resource. G5 của migration về sau cần matched control/candidate riêng; protocol này chỉ xác nhận khả năng dùng lane cho control nội bộ.

## 3. Measurement contract

| Endpoint | Cách đo và đơn vị |
| --- | --- |
| Decision wall latency | Một `actualReply` thật của request mục tiêu mỗi fresh run. Đồng hồ monotonic tại cùng boundary trước/sau call, µs; kiểm clock resolution/overhead. Giữ `fk.GetMicroSecond()` cũ (socket.gettime) chỉ để bridge diagnostic. Không tính bot pacing, log sau call hay setup vào decision wall. |
| Decision CPU | CPU time của Lua worker thực thi `actualReply`, user+sys hoặc `os.clock()` đã xác nhận clock/resolution của worker, µs. Bao gồm observer hook trong measured call. Không dùng wall latency hay CPU whole-run chia request để gọi là CPU của decision. |
| Workload CPU | User+sys từ `/usr/bin/time -l` như lịch sử (giây, độ phân giải 0,01 s); xác định phạm vi accounting thực tế bằng preflight. Ghi thêm CPU process tree (native + Lua workers) cùng boundary, thu cả worker đã thoát bằng accounting thích hợp, tránh đếm trùng child usage. Báo CPU/run và CPU/run chia total request như chỉ số amortized, cùng denominator. Nếu thiếu worker accounting, đánh dấu endpoint process-tree missing. |
| RSS | Native peak RSS từ `/usr/bin/time -l` (bytes) giữ riêng để tương thích lịch sử. Thu RSS native/worker tại barrier sau setup trước target call, sampled process-tree RSS trong cùng cửa sổ workload, peak và peak−baseline theo cùng phạm vi. Dùng tổng RSS các PID riêng biệt, ghi rõ shared pages có thể đếm lặp. Không gọi sampled peak là HWM thật. Ghi interval 20 ms, kiểm độ nhạy 10 ms trong preflight; ghi HWM native/worker nếu lấy được. Nếu sampler không thấy worker hoặc baseline thì missing, không nội suy. |
| Observer overhead | So trực tiếp O/N, C/O, C/N trên matched workload. Đo bổ sung thời gian phần observer-only và map-rebuild bên trong hook ở block diagnostic riêng bằng clock đã kiểm; log ngoài timed boundary. Không trừ overhead ước tính khỏi kết quả chính. Natural vẫn chứa trace/score wrapper chung; kết luận chỉ về overhead bổ sung của hook, không suy ra chi phí tuyệt đối của toàn bộ QA instrumentation hoặc production. |
| Summary | Mỗi lane và stratum báo n independent runs, median, nearest-rank P95, min/max, SD, IQR/MAD (nếu đủ), individual values, CPU/RSS scope, CI và missing count. Per-command request count giữ đầy đủ; một run có một target latency, P95 qua các run. Không coi nhiều request trong một room là các lần lặp độc lập. |

Cả ba lane dùng cùng timer/sampler, trace wrappers, log level, output policy và lifecycle. Diagnostic thêm timer trong hook phải có revision/hash và không nhập primary measurement. Preflight riêng xác minh measurement observer không đổi trace, command mix hoặc RNG/behavior có thể kiểm, clock không âm/nhảy, CPU accounting, PID lifetime, RSS scope, sampler overhead và cleanup. Nếu chưa đạt, P1 chưa được chạy như qualification; không giả định runner hiện tại đã có các metric mới.

## 4. Equivalence margins (prospective V1)

Đây là budget kỹ thuật chọn trước khi thu V1 data. Latency/decision CPU ±10% là giới hạn thực dụng cho instrumentation trên cùng algorithm/workload; CPU workload ±0,05 s và RSS ±1 MiB dựa trên allowance đã dùng trong M3a.2 V2. Các budget không được fit theo chênh lệch quan sát của 9 strata, không phải cap performance tuyệt đối của migration. Không áp cap 1.641 µs của historical M3a.2 sang equip M3a.3. Giữ mọi nghĩa vụ M3a.2/M6 riêng.

| Primary endpoint | Margin hai phía cho mỗi contrast |
| --- | --- |
| Target decision latency median, P95 | Ratio B/A trong [0,90; 1,10] |
| Target decision CPU median, P95 | Ratio B/A trong [0,90; 1,10] |
| CPU workload median (legacy và process-tree) | B−A trong ±0,05 s; chỉ số amortized cùng denominator có margin ±0,05 / total requests s/request |
| Native peak RSS median | B−A trong ±1.048.576 B |
| Process-tree RSS baseline, sampled peak, delta (median mỗi metric) | B−A trong ±1.048.576 B |

A là lane reference của contrast, B là lane so sánh. Dùng khoảng tin cậy 90% hai phía cho equivalence (alpha 0,05 mỗi phía). CI phải nằm **hoàn toàn bên trong** margin cho mọi primary endpoint và mọi contrast liên quan. Nằm ngoài hoặc cắt margin không đủ PASS; CI hoàn toàn nằm ngoài một phía ghi incompatible, còn lại inconclusive/OPEN. Không dùng p>0,05, chênh lệch median nhỏ, n≥3 hay point estimate trong margin để kết luận tương đương. Đánh giá cả hai phía để phát hiện instrumentation thay đổi timing/GC/scheduling theo hướng giảm bất thường. Zero/missing clock readings khiến ratio ineligible cho đến khi measurement được sửa. Báo max/P95 CPU workload, RSS và outlier riêng, giữ toàn bộ raw values. G5 freeze về sau còn phải chốt absolute caps riêng theo stratum trước candidate.

## 5. Sampling, CI và sample-size freeze

1. Mỗi attempt là fresh native process/room/DB, cùng host ARM64, OS/kernel, Lua/toolchain, CPU/power/thermal policy, resource limits, runtime digest, seed/config, pacing, collector, stdout và lifecycle. Ghi trạng thái power/thermal/load, free disk và clock/collector revision trước/sau block; chạy tuần tự, không chạy workload nặng đồng thời. Giữ cold-process contract. Warm-up: chạy một lượt mỗi lane/slot sau host preflight, ghi đầy đủ như calibration warm-up, loại khỏi inference theo plan, không bỏ request đầu của các lượt chính. Sau gián đoạn host phải tạo block mới.
2. Trước từng batch ghi immutable plan với exact fixture/seed, slot, lane, số attempt tối đa, randomization seed độc lập game seed, lịch permute N/O/C cân bằng theo block, expected hashes, stop rule. Natural/Observer order chỉ biết sau chạy; phân loại exact stratum từ semantic records trước review resource. Controlled order predeclared. Không ép natural, không chọn attempt bằng timing. Báo cả yield theo lane/stratum và các stratum mới; không gọi block là paired sample nếu không match workload. Inference mặc định independent within stratum, không ghép theo thời gian giả định.
3. P1–P5 có mục tiêu coverage tối thiểu n=3/lane theo bảng §6, cho phép bổ sung calibration theo plan riêng. Coverage có thể dùng evidence cũ đúng workload; chỉ data mới cùng V1 contract dùng estimate variance. Thu pilot calibration tối thiểu 30 eligible fresh runs/lane/stratum cần inference, tách khỏi confirmatory. Nếu yield quá thấp hoặc không có natural counterpart, ghi OPEN và predeclare budget mới trước lượt sau; giữ tất cả attempts.
4. CI phương pháp rank distribution-free cho quantile q. Với sorted n values và X~Binomial(n,q), lấy L lớn nhất thỏa P(X<L)≤0,025 và U nhỏ nhất thỏa P(X≥U)≤0,025, interval [x_(L),x_(U)] (1-based; x_(0)=−∞, x_(n+1)=+∞; cho metric dương lower bound 0). Mỗi lane có CI ít nhất 95%; difference CI [B_low−A_high,B_high−A_low], ratio CI [B_low/A_high,B_high/A_low] khi denominators dương hữu hạn. Joint coverage ít nhất 90% cho một contrast. Các gate là intersection-union: chỉ PASS nếu toàn bộ endpoint/contrast PASS, không chọn subset sau đo. Độc lập giữa run, stationarity within stratum là điều kiện; drift hoặc correlation cần review, không tiếp tục dùng CI như thể IID. Với P95, n≥72 mới có thể tạo upper bound hữu hạn theo tail 0,025; đặt floor confirmatory 80/lane.
5. Sau calibration và trước confirmatory, ước lượng precision bằng 2.000 Monte Carlo replicates với seed ghi plan, resample vector metric nguyên run để giữ tương quan endpoint; center từng lane trên shared median (scale dương cho ratio, dịch cho difference), dùng dispersion riêng từng lane. Đây là model lập kế hoạch dưới giả định effect gần 0, không phải bằng chứng tương đương. Kiểm thêm sensitivity P95/variance và observed drift, ghi planning limitations. Thử n=80,120,160,240 mỗi lane; chọn n nhỏ nhất đạt ≥80% joint probability toàn bộ CI gate trong margins ở stratum. Nếu không đủ precision ở 240, hoặc calibration không có variance/tail hợp lệ, giữ OPEN; cần predeclared revision/budget trước lấy thêm dữ liệu, không nới margin để lấy PASS. Chốt n, attempt cap (tính từ yield calibration, ghi rõ), plan hash và analysis script hash trước confirmatory. Không dùng calibration làm confirmatory hoặc thêm run sau khi xem CI. Không dừng sớm vì resource đẹp/xấu; được dừng vì lỗi lifecycle/identity/host hoặc hết cap, ghi OPEN/FAIL phù hợp.
6. Một block confirmatory thiếu n do mismatch/yield cap, lỗi measurement hoặc host drift không đủ kết luận. Tất cả 3 contrasts, endpoint và stratum cần dùng cho controlled substitution phải PASS; otherwise dùng natural-only matched baseline nếu coverage đủ và review riêng, hoặc giữ G5 OPEN. Không suy diễn từ equip sang các fixture chưa qualification.

## 6. Thứ tự và coverage deficit đã tái lập

| Priority | Slot/order/mix | N hiện có | O hiện có | C hiện có | Thiếu N/O/C để n≥3 |
| --- | --- | ---: | ---: | ---: | --- |
| P1 | Main B 7/1 | 3 | 2 | 3 | 0/1/0 |
| P2 | Deputy B 7/1 | 4 | 1 | 3 | 0/2/0 |
| P3 | Deputy A 7/1 | 1 | 1 | 3 | 2/2/0 |
| P4 | Main C 7/1 | 0 | 0 | 3 | 3/3/0 |
| P4 | Deputy C 7/1 | 0 | 0 | 3 | 3/3/0 |
| P5 | Main A 7/1 | 3 | 0 | 2 | 0/3/1 |
| P5 | Main A 7/2 | 0 | 0 | 1 | 3/3/2 |
| P5 | Main B 7/2 | 0 | 1 | 0 | 3/2/3 |
| P5 | Deputy B 7/2 | 1 | 1 | 0 | 2/2/3 |
| **Total** | **9 strata** | | | | **16/21/9 = 46** |

P1–P4 cần 19 eligible samples (8 N, 11 O); P5 còn 27 (8 N, 10 O, 9 C). 46 là deficit lower bound của các strata đã biết, không phải attempt budget hoặc statistical sample size. Stratum mới phải ghi và cập nhật coverage. P6 review 5 missing pilot fixtures, 30 behavior singleton, 40 resource singleton ở discovery 122 và các gap mới; không đóng gate nếu còn thiếu workload cần thiết. P7 đánh giá Resource Equivalence bằng V1 confirmatory evidence; P8 Matched Baseline và G5 freeze theo từng exact workload, lập absolute thresholds trước migration, giữ M6 obligations.

## 7. Evidence và trạng thái

Thư mục mới cho từng revision/batch, không overwrite 122 discovery, pilot, repeatability hay source identity. Trước chạy đóng băng protocol SHA256, source identity, manifest, binary, sanitized config hash (không hash/lưu giá trị secret), overlay/runner/collector/review scripts, schedule và environment metadata. Mỗi attempt ghi ID, lane, order/actual intervention, matched key, metric units/scope, raw metric values, status, lifecycle, cleanup và SHA256 log/manifest. Chỉ lưu sanitized QA metadata; không raw hand/general/card/target IDs, credentials, tokens hay raw exception. Verify report tái lập từ artifacts và plan, kiểm inventory/attempt count, SHA256, missing data, port/PID cleanup. Giữ exact control source digest qua pre/post run; không promote hay deploy.

P0 thiết kế: protocol V1 đã ghi phương pháp, margins, CI, sampling, identity, priority và stop rule. Measurement readiness vẫn OPEN: runner cũ chỉ ghi một `elapsed_us`/run và `/usr/bin/time -l`, chưa đo CPU decision/RSS baseline/process-tree, clock hiện dùng `socket.gettime`, observer nằm trong `actualReply`. Bước thực thi kế tiếp là QA-only measurement preflight, validate collector và analysis script (bao gồm CI rank, scope, zero/missing, workload mismatch, integrity), rồi freeze executable plan trước P1. Chưa có V1 native data. Không đánh dấu Resource Equivalence hay G5 PASS từ thiết kế này.
