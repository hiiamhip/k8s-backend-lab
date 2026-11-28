# Module 05: Health Checks & Quản Lý Tài Nguyên (Probes & Resource Limits)

Tài liệu này phân tích cơ chế bảo vệ tính ổn định của cụm Kubernetes thông qua kiểm tra sức khỏe đa tầng (Probes) và kiểm soát tài nguyên phần cứng (Requests & Limits), kết hợp theo dõi biểu đồ thời gian thực trên **Lens**.

---

## 1. Ngữ Cảnh & Vấn Đề Doanh Nghiệp (Business Case & Pain Points)

### 1.1. Các sự cố hệ thống kinh điển khi thiếu kiểm soát
Trong vận hành backend thực tế, nếu không cấu hình Probes và Resources:

```text
SỰ CỐ 1: BẬT TRAFFIC QUÁ SỚM (APP CHƯA SẴN SÀNG ĐÃ NHẬN KHÁCH)
- Các ứng dụng lớn (như Java Spring Boot, NestJS hoặc ứng dụng có tải cache lớn)
  cần từ 15 đến 45 giây để khởi động, nạp model và kết nối Database.
- Khi không có Readiness Probe: Kubernetes vừa bật container lên là lập tức đẩy traffic người dùng vào.
- Hậu quả: Hàng loạt khách hàng đầu tiên nhận mã lỗi "502 Bad Gateway" hoặc "Connection Refused".

SỰ CỐ 2: TIẾN TRÌNH BỊ TREO LUỒNG (DEADLOCK / EVENT LOOP BLOCK)
- Backend bị lỗi logic khóa dữ liệu (Deadlock) hoặc Node.js Event Loop bị nghẽn 100%.
- Tiến trình vẫn tồn tại (PID vẫn chạy, Docker báo container vẫn sống), nhưng KHÔNG THỂ phản hồi HTTP.
- Khi không có Liveness Probe: Kubernetes hoàn toàn không biết app bị treo, tiếp tục gửi request vào
  khiến hàng nghìn kết nối của khách hàng bị timeout vô tận.

SỰ CỐ 3: HIỆN TƯỢNG "HÀNG XÓM ỒN ÀO" (NOISY NEIGHBOR)
- Một Pod phụ (ví dụ: tiến trình xuất file báo cáo) bị rò rỉ bộ nhớ (Memory Leak),
  ngốn cạn 100% RAM và CPU của máy chủ vật lý.
- Hậu quả: Toàn bộ các Pod quan trọng khác (như API thanh toán, xác thực) nằm chung trên Node đó
  đều bị bóp nghẹt tài nguyên hoặc bị hệ điều hành tiêu diệt hàng loạt, kéo sập cả máy chủ.
```

### 1.2. Giải pháp Kubernetes
* **Hệ thống Probes 3 tầng**: `StartupProbe`, `ReadinessProbe`, `LivenessProbe`.
* **Cơ chế phân bổ tài nguyên**: `requests` (cam kết tối thiểu) và `limits` (trần tối đa cho phép).

---

## 2. Lý Thuyết Cốt Lõi: Probes & Quản Trị Tài Nguyên

### 2.1. Phân biệt 3 loại Probe (Health Check)

```text
===================================================================================
                         CHU TRÌNH KIỂM TRA SỨC KHỎE CỦA POD
===================================================================================

[ CONTAINER KHỞI CHẠY ]
          │
          ▼
+---------------------------------------------------------------------------------+
| 1. STARTUP PROBE (Bảo vệ lúc khởi động)                                         |
|    Dành riêng cho các ứng dụng khởi động chậm (Java, ML).                       |
|    Trong lúc Probe này chạy, Liveness và Readiness Probe TẠM THỜI BỊ VÔ HIỆU HÓA.|
+---------------------------------------------------------------------------------+
          │
          │ (Đã khởi động xong - Startup Probe PASS)
          ▼
+---------------------------------------------------------------------------------+
| 2. READINESS PROBE (Sẵn sàng nhận việc?)       3. LIVENESS PROBE (Còn sống?)   |
|                                                                                 |
|    Kiểm tra app đã sẵn sàng nhận request?       Kiểm tra app có bị deadlock?   |
|    - PASS: Giữ IP trong Service Endpoints.      - PASS: Tiếp tục hoạt động.    |
|    - FAIL: TẠM NGẮT IP khỏi Service             - FAIL: KILL CONTAINER VÀ       |
|      (Không gửi traffic, Pod vẫn sống!).                KHỞI ĐỘNG LẠI (Restart)|
+---------------------------------------------------------------------------------+
```

