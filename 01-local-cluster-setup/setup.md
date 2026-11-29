# Hướng Dẫn Cài Đặt Môi Trường Kubernetes Local & Kết Nối Giao Diện Lens

Tài liệu này hướng dẫn thiết lập một cụm Kubernetes cục bộ trên macOS và cấu hình công cụ trực quan hóa **Lens (Kubernetes IDE)** để phục vụ toàn bộ chuỗi bài học thực hành.

---

## 1. Ngữ Cảnh & Vấn Đề Doanh Nghiệp (Business Case & Pain Points)

### Tại sao cần môi trường Kubernetes Local?
* **Chi phí đám mây (Cloud Cost)**: Một cụm Managed Kubernetes trên Cloud (như AWS EKS hay GCP GKE) tốn từ 70$ đến hàng trăm USD mỗi tháng chỉ riêng phí duy trì Control Plane và máy ảo worker.
* **Tốc độ phản hồi (Feedback Loop)**: Kiểm thử file cấu hình YAML trực tiếp trên Cloud thường mất nhiều phút do độ trễ mạng, xác thực IAM và quá trình cấp phát tài nguyên chậm chạp.
* **Rủi ro vận hành (Blast Radius)**: Thử nghiệm các thao tác phá hủy (như xóa Pod, ngắt Service, stress test CPU/RAM) trên môi trường Staging dùng chung có thể ảnh hưởng đến công việc của các thành viên khác trong nhóm.

**Mục tiêu**: Xây dựng một môi trường Kubernetes mini ngay trên máy Mac cá nhân, khởi chạy nhanh trong 1 phút, miễn phí 100%, sẵn sàng xóa đi dựng lại bất kỳ lúc nào.

---

## 2. Các Lựa Chọn Khởi Tạo Cụm Kubernetes Trên Docker Desktop

Trên các phiên bản Docker Desktop mới, khi vào **Settings > Kubernetes** (hoặc màn hình **Create Kubernetes Cluster**), Docker Desktop cung cấp trực tiếp 2 tùy chọn khởi tạo cụm:

| Tiêu chí | `kind` (Multi-Node Cluster) | `Kubeadm` (Single-Node Cluster) |
| :--- | :--- | :--- |
| **Cấu trúc Node** | Cho phép kéo thanh trượt từ **1 đến 10 Nodes** (1 Control Plane + các Worker Nodes). | Cố định **01 Node duy nhất** (`docker-desktop`) đóng vai trò cả Control Plane lẫn Worker. |
| **Giá trị học tập Kiến trúc** | **Cao**: Quan sát được `kube-scheduler` phân bổ các Pod sang nhiều máy khác nhau trên Lens. | **Cơ bản**: Mọi Pod đều chạy chung trên 1 máy duy nhất. |
| **Tài nguyên tiêu thụ** | Cao hơn (mỗi Node chạy một container hệ thống riêng). Chọn **3 Nodes** phù hợp cho máy Mac RAM >= 16GB. | Nhẹ nhất, tiêu thụ ít RAM và CPU nhất (phù hợp máy Mac RAM 8GB). |
| **Mạng & Port Forwarding** | Cần bật tính năng `containerd image store` trong Docker Desktop. | Tích hợp trực tiếp mạng `localhost` cho LoadBalancer/NodePort/Ingress ổn định. |

### Lựa chọn 1: Dùng `kind` tích hợp trong Docker Desktop (Khuyên dùng nếu RAM >= 16GB)
1. Chọn mục **kind**.
2. Nếu Docker Desktop báo `Requires the containerd image store`, nhấn vào đường dẫn màu xanh đó (hoặc vào **Settings > General** và tích chọn **Use containerd for pulling and storing images**), sau đó Apply & Restart.
3. Kéo thanh trượt **Node(s)** lên mức **3** (gồm 1 Control Plane và 2 Worker Nodes) để quan sát cơ chế điều phối đa máy chủ trên Lens.
4. Giữ nguyên tùy chọn **Kubernetes version** mặc định mới nhất.
5. Ở mục **Advanced settings**: **Không tích** ô `Show system containers (advanced)` để tránh làm rối danh sách container thông thường khi chạy lệnh `docker ps`.
6. Nhấn **Create** và đợi cụm khởi chạy hoàn tất.

### Lựa chọn 2: Dùng `Kubeadm` tích hợp trong Docker Desktop (Khuyên dùng nếu muốn gọn nhẹ)
1. Chọn mục **Kubeadm**.
2. Bỏ chọn `Show system containers (advanced)`.
3. Nhấn **Create** (hoặc **Apply & restart**). Đợi biểu tượng Kubernetes ở góc dưới bên trái Docker Desktop chuyển sang màu xanh lá cây.

### Lựa chọn 3: Cài đặt `kind` độc lập qua Homebrew (Dùng dòng lệnh thuần)
Nếu muốn tạo và quản lý cụm hoàn toàn bằng CLI không qua giao diện Docker Desktop:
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
