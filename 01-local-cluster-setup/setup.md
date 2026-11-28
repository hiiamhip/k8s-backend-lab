# Hướng Dẫn Cài Đặt Môi Trường Kubernetes Local & Kết Nối Giao Diện Lens

Tài liệu này hướng dẫn thiết lập một cụm Kubernetes cục bộ trên macOS và cấu hình công cụ trực quan hóa **Lens (Kubernetes IDE)** để phục vụ toàn bộ chuỗi bài học thực hành.

---

## 1. Ngữ Cảnh & Vấn Đề Doanh Nghiệp (Business Case & Pain Points)

### Tại sao cần môi trường Kubernetes Local?
* **Chi phí đám mây (Cloud Cost)**: Một cụm Managed Kubernetes trên Cloud (như AWS EKS hay GCP GKE) tốn từ 70$ đến hàng trăm USD mỗi tháng chỉ riêng phí duy trì Control Plane và máy ảo worker.
* **Tốc độ phản hồi (Feedback Loop)**: Kiểm thử file cấu hình YAML trực tiếp trên Cloud thường mất nhiều phút do độ trễ mạng, xác thực IAM và quá trình cấp phát tài nguyên chậm chạp.
* **Rủi ro vận hành (Blast Radius)**: Thử nghiệm các thao tác phá hủy (như xóa Pod, ngắt Service, stress test CPU/RAM) trên môi trường Staging dùng chung có thể ảnh hưởng đến công việc của các thành viên khác trong nhóm.

👉 **Mục tiêu**: Xây dựng một môi trường Kubernetes mini ngay trên máy Mac cá nhân, khởi chạy nhanh trong 1 phút, miễn phí 100%, sẵn sàng xóa đi dựng lại bất kỳ lúc nào.

---

## 2. Các Lựa Chọn Khởi Tạo Cụm Kubernetes Trên macOS

Máy tính của bạn đã có sẵn **Docker** (`/usr/local/bin/docker`). Bạn có thể chọn 1 trong 2 giải pháp sau:

### Lựa chọn 1: Kích hoạt Kubernetes tích hợp sẵn trong Docker Desktop (Khuyên dùng)
Đây là phương án thuận tiện nhất vì không cần cài đặt thêm công cụ dòng lệnh phụ trợ:
1. Mở ứng dụng **Docker Desktop**.
2. Nhấn vào biểu tượng **Settings (Bánh răng)** ở góc trên bên phải.
3. Chọn mục **Kubernetes** ở thanh menu bên trái.
4. Tích chọn ô **Enable Kubernetes**.
5. Nhấn nút **Apply & restart** và xác nhận cài đặt.
6. Đợi 1-2 phút cho đến khi góc dưới bên trái của Docker Desktop chuyển sang màu xanh lá cây (**Kubernetes is running**).

### Lựa chọn 2: Sử dụng `kind` (Kubernetes in Docker)
Nếu muốn mô phỏng cụm đa máy chủ (Multi-node Cluster) giống hệt môi trường Production thực tế:
```bash
# 1. Cài đặt kind qua Homebrew
brew install kind

# 2. Tạo cluster với tên 'backend-lab'
kind create cluster --name backend-lab

# 3. Chuyển context sang cluster vừa tạo
kubectl config use-context kind-backend-lab
```

---

## 3. Hướng Dẫn Kết Nối Cụm Vào Giao Diện Lens IDE

Công cụ **Lens (The Kubernetes IDE)** cho phép bạn quan sát toàn bộ tài nguyên cụm dưới dạng đồ họa thời gian thực, hỗ trợ ghi nhớ kiến trúc nhanh chóng.

```text
+-------------------------------------------------------------------------------+
|                       GIAO DIỆN LENS - THANH ĐIỀU HƯỚNG BÊN TRÁI              |
+-------------------------------------------------------------------------------+
|                                                                               |
|  [ Catalog / Clusters ]  --> Chọn cụm: 'docker-desktop' hoặc 'kind-backend-lab'|
|         │                                                                     |
|         ├── Cluster        (Overview, Nodes vật lý, Events thời gian thực)    |
|         │                                                                     |
|         ├── Workloads      (Pods, Deployments, ReplicaSets, StatefulSets)     |
|         │                                                                     |
|         ├── Configuration  (ConfigMaps, Secrets, HPA)                         |
|         │                                                                     |
|         ├── Network        (Services, Endpoints, Ingresses)                   |
|         │                                                                     |
|         └── Storage        (PersistentVolumeClaims, StorageClasses)           |
+-------------------------------------------------------------------------------+
```

### Các bước kết nối:
1. Mở ứng dụng **Lens** trên máy tính macOS.
2. Lens sẽ tự động đọc file cấu hình tại đường dẫn `~/.kube/config`.
3. Trong giao diện chính của Lens:
   * Nhấn vào biểu tượng **Catalog** (hoặc danh sách Clusters ở góc trên bên trái).
   * Bạn sẽ nhìn thấy tên cụm: `docker-desktop` hoặc `kind-backend-lab`.
   * Nhấn vào tên cụm để kết nối (Connect).
4. **Kiểm tra trạng thái kết nối thành công**:
   * Biểu tượng cụm hiển thị trạng thái kết nối màu xanh (Connected).
   * Vào mục **Nodes**: Thấy xuất hiện node `docker-desktop` với trạng thái `Ready`.

---

## 4. Kiểm Tra Trạng Thái Cụm Qua Dòng Lệnh (CLI Verification)

Mở terminal và thực hiện các lệnh kiểm tra kết nối:

```bash
# 1. Kiểm tra context hiện tại
kubectl config current-context

# 2. Kiểm tra thông tin kết nối Control Plane
kubectl cluster-info

# 3. Kiểm tra danh sách Node và phiên bản Kubernetes
kubectl get nodes -o wide
```

Kết quả chuẩn mực sẽ hiển thị dạng bảng:
```text
NAME             STATUS   ROLES           AGE   VERSION
docker-desktop   Ready    control-plane   1d    v1.30.x
```

---

## 5. Cấu Hình Tiện Ích Terminal (Khuyên dùng)

Để tăng tốc độ thao tác và giảm thời gian gõ lệnh:

Thêm alias vào file cấu hình shell (`~/.zshrc`):
```bash
echo 'alias k="kubectl"' >> ~/.zshrc
source ~/.zshrc
```

Kiểm tra hoạt động:
```bash
k get nodes
```
Sau bước này, môi trường của bạn đã hoàn tất cả về mặt CLI lẫn giao diện đồ họa trực quan trên Lens, sẵn sàng để bắt đầu thực hành chuỗi bài học.
