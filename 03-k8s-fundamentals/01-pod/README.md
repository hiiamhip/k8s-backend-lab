# Module 01: Pod - Đơn Vị Tính Toán Nguyên Tử Của Kubernetes

Tài liệu này cung cấp kiến thức nền tảng về đối tượng Pod, phân tích sự khác biệt bản chất giữa Docker Container và Kubernetes Pod, kết hợp quan sát trực quan trên giao diện **Lens**.

---

## 1. Ngữ Cảnh & Vấn Đề Doanh Nghiệp (Business Case & Pain Points)

### 1.1. Giới hạn của mô hình "Mỗi Container là một Ứng dụng"
Trong thế giới Docker truyền thống, nguyên tắc tiêu chuẩn là: "Một container chỉ chạy một tiến trình (Single Process per Container)". Tuy nhiên, trong môi trường sản xuất thực tế của doanh nghiệp, một dịch vụ backend hiếm khi hoạt động đơn độc:

```text
BÀI TOÁN THỰC TẾ: HỆ THỐNG BACKEND ENTERPRISE
1. Container chính: Chạy mã nguồn Backend API (Node.js, Java, Go, Python).
2. Nhu cầu phụ trợ cấp thiết:
   - Thu thập log: Cần một tiến trình (như FluentBit) đọc file log và đẩy về Elasticsearch/Datadog.
   - Bảo mật mạng: Cần một reverse proxy (như Envoy) để mã hóa mTLS giữa các microservices.
   - Đồng bộ cấu hình: Cần một tiến trình nền kéo chứng chỉ SSL hoặc config mới từ Vault/Git.

BẾ TẮC VỚI DOCKER ĐƠN LẺ:
- Nếu nhồi nhét cả 3 tiến trình vào cùng 1 Dockerfile: Vi phạm nguyên tắc container, khó debug,
  nếu tiến trình thu thập log bị crash thì container chính cũng bị ảnh hưởng.
- Nếu tách thành các container Docker riêng rẽ trên cùng 1 máy:
  Giao tiếp qua mạng nội bộ phức tạp, không đảm bảo các container này luôn nằm trên cùng một máy chủ,
  khó chia sẻ ổ cứng chung với tốc độ cao.
```

### 1.2. Giải pháp Kubernetes: Sự ra đời của Pod
Kubernetes không quản lý trực tiếp từng Docker Container riêng lẻ. Thay vào đó, nó đóng gói các container có mối quan hệ phụ thuộc mật thiết thành một đơn vị duy nhất gọi là **Pod**.

---

## 2. Lý Thuyết Cốt Lõi: Cơ Chế Hoạt Động Của Pod

### 2.1. Cấu tạo bên trong một Pod
Một Pod là một nhóm gồm **một hoặc nhiều container** cùng chia sẻ:
1. **Network Namespace chung (Chung địa chỉ IP và dải cổng Port)**: Các container trong cùng một Pod có thể gọi nhau thông qua `localhost:PORT` với độ trễ gần bằng 0.
2. **Storage Volumes chung**: Một container ghi dữ liệu vào thư mục dùng chung, container khác có thể đọc ngay lập tức.
3. **Cùng được đặt trên MỘT máy chủ vật lý (Node)**: Kubernetes đảm bảo không bao giờ phân tán các container của cùng một Pod sang hai máy chủ khác nhau.

```text
+---------------------------------------------------------------------------------+
| POD: backend-api-pod (Địa chỉ IP riêng: 10.244.0.15)                           |
|                                                                                 |
|   +-------------------------------------------------------------------------+   |
|   | Pause Container (Quản trị chung Network Namespace & IP của Pod)          |   |
|   +-------------------------------------------------------------------------+   |
|         │                                                 │                     |
|         ▼ (localhost:3000)                                ▼ (localhost)         |
|   +---------------------------+             +---------------------------+       |
|   | Container Chính           |             | Sidecar Container         |       |
|   | (Node.js API Server)      |             | (Log Shipper / Envoy)     |       |
|   +---------------------------+             +---------------------------+       |
|         │                                                 │                     |
|         └────────────────────────┬────────────────────────┘                     |
|                                  ▼                                              |
|            +-------------------------------------------+                        |
|            | Shared EmptyDir Volume (/var/log/app)     |                        |
|            +-------------------------------------------+                        |
+---------------------------------------------------------------------------------+
```

### 2.2. Bảng so sánh giữa Container và Pod

| Tiêu chí | Docker Container | Kubernetes Pod |
| :--- | :--- | :--- |
| **Bản chất** | Một tiến trình bị cô lập (cgroups + namespaces) trên OS. | Nhóm các container chia sẻ chung mạng và ổ đĩa. |
| **Giao tiếp nội bộ** | Phải cấu hình Docker Bridge Network và expose port. | Giao tiếp trực tiếp qua `localhost:PORT`. |
| **Địa chỉ IP** | Mỗi container có một IP nội bộ riêng của bridge. | Cả Pod chia sẻ đúng 01 địa chỉ IP duy nhất. |
| **Vòng đời** | Tồn tại cho đến khi tiến trình dừng hoặc bị xoá. | Mang tính tạm thời (Ephemeral), dễ dàng bị thay thế. |

---

## 3. Hướng Dẫn Quan Sát Trực Quan Trên Lens IDE

Trên giao diện **Lens**, Pod được thể hiện đầy đủ thông số hoạt động:

```text
LENS MENU > WORKLOADS > PODS
+-----------------------------------------------------------------------------------------+
| Name                Namespace   Ready   Status    Restarts   Age   IP           Node    |
| backend-api-pod     default     1/1     Running   0          2m    10.244.0.5   docker..|
+-----------------------------------------------------------------------------------------+
```

