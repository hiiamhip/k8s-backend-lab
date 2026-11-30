# Module 02: Deployment - Tự Phục Hồi & Cập Nhật Không Gián Đoạn

Tài liệu này tiếp nối trực tiếp vấn đề phát hiện ở cuối Module 01: khi chạy một `Pod` đơn lẻ, nếu Pod bị xóa hoặc Node gặp sự cố, ứng dụng chết vĩnh viễn. Bài học này giải quyết triệt để vấn đề đó bằng đối tượng **Deployment**.

---

## 1. Ngữ Cảnh & Bài Toán Cụ Thể (Nối Tiếp Module 01)

Ở cuối Module 01, bạn đã chạy thành công `backend-api-pod`. Tuy nhiên, thực tế vận hành doanh nghiệp đặt ra 3 bài toán mà `kind: Pod` không thể giải quyết:

1. **Không tự phục hồi (No Self-Healing)**: Nếu máy chủ `desktop-worker` bị tắt nguồn lúc 2 giờ sáng hoặc bạn lỡ tay xóa `backend-api-pod`, Pod đó biến mất hoàn toàn và không tự mọc lại.
2. **Không đủ tải khi có nhiều người dùng (Scaling)**: Bạn chỉ có 1 bản sao duy nhất. Khi lượng truy cập tăng gấp 3 lần, bạn không thể copy-paste thành 3 file `pod-1.yaml`, `pod-2.yaml`, `pod-3.yaml` để quản lý thủ công.
3. **Gián đoạn khi cập nhật phiên bản mới (Downtime)**: Nếu muốn nâng cấp code từ bản `v1` lên `v2` trên Docker truyền thống, bạn phải dừng container cũ -> chạy container mới. Trong khoảng thời gian chuyển giao đó, khách hàng gặp lỗi mất kết nối.

```text
GIẢI PHÁP: DEPLOYMENT QUẢN LÝ PHÂN CẤP 3 TẦNG

[ DEPLOYMENT: backend-api-deployment ]
  (Nhiệm vụ: Quản lý chiến lược nâng cấp từ v1 -> v2, lưu lịch sử để Rollback)
       │
       ▼ (Tự động tạo và điều khiển)
[ REPLICASET: backend-api-deployment-xxxx ]
  (Nhiệm vụ: Đếm và ép cụm luôn giữ ĐÚNG số lượng 3 Pod đang sống)
       │
       ├── [ POD 1 ] ---> Chạy trên desktop-worker
       ├── [ POD 2 ] ---> Chạy trên desktop-worker2
       └── [ POD 3 ] ---> Chạy trên desktop-worker
```

* **Điểm cốt lõi cần nhớ**: Bạn chỉ cần viết và áp dụng file **Deployment**. Deployment sẽ tự động tạo ra **ReplicaSet**, và ReplicaSet sẽ tự động tạo ra đủ số lượng **Pod** rải đều lên `desktop-worker` và `desktop-worker2`.

---

## 2. Đọc Hiểu Từng Dòng Mã Nguồn `deployment.yaml`

