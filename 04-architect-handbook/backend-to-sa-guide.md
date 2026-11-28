# Cẩm Nang Solution Architect: Khảo Sát Hạ Tầng & Vận Hành Kubernetes Chuyên Nghiệp

Tài liệu này cung cấp phương pháp luận và kỹ thuật khảo sát một cụm Kubernetes bất kỳ trong vòng **15 phút** bằng sự kết hợp giữa CLI và giao diện **Lens**, kèm theo cây quyết định xử lý sự cố chuẩn mực.

---

## PHẦN 1: Chiến Lược "Trinh Sát Hạ Tầng" Trong 15 Phút Đầu Tiên

Khi bạn gia nhập một dự án mới và được bàn giao quyền truy cập cụm Kubernetes (file `kubeconfig`), quy trình khảo sát toàn diện gồm 7 bước:

```text
===================================================================================
                   QUY TRÌNH 7 BƯỚC KHẢO SÁT HẠ TẦNG KUBERNETES
===================================================================================

[ 1. CONTEXT ]   --> Xác định môi trường kết nối (Tránh gõ nhầm lệnh trên Production)
       │
[ 2. NAMESPACES]--> Nắm bản đồ phân chia môi trường logic (Dev, Staging, Prod, Tools)
       │
[ 3. INGRESS ]   --> Đọc vị toàn bộ cổng vào: Domain chính, Domain API, Routing paths
       │
[ 4. WORKLOADS ] --> Phân loại ứng dụng: Stateless (Deployments) vs Stateful (StatefulSets)
       │
[ 5. SERVICES ]  --> Vẽ sơ đồ liên kết nội bộ giữa các microservices
       │
[ 6. HPA ]       --> Kiểm tra cơ chế tự động mở rộng khi chịu tải cao
       │
[ 7. STORAGE ]   --> Xác định hạ tầng lưu trữ đĩa cứng (EBS, Local SSD, NFS)
```

### Chi tiết các bước thực hiện trên CLI kết hợp đối chiếu trên Lens:

### 1. Xác định ngữ cảnh kết nối (Cluster Context)
```bash
# Kiểm tra cluster hiện tại
kubectl config current-context

# Xem toàn bộ danh sách các môi trường bạn được cấp quyền
kubectl config get-contexts
```
* **Thao tác trên Lens**: Quan sát góc trên cùng bên trái. Tên cụm đang được chọn phải chính xác. Không bao giờ thao tác khi chưa chắc chắn mình đang ở môi trường nào.

### 2. Khảo sát bản đồ phân vùng (Namespaces)
```bash
kubectl get namespaces
```
* **Thao tác trên Lens**: Tại thanh trên cùng, mở bộ lọc **Namespace**. Bạn sẽ thấy các phân vùng:
  * `kube-system`: Nơi chứa hệ điều hành lõi của K8s (CoreDNS, Kube-Proxy).
  * `ingress-nginx` hoặc `traefik`: Nơi chứa bộ điều khiển định tuyến.
  * `monitoring`: Thường chứa Prometheus, Grafana.
  * `production` / `staging` / `default`: Nơi chứa ứng dụng kinh doanh của doanh nghiệp.

### 3. Tìm các cổng đón khách từ Internet (Ingress & Gateway)
```bash
kubectl get ingress -A
```
* **Thao tác trên Lens**: Vào **Network > Ingresses**.
* Quan sát cột **Hosts** và **Paths**: Bạn sẽ nắm được ngay lập tức các domain chính của công ty trỏ vào những backend service nào.

### 4. Khảo sát các khối lượng công việc (Workloads)
```bash
# Xem toàn bộ ứng dụng stateless (API, Frontend, Worker)
kubectl get deployments -A

# Xem các ứng dụng stateful (Database, Redis, Kafka nếu có)
kubectl get statefulsets -A

# Xem các tiến trình nền chạy trên MỌI node (Log collector, Security agent)
kubectl get daemonsets -A
```
* **Thao tác trên Lens**: Vào mục **Workloads > Overview**.
* Lens cung cấp biểu đồ tổng quan: Có bao nhiêu Pods đang Healthy, bao nhiêu Pods đang gặp sự cố, tổng số Deployment và StatefulSet trong cụm.