### Các thao tác trực quan chính trên Lens:
1. **Kiểm tra trạng thái màu sắc**:
   * Chấm tròn màu **Xanh lá cây**: Pod đang `Running` và các container bên trong đã vượt qua vòng kiểm tra.
   * Chấm tròn màu **Vàng / Cam**: Pod đang ở trạng thái `Pending` hoặc `ContainerCreating`.
   * Chấm tròn màu **Đỏ**: Pod bị sự cố (`CrashLoopBackOff`, `Error`, `ImagePullBackOff`).
2. **Xem chi tiết Pod (Pod Details)**:
   * Bấm chuột vào tên Pod `backend-api-pod`.
   * Một thanh trượt bên phải mở ra hiển thị: IP của Pod, Node đang chứa Pod, danh sách biến môi trường, mức tài nguyên CPU/Memory tiêu thụ.
3. **Xem trực tiếp Logs ứng dụng (Pod Logs)**:
   * Ở góc trên bên phải thanh chi tiết Pod, bấm vào biểu tượng **Pod Logs** (hình trang tài liệu).
   * Toàn bộ log `stdout`/`stderr` của ứng dụng sẽ xuất hiện theo thời gian thực mà không cần gõ lệnh.
4. **Mở Terminal vào bên trong Pod (Pod Shell)**:
   * Bấm vào biểu tượng **Pod Shell** (hình dấu nhắc lệnh `>_`).
   * Lens tự động mở một tab terminal kết nối trực tiếp vào bên trong container (`/bin/sh`).
5. **Mở cổng kiểm thử nhanh (Port Forward)**:
   * Trong phần thông tin Containers, cuộn xuống mục **Ports**.
   * Bấm vào nút **Forward**: Lens sẽ tự động map cổng từ máy Mac của bạn vào thẳng bên trong Pod và cung cấp đường dẫn mở trình duyệt kiểm tra ngay lập tức.

---

## 4. Bài Thực Hành Lab (Hands-on CLI)

> **Lưu ý**: Hãy tự tay gõ từng lệnh vào terminal và quan sát đồng thời sự thay đổi trạng thái trên giao diện Lens.

### Bước 1: Khởi tạo Pod
Tại thư mục `03-k8s-fundamentals/01-pod`, áp dụng file cấu hình:
```bash
kubectl apply -f pod.yaml
```
* **Hiện tượng trên Lens**: Mục **Workloads > Pods** lập tức xuất hiện dòng `backend-api-pod`. Chuyển từ trạng thái `ContainerCreating` (màu cam) sang `Running` (màu xanh lá) với cột Ready là `1/1`.

### Bước 2: Kiểm tra thông tin chi tiết qua CLI
```bash
# Xem danh sách Pod kèm IP và Node
kubectl get pods -o wide

# Khám nghiệm chi tiết sự kiện khởi tạo Pod
kubectl describe pod backend-api-pod
```
* Quan sát phần `Events:` ở cuối đầu ra CLI: Kube-Scheduler đã gán Pod cho node nào, Kubelet kéo image và khởi chạy container ra sao.

### Bước 3: Xem log của ứng dụng
```bash
kubectl logs backend-api-pod
```

### Bước 4: Mở cổng truy cập thử nghiệm
```bash
kubectl port-forward pod/backend-api-pod 3000:3000
```
Mở một tab terminal mới (hoặc trình duyệt):
```bash
curl http://localhost:3000
```
Kết quả phản hồi:
```text
Xin chào! Đây là Pod Backend đầu tiên của bạn chạy trên Kubernetes.
```

### Bước 5: Thử nghiệm truy cập Shell nội bộ
```bash
kubectl exec -it backend-api-pod -- /bin/sh
```
Bên trong container, thử gõ:
```sh
uname -a
exit
```

### Bước 6: Dọn dẹp tài nguyên
```bash
kubectl delete -f pod.yaml
```
* **Hiện tượng trên Lens**: Pod chuyển sang trạng thái `Terminating` và biến mất hoàn toàn khỏi danh sách.

---

## 5. Góc Nhìn Solution Architect & Tình Huống Thực Tế

> **Câu hỏi phỏng vấn SA**: *Tại sao trong môi trường Production, kỹ sư KHÔNG BAO GIỜ tạo Pod trực tiếp (Naked Pod) bằng file cấu hình `kind: Pod`?*

### Phân tích kiến trúc:
* **Không có khả năng tự phục hồi (No Self-Healing)**: Khi bạn tạo một Pod trực tiếp, nếu Worker Node chứa Pod đó bị mất điện hoặc hỏng phần cứng, Kubernetes sẽ **KHÔNG BAO GIỜ** tự động tạo lại Pod đó trên một máy chủ khác. Pod đó sẽ chết vĩnh viễn cùng Node.
* **Không hỗ trợ Scaling**: Không thể tăng giảm số lượng bản sao bằng một thao tác.
* **Không hỗ trợ cập nhật không gián đoạn (Zero Downtime)**: Muốn cập nhật code mới, bạn buộc phải xóa Pod cũ rồi tạo Pod mới, gây gián đoạn dịch vụ đối với người dùng cuối.

👉 **Kết luận**: Đối tượng `Pod` chỉ đóng vai trò là "viên gạch cơ sở". Để quản trị sản xuất thực tế, chúng ta bắt buộc phải sử dụng bộ điều khiển cấp cao hơn: **Deployment** (Module 02).