Hãy đọc toàn bộ file [deployment.yaml](file:///Users/trantuanhiep/Documents/Code/k8s-backend-lab/03-k8s-fundamentals/02-deployment/deployment.yaml):

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: backend-api-deployment
  labels:
    app: backend-api
spec:
  replicas: 3
  strategy:
    type: RollingUpdate
    rollingUpdate:
      maxSurge: 1
      maxUnavailable: 0
  selector:
    matchLabels:
      app: backend-api
  template:
    metadata:
      labels:
        app: backend-api
        tier: backend
    spec:
      containers:
        - name: backend-api
          image: nginxdemos/hello:plain-text
          ports:
            - containerPort: 80
              name: http
          resources:
            requests:
              cpu: "50m"
              memory: "64Mi"
            limits:
              cpu: "100m"
              memory: "128Mi"
```

### Giải thích chi tiết từng khối cấu hình:

1. **`apiVersion: apps/v1` và `kind: Deployment`**:
   * Đối tượng `Pod` nằm ở nhóm lõi `v1`, còn `Deployment` nằm ở nhóm ứng dụng `apps/v1`.
2. **`spec.replicas: 3`**:
   * Trạng thái mong muốn (Desired State): Yêu cầu cụm luôn duy trì chính xác 3 bản sao Pod chạy song song.
3. **`spec.strategy` (Chiến lược cập nhật không gián đoạn - RollingUpdate)**:
   * `maxSurge: 1`: Trong lúc nâng cấp từ 3 Pod cũ sang 3 Pod mới, K8s được phép bật dư tối đa 1 Pod (tổng cộng tối đa 4 Pod cùng tồn tại trong giây lát).
   * `maxUnavailable: 0`: Trong lúc nâng cấp, **không được phép** thiếu bất kỳ Pod nào dưới con số `3`. Nghĩa là Pod mới phải khởi động xong thì K8s mới được phép tắt 1 Pod cũ.
4. **`spec.selector.matchLabels` (Cầu nối tìm kiếm Pod)**:
   * `app: backend-api`: Quy định Deployment này sẽ nhận trách nhiệm quản lý và đếm tất cả các Pod nào có dán nhãn `app: backend-api`.
5. **`spec.template` (Khuôn đúc Pod)**:
   * Toàn bộ phần bên dưới `template:` thực chất chính là một cấu trúc `Pod` thu nhỏ (giống y hệt phần `metadata` và `spec` bạn đã học ở Module 01).
   * **Lưu ý bắt buộc**: Nhãn trong `template.metadata.labels` (`app: backend-api`) **phải khớp** với `spec.selector.matchLabels` ở trên, nếu không Kubernetes sẽ báo lỗi không tạo được Deployment.

---

## 3. Luồng Hoạt Động: Rolling Update & Self-Healing

### 3.1. Cơ chế Tự phục hồi (Self-Healing)
Khi 1 Pod trên `desktop-worker` bị xóa hoặc bị crash:
```text
Hiện tại: 2 Pod  <--- (Lệch so với Desired State: 3 Pod)
       │
       ▼
ReplicaSet Controller phát hiện thiếu 1 Pod
       │
       ▼
Tự động gọi API tạo mới 1 Pod thay thế ngay lập tức ---> Trở lại đủ 3 Pod
```

### 3.2. Cơ chế Cập nhật cuốn chiếu (Rolling Update) từ bản cũ sang bản mới

**Ngữ cảnh thực tế của doanh nghiệp**:
Hệ thống đang có 3 Pod chạy mã nguồn phiên bản `v1` phục vụ khách hàng mua sắm lúc 10 giờ sáng. Đội lập trình vừa hoàn thành tính năng mới (hoặc vá lỗi bảo mật) đóng gói thành Docker image `v2`, hoặc thay đổi cấu hình tài nguyên/biến môi trường trong phần `template:` của Pod.

Doanh nghiệp cần đưa toàn bộ cấu hình mới này lên chạy **giữa ban ngày mà khách hàng không bị rớt mạng (0 giây downtime)**. Do đó, khi bạn sửa `template:` trong `deployment.yaml` và chạy `kubectl apply`, Kubernetes không xóa toàn bộ 3 Pod cũ cùng lúc, mà thay thế cuốn chiếu từng Pod một:

```text
Bước 1 (Khởi đầu):    [ReplicaSet v1: 3 Pods]   |   [ReplicaSet v2: 0 Pod]
Bước 2 (maxSurge=1):  [ReplicaSet v1: 3 Pods]   |   [ReplicaSet v2: Bật 1 Pod mới]
Bước 3 (Pod mới OK):  [ReplicaSet v1: Tắt 1 Pod]|   [ReplicaSet v2: 1 Pod]
... (Lặp lại cuốn chiếu từng Pod một) ...
Bước cuối:            [ReplicaSet v1: 0 Pod]    |   [ReplicaSet v2: 3 Pods]
                      (Vẫn giữ lại v1 để dự phòng Rollback tức thì!)
```

---

## 4. Hướng Dẫn Thực Hành Từng Bước & Đối Chiếu Trên Lens

### Bước 1: Chuẩn bị màn hình Lens
* Mở **Lens**, đảm bảo ô lọc **Namespace** ở phía trên vẫn đang chọn **`default`**.
* Mở sẵn màn hình **`Workloads > Deployments`** (hoặc **`Workloads > Pods`**).

### Bước 2: Triển khai Deployment lên cụm
Tại terminal, di chuyển vào thư mục bài học và chạy lệnh:
```bash
cd 03-k8s-fundamentals/02-deployment
kubectl apply -f deployment.yaml
```
* **Quan sát trên Lens**:
  * Tại **`Workloads > Deployments`**: Xuất hiện `backend-api-deployment`, cột **Pods** hiển thị vòng tròn xanh `3/3`.
  * Tại **`Workloads > ReplicaSets`**: Tự động xuất hiện 1 ReplicaSet có tên dạng `backend-api-deployment-xxxxxxx`.
  * Tại **`Workloads > Pods`**: Xuất hiện đồng thời 3 Pod. Hãy nhìn sang cột **Node** — bạn sẽ thấy `kube-scheduler` tự động rải 3 Pod này ra cả hai máy `desktop-worker` và `desktop-worker2`.

### Bước 3: Kiểm chứng Self-Healing (Xóa tay 1 Pod xem có tự mọc lại không)
Chạy lệnh sau để xóa ngẫu nhiên Pod đầu tiên:
```bash
TARGET_POD=$(kubectl get pods -l app=backend-api -o jsonpath='{.items[0].metadata.name}')
echo "Đang xóa Pod: $TARGET_POD"
kubectl delete pod $TARGET_POD
```
Kiểm tra ngay danh sách Pod:
```bash
kubectl get pods -l app=backend-api -o wide
```
* **Quan sát trên Lens (`Workloads > Pods`)**: Pod cũ biến mất, đồng thời một Pod hoàn toàn mới với hậu tố tên ngẫu nhiên khác đã xuất hiện và chuyển sang xanh `Running`. Tổng số Pod vẫn luôn giữ đúng là `3`.

### Bước 4: Mở rộng quy mô lên 5 bản sao (Scaling - Chuẩn Declarative)

Thực hiện theo đúng quy trình doanh nghiệp (sửa code -> `apply` để file YAML luôn khớp với hạ tầng thực tế):
1. Mở file [deployment.yaml](file:///Users/trantuanhiep/Documents/Code/k8s-backend-lab/03-k8s-fundamentals/02-deployment/deployment.yaml), sửa dòng `replicas: 3` thành `replicas: 5` và lưu file lại.
2. Áp dụng trạng thái mong muốn mới:
   ```bash
   kubectl apply -f deployment.yaml
   kubectl get pods -l app=backend-api -o wide
   ```
* **Quan sát trên Lens**: Vào `Workloads > Deployments`, cột **Pods** cập nhật thành `5/5`. Vào `Workloads > Pods`, thấy ngay 5 Pod chạy rải trên 2 Worker Nodes.

### Bước 5: Cập nhật phiên bản mới (Rolling Update) và Quay xe (Rollback)

1. Mở [deployment.yaml](file:///Users/trantuanhiep/Documents/Code/k8s-backend-lab/03-k8s-fundamentals/02-deployment/deployment.yaml), sửa dòng `image: nginxdemos/hello:plain-text` thành `image: nginxdemos/hello:latest` và lưu lại.
2. Áp dụng và theo dõi tiến trình nâng cấp không downtime:
   ```bash
   kubectl apply -f deployment.yaml
   kubectl rollout status deployment/backend-api-deployment
   ```
* **Quan sát trên Lens (`Workloads > ReplicaSets`)**: Bạn sẽ nhìn thấy **2 ReplicaSet** cùng tồn tại: ReplicaSet mới có số Pod tăng lên `5/5`, còn ReplicaSet cũ giảm về `0/0` (nhưng vẫn được giữ lại làm bản dự phòng).

Bây giờ giả sử bản mới có lỗi, xem lịch sử phát hành rồi khôi phục về phiên bản chuẩn ban đầu theo đúng quy trình Declarative:
```bash
# Xem lịch sử các đợt rollout
kubectl rollout history deployment/backend-api-deployment
```
1. Sửa lại file [deployment.yaml](file:///Users/trantuanhiep/Documents/Code/k8s-backend-lab/03-k8s-fundamentals/02-deployment/deployment.yaml) về cấu hình gốc (`replicas: 3` và `image: nginxdemos/hello:plain-text`), lưu file.
2. Áp dụng lại:
   ```bash
   kubectl apply -f deployment.yaml
   kubectl rollout status deployment/backend-api-deployment
   ```
* **Quan sát trên Lens (`Workloads > ReplicaSets`)**: ReplicaSet cũ lập tức được nâng số Pod lên lại `3`, còn ReplicaSet mới giảm về `0`.

> **Ghi chú tham khảo (Lệnh Imperative xử lý khẩn cấp)**: Trong tình huống sự cố cần phản ứng tức thì lúc nửa đêm (chưa kịp sửa file YAML trên Git), kỹ sư có thể dùng `kubectl scale deployment backend-api-deployment --replicas=5`, `kubectl set image ...`, hoặc `kubectl rollout undo deployment/backend-api-deployment`. Tuy nhiên các lệnh này sẽ gây **Configuration Drift** (file YAML lệch với cụm thực tế), nên sau khi xử lý xong sự cố bắt buộc phải cập nhật lại file YAML trên Git cho khớp.

### Bước 6: Dọn dẹp (hoặc giữ lại để làm bước tiếp theo cho Module 03)
Nếu muốn dọn sạch trước khi nghỉ:
```bash
kubectl delete -f deployment.yaml
```
*(Nếu bạn chuẩn bị học tiếp Module 03 ngay, hãy để nguyên Deployment này hoặc chạy `kubectl apply -f deployment.yaml` lại ở đầu Module 03).*

---

## 5. Câu Hỏi Thực Tế & Cầu Nối Sang Module 03

> **Vấn đề phát sinh từ Module 02:**
> Ở Bước 3 vừa rồi, khi bạn xóa một Pod cũ, Deployment đã tự tạo ra một Pod mới thay thế. Nhưng nếu bạn chạy lệnh `kubectl get pods -o wide` trước và sau khi xóa, bạn sẽ phát hiện **địa chỉ IP của Pod mới hoàn toàn khác với IP của Pod cũ** (ví dụ từ `10.244.1.5` đổi thành `10.244.2.9`).
> Ngoài ra, khi bạn scale từ 3 lên 5 Pod, hệ thống có 5 địa chỉ IP khác nhau nằm trên 2 Node khác nhau.

Vậy nếu một dịch vụ Frontend (hoặc một dịch vụ Backend khác) muốn gọi API tới 5 Pod này:
* Làm sao Frontend biết được 5 địa chỉ IP đó là gì?
* Làm sao khi Pod cũ chết và Pod mới sinh ra mang IP mới, kết nối không bị đứt?

Đó chính là bài toán mà **Service** ở **Module 03** ra đời để giải quyết.
