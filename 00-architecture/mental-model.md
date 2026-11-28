# Kubernetes Mental Model: Bóc Tách Kiến Trúc Dưới Góc Nhìn Solution Architect

Tài liệu này thiết lập mô hình tư duy chuẩn mực về bản chất hoạt động của Kubernetes, giúp bạn hiểu rõ nguyên lý vận hành từ tầng lõi thay vì ghi nhớ câu lệnh một cách thụ động.

---

## 1. Ngữ Cảnh & Vấn Đề Doanh Nghiệp (Business Case & Pain Points)

### 1.1. Sự phát triển của kiến trúc triển khai ứng dụng

Trước khi Kubernetes ra đời, các doanh nghiệp trải qua các giai đoạn triển khai với nhiều hạn chế:

```text
GIAI ĐOẠN 1: MÁY CHỦ VẬT LÝ / VIRTUAL MACHINE (TRUYỀN THỐNG)
[Ứng dụng A] + [Ứng dụng B] cài trực tiếp lên 1 Hệ điều hành (OS)
-> Nhược điểm: Xung đột thư viện/version, lãng phí tài nguyên CPU/RAM nhàn rỗi,
   khi ứng dụng A bị rò rỉ bộ nhớ sẽ kéo sập cả máy chủ.

GIAI ĐOẠN 2: CONTAINERIZATION (DOCKER / DOCKER COMPOSE)
Mỗi ứng dụng được đóng gói độc lập cùng dependencies vào container riêng biệt.
-> Tiến bộ: Cách ly tài nguyên, đồng nhất môi trường từ Dev đến Production.
-> Bế tắc khi ra Production lớn (Single Host Limitation):
   1. Docker chỉ quản lý container trên MỘT máy chủ duy nhất.
   2. Khi máy chủ vật lý sập lúc nửa đêm, toàn bộ container trên máy đó chết theo.
   3. Khi lưu lượng truy cập tăng vọt, không thể tự động phân tán container sang các máy chủ khác.
   4. Khi cập nhật phiên bản mới (Deploy), ứng dụng bắt buộc phải gián đoạn vài chục giây đến vài phút.

GIAI ĐOẠN 3: CONTAINER ORCHESTRATION (KUBERNETES)
Quản lý một cụm (Cluster) gồm hàng chục hoặc hàng trăm máy chủ hợp nhất thành một siêu máy tính duy nhất.
-> Giải quyết triệt để: Tự động phân bổ, tự phục hồi (Self-Healing), mở rộng linh hoạt (Elastic Scaling),
   và triển khai không gián đoạn dịch vụ (Zero-Downtime Deployment).
```

### 1.2. Bảng so sánh giữa Docker đơn lẻ và Kubernetes Cluster

| Tiêu chí | Quản trị Docker đơn lẻ | Hệ thống Kubernetes Orchestration |
| :--- | :--- | :--- |
| **Phạm vi quản lý** | Một máy chủ duy nhất (Single Host). | Toàn bộ cụm gồm nhiều máy chủ liên kết (Multi-Node Cluster). |
| **Mô hình vận hành** | Imperative (Mệnh lệnh): Yêu cầu chạy thì chạy, chết thì dừng. | Declarative (Khai báo) kết hợp Reconciliation Loop liên tục. |
| **Tính sẵn sàng cao (HA)** | Không có. Máy chủ chết đồng nghĩa ứng dụng chết. | Tự động dịch chuyển container sang máy chủ khác còn sống khi có sự cố. |
| **Phát hiện và phục hồi** | Dựa vào cờ `--restart always` cơ bản trên cùng 1 máy. | Health Check đa tầng (Startup, Liveness, Readiness) và thay thế tức thì. |
| **Định tuyến mạng** | Cầu nối Docker Bridge cục bộ, dễ xung đột cổng (Port Collision). | Hệ thống mạng ảo Overlay, tự động cấp IP và cân bằng tải nội bộ qua Service DNS. |