### 5. Khảo sát mạng nội bộ (Services)
```bash
kubectl get svc -A
```
* **Thao tác trên Lens**: Vào **Network > Services**.
* Nhớ nguyên tắc liên kết: Dịch vụ trong cùng namespace gọi nhau qua `http://<service-name>:<port>`. Khác namespace gọi qua `http://<service-name>.<namespace>.svc.cluster.local:<port>`.

### 6. Kiểm tra cơ chế tự động co giãn (Horizontal Pod Autoscaler - HPA)
```bash
kubectl get hpa -A
```
* **Thao tác trên Lens**: Vào **Configuration > HPA**.
* Cho biết hệ thống có cấu hình tự động mở rộng theo tải CPU/Memory hay không, giới hạn Min Pods và Max Pods là bao nhiêu.

### 7. Khảo sát hạ tầng lưu trữ (Storage)
```bash
kubectl get storageclass
kubectl get pvc -A
```
* **Thao tác trên Lens**: Vào **Storage > PersistentVolumeClaims**.
* Xác định ứng dụng nào đang lưu trữ dữ liệu bền vững và loại ổ cứng hạ tầng đang dùng (AWS gp3, Fast SSD, hay Local HostPath).

---

## PHẦN 2: Cây Quyết Định Xử Lý Sự Cố Thần Tốc (Troubleshooting Decision Tree)

Khi hệ thống báo động đỏ hoặc một Pod không thể khởi động, hãy tra cứu theo lưu đồ ASCII dưới đây:

```text
+-------------------------------------------------------------------------------+
|                      POD KHÔNG CHẠY HOẶC BÁO LỖI                              |
+-------------------------------------------------------------------------------+
                                        │
                                        ▼
                  +-------------------------------------------+
                  | Trạng thái hiện tại của Pod là gì?        |
                  +-------------------------------------------+
                                        │
        ┌───────────────────┬───────────┴───────────┬───────────────────┐
        ▼                   ▼                       ▼                   ▼
   [ Pending ]    [ ImagePullBackOff ]    [ CrashLoopBackOff ]    [ OOMKilled ]
        │                   │                       │                   │
        │                   │                       │                   ▼
        │                   │                       │         +-------------------+
        │                   │                       │         | Container ngốn RAM|
        │                   │                       │         | vượt quá Limit    |
        │                   │                       │         | (Exit Code 137).  |
        │                   │                       │         | Khắc phục: Tăng   |
        │                   │                       │         | limits.memory     |
        │                   │                       │         +-------------------+
        │                   │                       ▼
        │                   │             +---------------------------------------+
        │                   │             | App bị lỗi crash ngay khi start.      |
        │                   │             | 1. Code bị unhandled exception.       |
        │                   │             | 2. Thiếu biến ConfigMap/Secret.       |
        │                   │             | Khắc phục: Xem log lỗi trước đó:      |
        │                   │             | kubectl logs <pod> --previous         |
        │                   │             +---------------------------------------+
        │                   ▼
        │         +---------------------------------------------------------------+
        │         | Kéo image thất bại.                                           |
        │         | 1. Sai tên image hoặc sai version tag.                        |
        │         | 2. Image private mà chưa gắn imagePullSecrets.                |
        │         | Khắc phục: kubectl describe pod <pod> (Xem phần Events)       |
        │         +---------------------------------------------------------------+
        ▼
+---------------------------------------------------------------------------------+
| Chưa thể xếp Pod vào Node nào:                                                  |
| 1. Toàn bộ các Node đã hết tài nguyên CPU/RAM so với requests.                  |
| 2. Đang chờ cấp phát ổ cứng PVC chưa xong.                                      |
| 3. Sai NodeSelector, Tolerations hoặc Taints.                                   |
| Khắc phục: kubectl describe pod <pod> (Đọc lý do ở dòng Events cuối cùng)       |
+---------------------------------------------------------------------------------+
```

