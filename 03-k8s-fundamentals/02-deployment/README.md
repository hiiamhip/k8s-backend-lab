# Module 02: Deployment & ReplicaSet - Quản Lý Vòng Đời & Zero-Downtime

Tài liệu này phân tích cơ chế quản lý vòng đời ứng dụng, chiến lược cập nhật phiên bản không gián đoạn dịch vụ (Zero-Downtime Rolling Update) và khả năng tự phục hồi (Self-Healing) của Kubernetes.

---

## 1. Ngữ Cảnh & Vấn Đề Doanh Nghiệp (Business Case & Pain Points)

### 1.1. Nỗi đau triển khai phiên bản mới trong môi trường truyền thống
Trong mô hình triển khai cũ (trên máy chủ ảo đơn lẻ hoặc dùng script thủ công):

```text
KỊCH BẢN THẢM HỌA TRIỂN KHAI PHIÊN BẢN (TRUYỀN THỐNG)
1. Đội ngũ phát hành phiên bản mới (v2.0):
   - Kỹ sư SSH vào máy chủ -> Chạy lệnh dừng ứng dụng v1.0 (Stop Container/Process).
   - Bắt đầu kéo mã nguồn mới hoặc Docker Image v2.0 về máy.
   - Chạy lệnh khởi động ứng dụng v2.0.
   - Thời gian ứng dụng khởi động và kết nối Database: Mất từ 30 giây đến 2 phút.
2. Hậu quả đối với doanh nghiệp:
   - Trong khoảng 2 phút đó, toàn bộ người dùng truy cập web/app đều nhận mã lỗi "502 Bad Gateway"
     hoặc "Connection Refused". Doanh nghiệp bị gián đoạn đơn hàng, giảm uy tín thương hiệu.
   - Nếu mã nguồn v2.0 gặp lỗi nghiêm trọng (Bug khởi động): Kỹ sư hoảng loạn tìm cách khôi phục lại
     phiên bản v1.0 cũ, thời gian gián đoạn kéo dài thành 15 - 30 phút.
3. Sự cố lúc nửa đêm:
   - Một tiến trình backend bị crash do lỗi phân bổ bộ nhớ lúc 2 giờ sáng. Không có ai trực hệ thống,
     dịch vụ chết đến sáng hôm sau cho đến khi có người vào khởi động lại thủ công.
```

### 1.2. Giải pháp Kubernetes: Deployment & ReplicaSet
Để giải quyết bài toán trên, Kubernetes cung cấp đối tượng **Deployment** với hai năng lực cốt lõi:
1. **Self-Healing (Tự phục hồi liên tục)**: Luôn đảm bảo số lượng bản sao (replicas) mong muốn chạy trên cụm. Nếu 1 Pod bị chết, 1 Pod mới được sinh ra ngay tức thì.
2. **Rolling Update (Cập nhật cuốn chiếu)**: Khởi chạy từng Pod mới, kiểm tra sức khỏe thành công mới dần dần tắt các Pod cũ. Đảm bảo người dùng không bao giờ gặp lỗi gián đoạn dịch vụ.

---

## 2. Lý Thuyết Cốt Lõi: Cấu Trúc Phân Tầng Deployment -> ReplicaSet -> Pod

Một Deployment không trực tiếp tạo ra Pod. Nó sử dụng mô hình kiến trúc phân cấp 3 tầng:

```text
===================================================================================
                  MÔ HÌNH PHÂN CẤP QUẢN TRỊ DEPLOYMENT
===================================================================================

[ DEPLOYMENT: backend-api-deployment ]
  (Nhiệm vụ: Quản lý chiến lược cập nhật, các mốc lịch sử rollout và rollback)
       │
       ├─────────────────────────────────────────┐
       ▼ (Quản lý phiên bản v1)                  ▼ (Quản lý phiên bản v2)
[ REPLICASET: v1 (Replicas: 3 -> 0) ]     [ REPLICASET: v2 (Replicas: 0 -> 3) ]
  (Nhiệm vụ: Duy trì số lượng Pod)          (Nhiệm vụ: Duy trì số lượng Pod)
       │                                         │
       ├── Pod: backend-v1-abc1 (Tắt dần)        ├── Pod: backend-v2-xyz1 (Bật trước)
       ├── Pod: backend-v1-abc2 (Tắt dần)        ├── Pod: backend-v2-xyz2 (Bật trước)
       └── Pod: backend-v1-abc3 (Tắt dần)        └── Pod: backend-v2-xyz3 (Bật trước)
```