### Bảng đối chiếu chi tiết 3 loại Probes:

| Tiêu chí | Startup Probe | Readiness Probe | Liveness Probe |
| :--- | :--- | :--- | :--- |
| **Câu hỏi bản chất** | Ứng dụng đã nạp xong mã nguồn và config chưa? | Ứng dụng có đang kết nối được DB để nhận việc không? | Tiến trình còn phản hồi hay đã bị đóng băng/treo luồng? |
| **Hành động khi Thất bại** | Tiêu diệt và restart lại container. | **Ngừng gửi traffic** vào Pod (tách IP khỏi Service). | **Tiêu diệt và restart** lại container ngay lập tức. |
| **Điểm lưu ý sống còn** | Đặt `failureThreshold` đủ lớn để app khởi động xong. | Nên kiểm tra các phụ thuộc thiết yếu (Database, Cache). | **TUYỆT ĐỐI KHÔNG ping Database ở đây** (tránh sập domino). |

---

### 2.2. Requests vs Limits và Mã Lỗi OOMKilled (Exit Code 137)

* **`requests` (Mức cam kết tối thiểu)**:
  * Được thành phần `kube-scheduler` dùng để tìm Node: "Máy chủ nào còn đủ khoảng trống bằng mức `requests` thì mới được đặt Pod vào".
* **`limits` (Mức trần tối đa)**:
  * **Vượt quá CPU Limit**: Kubernetes **KHÔNG GIẾT** Pod. CPU chỉ bị bóp băng thông lại (**CPU Throttling**) khiến tiến trình xử lý chậm hơn.
  * **Vượt quá Memory Limit**: Hệ điều hành Linux kích hoạt cơ chế OOM (Out Of Memory) Killer, **BẮN HẠ TIẾN TRÌNH NGAY TỨC THÌ** với mã lỗi **`OOMKilled` (Exit Code 137)**!

### 2.3. Ba phân hạng chất lượng dịch vụ (QoS Classes)

| Phân hạng QoS | Điều kiện cấu hình | Mức độ ưu tiên khi Node thiếu RAM |
| :--- | :--- | :--- |
| **`Guaranteed`** | `requests.cpu == limits.cpu` VÀ `requests.memory == limits.memory`. | Ưu tiên bảo vệ cao nhất, sống sót cuối cùng. Dành cho Database hoặc Core API. |
| **`Burstable`** | `requests < limits`. | Được tận dụng tài nguyên nhàn rỗi. Đa số backend API sử dụng loại này. |
| **`BestEffort`** | Không khai báo `requests` và `limits`. | **Bị tiêu diệt đầu tiên** ngay khi máy chủ bắt đầu có dấu hiệu thiếu RAM. |

---

## 3. Hướng Dẫn Quan Sát Trực Quan Trên Lens IDE

Giao diện **Lens** cung cấp khả năng quan sát sức khỏe và đồ thị tài nguyên cực kỳ chi tiết:

```text
LENS MENU > WORKLOADS > PODS
+-----------------------------------------------------------------------------------------+
| Name                           Ready   Status    Restarts   CPU Requests   Memory Limits|
| backend-production-ready-...   1/1     Running   0          100m           256Mi        |
+-----------------------------------------------------------------------------------------+
```

### Các thao tác trực quan chính trên Lens:
1. **Kiểm tra trạng thái sẵn sàng (Ready 0/1 vs 1/1)**:
   * Nếu Readiness Probe thất bại: Cột **Ready** sẽ hiển thị `0/1` (màu cam), mặc dù cột **Status** vẫn là `Running`. Điều này báo hiệu Pod vẫn đang chạy nhưng đã bị ngắt khỏi Service.
2. **Quan sát đồ thị tiêu thụ CPU và Memory thời gian thực**:
   * Bấm vào tên Pod -> Xem các đồ thị đường cong hiển thị mức tiêu thụ CPU (Cores) và Memory (Bytes) thực tế so với đường kẻ mức `Limit`.