---

## 2. Bản Chất Cốt Lõi: Vòng Lặp Đối Soát (Reconciliation Loop)

Trong lập trình thông thường, kỹ sư thao tác theo mô hình **Mệnh lệnh (Imperative)**:
* Ra lệnh tuần tự: "Tạo máy chủ 1 -> Chạy code -> Nếu lỗi thì restart lại".

Kubernetes vận hành 100% dựa trên mô hình **Khai báo (Declarative)**:
* Kỹ sư chỉ cần công bố **Trạng thái mong muốn (Desired State)**: "Tôi muốn hệ thống duy trì 3 bản sao của backend-api chạy phiên bản v1.2".
* Bộ điều khiển của Kubernetes liên tục thực hiện vòng lặp vô tận đối chiếu với **Trạng thái thực tế (Current State)**:

```text
+-----------------------------------------------------------------------+
|                 KUBERNETES RECONCILIATION LOOP                        |
+-----------------------------------------------------------------------+
                                  │
                                  ▼
           +-----------------------------------------------+
           | 1. OBSERVE (Quan sát trạng thái thực tế)      |
           |    Đang có bao nhiêu Pod thực sự hoạt động?   |
           +-----------------------------------------------+
                                  │
                                  ▼
           +-----------------------------------------------+
           | 2. COMPARE (So sánh với Desired State)        |
           |    Current State có khớp với Desired State?   |
           +-----------------------------------------------+
                                  │
                  ┌───────────────┴───────────────┐
                  ▼                               ▼
         [KHÔNG KHỚP]                           [KHỚP]
  Ví dụ: Cần 3 Pod, chỉ còn 2            Đang có đủ 3 Pod chạy tốt
                  │                               │
                  ▼                               ▼
+-----------------------------------+   +-----------------------------------+
| 3. ACT (Tự động khắc phục)        |   | 4. SLEEP & REPEAT                 |
| Ra lệnh Scheduler và Kubelet      |   | Giữ nguyên trạng thái và tiếp tục |
| khởi động ngay 1 Pod mới thay thế |   | giám sát chu kỳ tiếp theo         |
+-----------------------------------+   +-----------------------------------+
                  │                               │
                  └───────────────┬───────────────┘
                                  │
                                  ▼
                     (Quay lại bước 1: Observe)
```

---

## 3. Kiến Trúc Cụm Kubernetes: Control Plane và Worker Nodes

Một cụm Kubernetes phân tách rõ rệt giữa hai thành phần: **Bộ não điều khiển (Control Plane)** và **Hạ tầng thực thi (Worker Nodes)**.