### Bảng tra cứu mã lỗi và thao tác gỡ lỗi nhanh:

| Trạng thái lỗi | Nguyên nhân gốc rễ | Lệnh gỡ lỗi chính xác qua CLI | Thao tác trên Lens |
| :--- | :--- | :--- | :--- |
| **`Pending`** | Cụm hết tài nguyên CPU/RAM, hoặc PVC chưa Bound được ổ cứng. | `kubectl describe pod <name>` | Bấm vào Pod, cuộn xuống phần **Events** ở đáy màn hình. |
| **`ImagePullBackOff`** | Sai tên image, tag không tồn tại, hoặc thiếu quyền truy cập Private Registry. | `kubectl describe pod <name>` | Đọc thông báo lỗi (401 Unauthorized hoặc 404 Not Found) trong Events. |
| **`CrashLoopBackOff`** | Ứng dụng khởi động lên rồi bị crash ngay lập tức. | `kubectl logs <name> --previous` | Bấm vào biểu tượng **Pod Logs**, chọn xem log của container trước khi crash. |
| **`OOMKilled` (Exit 137)** | Container tiêu thụ RAM vượt quá ngưỡng `limits.memory`. | `kubectl describe pod <name>` | Nhãn màu đỏ **OOMKilled** hiển thị trực tiếp bên cạnh trạng thái Pod. |
| **`Running` nhưng 0/1 READY** | Readiness Probe thất bại (ứng dụng không trả về HTTP 200, mất kết nối DB). | `kubectl describe pod <name>` | Cột Ready hiển thị `0/1` màu cam. Kiểm tra log endpoint `/ready`. |

---

## PHẦN 3: Checklist Tiêu Chuẩn "K8s-Ready" Cho Backend & Solution Architect

Trước khi phê duyệt đưa bất kỳ dịch vụ Backend nào lên môi trường Production Kubernetes, hãy đối chiếu danh sách 7 tiêu chuẩn sau:

- [ ] **1. Tách biệt cấu hình (12-Factor Config)**: 100% cấu hình, endpoint kết nối, secret được nạp qua Environment Variable hoặc Mounted Volume. Không hardcode bất kỳ IP tĩnh nào trong mã nguồn.
- [ ] **2. Tắt tiến trình an toàn (Graceful Shutdown)**: Ứng dụng bắt buộc lắng nghe tín hiệu `SIGTERM` từ Kubernetes để xử lý nốt các request dang dở và đóng kết nối Database trước khi tiến trình bị kết thúc.
- [ ] **3. Phân tách rõ ràng 2 Probes**:
  - `livenessProbe`: Siêu nhẹ, chỉ kiểm tra tiến trình có bị deadlock hay không, **tuyệt đối không ping DB bên ngoài**.
  - `readinessProbe`: Kiểm tra điều kiện sẵn sàng nhận request (kết nối DB, redis).
- [ ] **4. Khai báo đầy đủ Requests và Limits**: Luôn đặt `requests.cpu`, `requests.memory`, `limits.cpu`, `limits.memory` để đạt phân hạng QoS tối thiểu là `Burstable`, bảo vệ các dịch vụ khác trên cùng Node.
- [ ] **5. Logging chuẩn Cloud-Native**: Ghi log trực tiếp ra `stdout`/`stderr` dưới định dạng JSON có cấu trúc (Structured Logging). Không ghi log ra file cục bộ trong container.
- [ ] **6. Bảo mật Non-Root User**: Trong `Dockerfile`, không chạy ứng dụng bằng quyền `root` (dùng `USER node` hoặc tạo user không có đặc quyền).
- [ ] **7. Thiết kế phi trạng thái (Stateless Backend)**: Quản lý phiên làm việc (Session) tập trung qua Redis hoặc sử dụng JWT không lưu trạng thái trên ram của app, cho phép bất kỳ Pod nào trong Deployment cũng phục vụ được request của người dùng.