### 2.1. Cơ chế Rolling Update (Cuốn Chiếu)
Khi bạn cập nhật Docker Image trong Deployment từ `nginxdemos/hello:plain-text` sang một image mới:
1. Deployment Controller tạo một **ReplicaSet mới** đại diện cho phiên bản mới.
2. ReplicaSet mới khởi động Pod mới (dựa trên tham số `maxSurge`).
3. Khi Pod mới đạt trạng thái `Ready` -> ReplicaSet cũ mới tiến hành hạ bớt 1 Pod cũ (dựa trên tham số `maxUnavailable`).
4. Quá trình lặp lại cho đến khi toàn bộ Pod cũ được thay thế bằng Pod mới.
5. ReplicaSet cũ **không bị xóa**, mà được giữ lại với số lượng `replicas: 0` để sẵn sàng cho thao tác **Rollback** tức thì nếu cần.

### 2.2. Hai tham số kiểm soát an toàn của RollingUpdate

| Tham số | Ý nghĩa kỹ thuật | Khuyến nghị cho Production |
| :--- | :--- | :--- |
| **`maxSurge`** | Số lượng Pod mới được phép tạo thêm vượt quá chỉ tiêu `replicas` trong lúc đang deploy. | Đặt `1` hoặc `25%`. |
| **`maxUnavailable`** | Số lượng Pod tối đa được phép thiếu hụt so với chỉ tiêu `replicas` trong lúc đang deploy. | Đặt `0` để cam kết hệ thống luôn duy trì 100% năng lực phục vụ, không bị nghẽn tải. |

---

## 3. Hướng Dẫn Quan Sát Trực Quan Trên Lens IDE

Giao diện **Lens** giúp bạn quan sát trực tiếp chuyển động của Rolling Update và Self-Healing:

```text
LENS MENU > WORKLOADS > DEPLOYMENTS
+-----------------------------------------------------------------------------------------+
| Name                      Namespace   Pods    Replicas   Conditions   Age   Selector        |
| backend-api-deployment    default     3/3     3          Available    5m    app=backend-api |
+-----------------------------------------------------------------------------------------+

LENS MENU > WORKLOADS > REPLICASETS
+-----------------------------------------------------------------------------------------+
| Name                                Namespace   Desired   Current   Ready   Age         |
| backend-api-deployment-7b89f8c      default     3         3         3       5m          |
+-----------------------------------------------------------------------------------------+
```

### Các thao tác trực quan chính trên Lens:
1. **Quan sát biểu đồ vòng tròn bản sao (Replica Status)**:
   * Cột **Pods** hiển thị `3/3` với vòng tròn xanh khép kín: Toàn bộ bản sao đều đang hoạt động tốt.
2. **Thực hiện Scale trực tiếp trên giao diện**:
   * Bấm vào nút menu 3 chấm dọc bên cạnh Deployment -> Chọn **Scale**.
   * Nhập số lượng mong muốn (ví dụ `5`) và bấm **Scale**: Quan sát các Pod mới lập tức xuất hiện trong mục Workloads > Pods.
3. **Quan sát Rolling Update thời gian thực**:
   * Mở song song màn hình **Workloads > ReplicaSets**.
   * Khi cập nhật image: Bạn sẽ thấy một ReplicaSet mới xuất hiện với số Pod tăng dần (`0 -> 1 -> 2 -> 3`), trong khi ReplicaSet cũ giảm dần (`3 -> 2 -> 1 -> 0`).
4. **Kiểm tra lịch sử phát hành**:
   * Bấm vào tên Deployment -> Cuộn xuống mục **ReplicaSets**: Xem lại toàn bộ các phiên bản đã từng triển khai trước đó.

---

## 4. Bài Thực Hành Lab (Hands-on CLI)