```text
===================================================================================
                             KUBERNETES CLUSTER ARCHITECTURE
===================================================================================

[ KỸ SƯ / CI-CD PIPELINE ] (Tương tác qua CLI: kubectl / Lens IDE)
            │
            │ HTTP POST / JSON (Khai báo Desired State)
            ▼
+---------------------------------------------------------------------------------+
| CONTROL PLANE (MASTER NODE) - BỘ NÃO ĐIỀU KHIỂN                                 |
|                                                                                 |
|   +-------------------------------------------------------------------------+   |
|   | kube-apiserver                                                          |   |
|   | Cổng giao tiếp REST API duy nhất của cụm. Xác thực, phân quyền và lưu   |   |
|   | trạng thái vào cơ sở dữ liệu.                                           |   |
|   +-------------------------------------------------------------------------+   |
|         │                                │                        │             |
|         ▼                                ▼                        ▼             |
|   +--------------+              +-------------------+   +-------------------+   |
|   | etcd         |              | kube-scheduler    |   | kube-controller-  |   |
|   | Cơ sở dữ     |              | Quyết định Pod    |   | manager           |   |
|   | liệu Key/Val |              | nào sẽ chạy trên  |   | Chạy các vòng lặp |   |
|   | lưu toàn bộ  |              | Worker Node nào   |   | Reconciliation để |   |
|   | trạng thái   |              | dựa trên CPU/RAM  |   | duy trì số lượng  |   |
|   | của cụm.     |              | còn trống.        |   | tài nguyên.       |   |
|   +--------------+              +-------------------+   +-------------------+   |
+---------------------------------------------------------------------------------+
            │                                              │
            │ Quản lý & giao việc                          │ Quản lý & giao việc
            ▼                                              ▼
+--------------------------------------+       +--------------------------------------+
| WORKER NODE 1                        |       | WORKER NODE 2                        |
|                                      |       |                                      |
|  +--------------------------------+  |       |  +--------------------------------+  |
|  | kubelet (Đội trưởng Node)      |  |       |  | kubelet (Đội trưởng Node)      |  |
|  | Nhận chỉ thị từ API Server, ra |  |       |  | Nhận chỉ thị từ API Server, ra |  |
|  | lệnh cho runtime chạy container|  |       |  | lệnh cho runtime chạy container|  |
|  +--------------------------------+  |       |  +--------------------------------+  |
|  | kube-proxy                     |  |       |  | kube-proxy                     |  |
|  | Định tuyến mạng và iptables    |  |       |  | Định tuyến mạng và iptables    |  |
|  +--------------------------------+  |       |  +--------------------------------+  |
|  | Container Runtime (containerd) |  |       |  | Container Runtime (containerd) |  |
|  |  [ Pod 1: Backend API ]        |  |       |  |  [ Pod 2: Backend API ]        |  |
|  |  [ Pod 3: Background Worker ]  |  |       |  |  [ Pod 4: Redis Cache ]        |  |
|  +--------------------------------+  |       |  +--------------------------------+  |
+--------------------------------------+       +--------------------------------------+
```

### Các thành phần chính trong cụm:

1. **`kube-apiserver`**: Đầu mối tiếp nhận mọi truy vấn cấu hình. Mọi công cụ (từ `kubectl` đến **Lens IDE**) đều gửi yêu cầu HTTP REST API đến thành phần này.
2. **`etcd`**: Nơi lưu trữ cấu hình và trạng thái của toàn bộ cụm. Đảm bảo tính nhất quán dữ liệu bằng thuật toán Raft.
3. **`kube-scheduler`**: Phân tích tài nguyên còn lại của từng Worker Node để quyết định vị trí đặt Pod phù hợp nhất.
4. **`kube-controller-manager`**: Nơi tập hợp các vòng lặp kiểm tra (Node Controller, Deployment Controller, Job Controller).
5. **`kubelet`**: Đại lý thường trực trên từng Worker Node, chịu trách nhiệm tải container image, kiểm tra trạng thái sức khỏe container và báo cáo định kỳ về Control Plane.
6. **`kube-proxy`**: Cấu hình các quy tắc mạng cục bộ (iptables hoặc IPVS) để các Pod có thể liên lạc với nhau qua địa chỉ Service ảo.

---

## 4. Chuỗi Sự Kiện Diễn Ra Khi Chạy: `kubectl apply -f deployment.yaml`