3. **Phát hiện lỗi OOMKilled trực quan**:
   * Khi Pod ngốn vượt quá RAM Limit: Lens sẽ hiển thị nhãn màu đỏ cảnh báo **OOMKilled** ngay tại danh sách Pod, kèm theo số lượng `Restarts` tăng lên.
4. **Kiểm tra QoS Class tự động**:
   * Tại màn hình chi tiết Pod, cuộn xuống mục **QoS Class**: Lens sẽ hiển thị rõ ràng phân hạng (`Guaranteed`, `Burstable`, hoặc `BestEffort`).

---

## 4. Bài Thực Hành Lab (Hands-on CLI)

### Bước 1: Triển khai Pod có cấu hình chuẩn Probes và Resources
Tại thư mục `03-k8s-fundamentals/05-probes-and-resources`, chạy lệnh:
```bash
kubectl apply -f deployment-probes-resources.yaml
```

### Bước 2: Quan sát quá trình kiểm tra sức khỏe
Kiểm tra trạng thái Pod ngay sau khi apply:
```bash
kubectl get pods -l app=backend-api
```
* **Hiện tượng trên Lens**: Trong 3-5 giây đầu tiên, cột Ready hiển thị `0/1` (đang chờ `initialDelaySeconds`). Sau khi vượt qua Readiness Probe, cột Ready chuyển thành `1/1` màu xanh lá cây!

### Bước 3: Kiểm tra thông số chi tiết qua CLI
```bash
kubectl describe deployment backend-production-ready
```
* Quan sát các thông số:
  * `Limits: cpu: 500m, memory: 256Mi`
  * `Requests: cpu: 100m, memory: 128Mi`
  * Cấu hình chi tiết của `Liveness` và `Readiness` probes.

### Bước 4: Kiểm tra mức tiêu thụ tài nguyên thực tế
```bash
# Xem CPU và RAM thực tế các Pod đang tiêu thụ (nếu cụm có metrics-server)
kubectl top pods -l app=backend-api
```
*(Nếu cluster local chưa cài metrics-server, bạn có thể xem trực tiếp đồ thị CPU/RAM tích hợp sẵn trên giao diện Lens)*.

### Bước 5: Dọn dẹp tài nguyên
```bash
kubectl delete -f deployment-probes-resources.yaml
```

---

## 5. Góc Nhìn Solution Architect & Tình Huống Thực Tế

> **Cảnh báo lỗi kiến trúc nguy hiểm nhất (Cascading Failure Trap)**:
> *Một kỹ sư cấu hình Liveness Probe bằng cách gọi một endpoint `/healthz`, và bên trong code endpoint này thực hiện truy vấn `SELECT 1` vào Database PostgreSQL.*
> *Chuyện gì sẽ xảy ra nếu Database bị quá tải hoặc nghẽn mạng tạm thời trong 30 giây?*

### Phân tích thảm họa kiến trúc:
1. Khi Database phản hồi chậm hoặc tạm thời mất kết nối: Toàn bộ các Pod backend đều nhận thấy truy vấn DB thất bại -> Endpoint `/healthz` trả về lỗi.
2. Liveness Probe của **TẤT CẢ các Pod backend đồng loạt thất bại**.
3. Kubernetes tuân theo đúng khai báo: **Lập tức ra lệnh KILL và RESTART toàn bộ hàng trăm Pod backend cùng một lúc!**
4. Khi hàng trăm Pod khởi động lại cùng lúc, chúng đồng loạt gửi yêu cầu tạo kết nối mới (Connection Storm) dội thẳng vào Database vừa mới chớm hồi phục, làm Database sập vĩnh viễn!
5. **Quy tắc vàng của Solution Architect**:
   * **Liveness Probe**: Chỉ kiểm tra sự sống nội tại của chính tiến trình (Internal Process Health, Event loop, Memory), **tuyệt đối không kiểm tra tài nguyên bên ngoài**.
   * **Readiness Probe**: Nơi duy nhất được phép kiểm tra các phụ thuộc bên ngoài (Database, Cache). Nếu DB chết, Readiness Probe ngắt traffic để bảo vệ người dùng, nhưng các Pod backend vẫn giữ nguyên kết nối mà không bị restart vô tội vạ.