### Bước 1: Triển khai Deployment với 3 bản sao
Tại thư mục `03-k8s-fundamentals/02-deployment`, chạy lệnh:
```bash
kubectl apply -f deployment.yaml
```
* **Hiện tượng trên Lens**:
  * Vào **Workloads > Deployments**: Thấy `backend-api-deployment` (3/3 Ready).
  * Vào **Workloads > ReplicaSets**: Thấy 1 ReplicaSet được tạo tự động.
  * Vào **Workloads > Pods**: Thấy xuất hiện đồng thời 3 Pod với tiền tố tên giống nhau.

### Bước 2: Thử nghiệm cơ chế Self-Healing (Tự phục hồi)
Thực hiện xóa cưỡng bức 1 Pod bất kỳ để kiểm tra phản ứng của hệ thống:
```bash
# Lấy tên Pod đầu tiên và thực hiện lệnh xóa
TARGET_POD=$(kubectl get pods -l app=backend-api -o jsonpath='{.items[0].metadata.name}')
echo "Tiến hành xóa Pod: $TARGET_POD"
kubectl delete pod $TARGET_POD
```
* **Hiện tượng trên Lens & CLI**:
  * Chạy ngay lệnh `kubectl get pods -l app=backend-api`.
  * Trên Lens: Pod bị xóa chuyển sang màu xám (`Terminating`), đồng thời một Pod hoàn toàn mới với tên mới xuất hiện ở trạng thái `ContainerCreating` rồi sang `Running`.
  * Số lượng Pod luôn được đảm bảo chính xác là 3.

### Bước 3: Thử nghiệm mở rộng quy mô (Scale Out)
Tăng số lượng bản sao từ 3 lên 5:
```bash
kubectl scale deployment backend-api-deployment --replicas=5
kubectl get pods -l app=backend-api
```
* **Hiện tượng trên Lens**: Vòng tròn replica cập nhật thành `5/5`, 2 Pod mới được khởi chạy ngay lập tức.

### Bước 4: Thử nghiệm Rolling Update phiên bản mới
Cập nhật image của Deployment sang phiên bản khác:
```bash
kubectl set image deployment/backend-api-deployment backend-api=nginxdemos/hello:latest
```
Theo dõi tiến trình rollout theo thời gian thực:
```bash
kubectl rollout status deployment/backend-api-deployment
```
* **Hiện tượng trên Lens**: Vào **Workloads > ReplicaSets**, bạn sẽ nhìn thấy quá trình chuyển giao Pod từ ReplicaSet cũ sang ReplicaSet mới một cách mượt mà.

### Bước 5: Thử nghiệm Rollback khi gặp sự cố
Xem lại lịch sử các đợt phát hành:
```bash
kubectl rollout history deployment/backend-api-deployment
```
Quay xe khôi phục về phiên bản trước đó:
```bash
kubectl rollout undo deployment/backend-api-deployment
```
* **Hiện tượng trên Lens**: ReplicaSet trước đó ngay lập tức được nâng số lượng Pod lên lại, phiên bản lỗi được giảm về 0.

### Bước 6: Dọn dẹp tài nguyên
```bash
kubectl delete -f deployment.yaml
```

---

## 5. Góc Nhìn Solution Architect & Tình Huống Thực Tế

> **Tình huống thực tế**: *Một kỹ sư deploy một đoạn code backend gặp lỗi runtime nghiêm trọng: process vừa start là crash ngay lập tức. Làm sao để cụm Kubernetes không làm sập hệ thống hiện tại của khách hàng?*

### Phân tích giải pháp kiến trúc:
1. **Thiết lập `maxUnavailable: 0`**: Bắt buộc Kubernetes không được phép hạ bất kỳ Pod phiên bản cũ nào chừng nào Pod phiên bản mới chưa vượt qua kiểm tra sức khỏe.
2. **Kết hợp với Readiness Probe (Module 05)**:
   * Khi Pod phiên bản lỗi được bật lên, nó sẽ không thể trả về HTTP 200 ở endpoint kiểm tra.
   * Kubernetes nhận thấy Pod mới không đạt trạng thái `Ready`.
   * Quá trình Rolling Update bị **treo lại (Pause)** ngay tại chỗ. Không có thêm Pod lỗi nào được nhân bản.
   * Toàn bộ 100% người dùng vẫn tiếp tục được phục vụ bởi các Pod cũ ở ReplicaSet cũ. Không có một request nào bị lỗi!