```text
[BƯỚC 1: KỸ SƯ / CI-CD]
Gõ lệnh "kubectl apply -f deployment.yaml" yêu cầu tạo 3 bản sao Backend API.

[BƯỚC 2: KUBE-APISERVER]
Kiểm tra token xác thực người dùng -> Hợp lệ -> Lưu khai báo Desired State (3 replicas) vào etcd.

[BƯỚC 3: DEPLOYMENT CONTROLLER]
Nhận tín hiệu thay đổi trong etcd -> Tự động sinh ra 1 đối tượng ReplicaSet tương ứng.

[BƯỚC 4: REPLICASET CONTROLLER]
Phát hiện hiện tại có 0 Pod nhưng yêu cầu là 3 Pod -> Tạo ra 3 đối tượng Pod ở trạng thái "Pending".

[BƯỚC 5: KUBE-SCHEDULER]
Quét thấy 3 Pod đang ở trạng thái "Pending" chưa có máy chủ:
- Node 1: Còn trống 4GB RAM
- Node 2: Còn trống 8GB RAM
-> Phân công: Pod 1 gán cho Node 1; Pod 2 và Pod 3 gán cho Node 2. Cập nhật tên Node vào etcd.

[BƯỚC 6: KUBELET TRÊN TỪNG NODE]
Kubelet phát hiện có Pod mới được phân bổ cho máy của mình:
- Ra lệnh cho Container Runtime (containerd) kéo image về máy.
- Khởi chạy container và bắt đầu thực hiện kiểm tra Health Check (Probes).

[BƯỚC 7: POD CHUYỂN TRẠNG THÁI RUNNING]
Kubelet gửi báo cáo về API Server: "Các Pod đã ở trạng thái Running và Ready".

[BƯỚC 8: KUBE-PROXY & CORE-DNS]
Kube-proxy cập nhật địa chỉ IP của các Pod mới vào bảng định tuyến nội bộ để sẵn sàng nhận request.
```

---

## 5. Quan Sát Kiến Trúc Trực Quan Bằng Giao Diện Lens

Khi sử dụng **Lens (Kubernetes IDE)**, các thành phần kiến trúc trên hiển thị trực tiếp và rõ ràng:

1. **Kiểm tra trạng thái Cluster Overview**:
   * Tại thanh điều hướng bên trái, chọn mục **Cluster Overview**.
   * Quan sát số lượng Nodes, tỷ lệ CPU và Memory được cam kết (`Requests`) so với năng lực vật lý thực tế của cụm.
2. **Kiểm tra các Node vật lý**:
   * Vào mục **Nodes**. Bạn sẽ thấy danh sách các máy chủ (ví dụ `docker-desktop` hoặc các nodes của Kind).
   * Bấm vào tên Node để xem danh sách toàn bộ các Pod đang chạy trên máy chủ đó, cùng thông số CPU/RAM thực tế.
3. **Theo dõi dòng sự kiện thời gian thực (Events Stream)**:
   * Vào mục **Cluster > Events**.
   * Đây là nơi hiển thị toàn bộ hoạt động của Scheduler, Kubelet và Controller (ví dụ sự kiện: `Scheduled`, `Pulling image`, `Created container`, `Started container`).

---

## 6. Tám Đối Tượng Cốt Lõi (8 Core Primitives)

Để làm chủ Kubernetes dưới góc độ Solution Architect, bạn cần nắm vững 8 đối tượng nền tảng sau:

1. **Pod**: Đơn vị tính toán nhỏ nhất (gồm 1 hoặc nhiều container gắn kết chặt chẽ).
2. **Deployment**: Cơ chế quản lý vòng đời ứng dụng không gián đoạn (Scaling, Rolling Updates, Rollbacks).
3. **Service**: Điểm truy cập mạng cố định (IP ảo và DNS ổn định) cho nhóm Pod biến động.
4. **ConfigMap**: Quản lý thông số cấu hình không nhạy cảm (biến môi trường, file cấu hình).
5. **Secret**: Quản lý dữ liệu bảo mật (mật khẩu database, private key, token).
6. **PersistentVolume (PV) / PersistentVolumeClaim (PVC)**: Quản lý hạ tầng lưu trữ bền vững cho các dịch vụ có lưu trạng thái (Stateful).
7. **Ingress**: Bộ định tuyến lớp 7 (Reverse Proxy / API Gateway) tiếp nhận truy cập từ ngoài Internet vào trong cụm.
8. **Probes (Health Checks)**: Cơ chế giám sát nhịp tim và trạng thái sẵn sàng xử lý yêu cầu của ứng dụng backend.
