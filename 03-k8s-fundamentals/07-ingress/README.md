# Module 07: Ingress - Cổng Vào API Gateway & Định Tuyến Lưu Lượng Lớp 7

Tài liệu này phân tích cơ chế đón nhận lưu lượng từ Internet vào cụm Kubernetes, bản chất của Ingress và Ingress Controller, kết hợp quan sát các quy tắc định tuyến trên **Lens**.

---

## 1. Ngữ Cảnh & Vấn Đề Doanh Nghiệp (Business Case & Pain Points)

### 1.1. Khủng hoảng chi phí và quản trị khi hệ thống mở rộng
Khi một công ty chuyển đổi từ Monolith sang kiến trúc Microservices, số lượng dịch vụ nội bộ có thể lên tới 20, 30 hoặc 50 services độc lập:

```text
BÀI TOÁN KHI DÙNG SERVICE LOADBALANCER CHO TỪNG DỊCH VỤ:
1. Chi phí đám mây bùng nổ:
   - Mỗi Service dạng 'LoadBalancer' trên AWS/GCP sẽ kích hoạt 1 Cloud Load Balancer vật lý (kèm IP Public riêng).
   - Chi phí trung bình: 25$/tháng cho 1 Load Balancer.
   - Với 40 Microservices: Doanh nghiệp tốn 1,000$/tháng chỉ để duy trì các bộ cân bằng tải!
2. Quản trị chứng chỉ SSL/TLS phức tạp:
   - 40 dịch vụ đòi hỏi 40 cấu hình SSL riêng biệt, nguy cơ quên gia hạn chứng chỉ dẫn đến sập web.
3. Không hỗ trợ định tuyến thông minh theo đường dẫn (Path-based Routing):
   - Không thể gom nhóm các API về cùng một tên miền chung kiểu 'api.company.com/orders'
     và 'api.company.com/users' một cách tinh gọn.
```

### 1.2. Giải pháp Kubernetes: Ingress & Ingress Controller
* Sử dụng **duy nhất 01 Load Balancer vật lý** (đại diện cho 01 IP Public duy nhất) làm cửa ngõ tiếp nhận toàn bộ lưu lượng Internet.
* Đặt một bộ định tuyến Lớp 7 (Layer 7 Reverse Proxy) thông minh ở cửa ngõ để phân loại request dựa theo **Tên miền (Host)** hoặc **Đường dẫn (Path)** và chuyển tiếp tới các Service nội bộ tương ứng.
* Tập trung hóa việc quản lý **SSL/TLS Termination** tại một điểm duy nhất.

---

## 2. Lý Thuyết Cốt Lõi: Ingress Resource vs Ingress Controller

Một trong những điểm gây hiểu lầm lớn nhất cho người mới học Kubernetes là sự phân biệt giữa **Tài nguyên Ingress** và **Bộ điều khiển Ingress Controller**:

```text
===================================================================================
                       KIẾN TRÚC ĐỊNH TUYẾN CỦA INGRESS
===================================================================================

[ NGƯỜI DÙNG INTERNET ]
        │
        │ Truy cập https://myapp.local/api hoặc https://myapp.local/
        ▼ (Chỉ 1 IP Public duy nhất)
+---------------------------------------------------------------------------------+
| INGRESS CONTROLLER (Phần mềm Reverse Proxy thực thi: NGINX / Traefik / HAProxy) |
| - Lắng nghe các quy tắc từ Kubernetes Ingress Resource.                         |
| - Xử lý giải mã SSL/TLS Termination.                                            |
| - Thực thi phân luồng Lớp 7 (Path-based / Host-based).                          |
+---------------------------------------------------------------------------------+
        │                                                │
        │ Định tuyến /api                                │ Định tuyến /
        ▼                                                ▼
+----------------------------------+             +----------------------------------+
| SERVICE: backend-service         |             | SERVICE: frontend-service        |
| (ClusterIP nội bộ)               |             | (ClusterIP nội bộ)               |
+----------------------------------+             +----------------------------------+
        │                                                │
        ├─────────────────┐                              ├─────────────────┐
        ▼                 ▼                              ▼                 ▼
+---------------+ +---------------+              +---------------+ +---------------+
| Pod Backend 1 | | Pod Backend 2 |              | Pod Frontend 1| | Pod Frontend 2|
+---------------+ +---------------+              +---------------+ +---------------+
```

### 2.1. Phân biệt Ingress và Ingress Controller

| Tiêu chí | Ingress Resource | Ingress Controller |
| :--- | :--- | :--- |
| **Bản chất** | **Bản quy tắc (Rulebook)** viết bằng YAML mô tả cách định tuyến. | **Bộ máy thực thi (Execution Engine)** chạy ngầm trong cụm để phân phối traffic. |
| **Trạng thái mặc định** | Có sẵn trong Kubernetes core API. | **Mặc định CHƯA CÓ SẴN trong cụm**. Kỹ sư phải tự cài đặt (ví dụ: Ingress-NGINX). |
| **Nếu chỉ tạo Ingress mà không có Controller** | File YAML được lưu thành công vào etcd nhưng **hoàn toàn không có traffic nào được định tuyến**! | Controller liên tục đọc các file Ingress để sinh ra file `nginx.conf` bên trong nó. |

### 2.2. Hai chiến lược định tuyến phổ biến

1. **Định tuyến theo đường dẫn (Path-based Routing)**:
   * `domain.com/api/v1` -> Trỏ về `api-service`
   * `domain.com/static` -> Trỏ về `static-file-service`
2. **Định tuyến theo tên miền (Host-based / Virtual Hosting)**:
   * `app.domain.com` -> Trỏ về `app-service`
   * `admin.domain.com` -> Trỏ về `admin-portal-service`

---

## 3. Hướng Dẫn Quan Sát Trực Quan Trên Lens IDE

Giao diện **Lens** giúp bạn quan sát toàn bộ các quy tắc định tuyến của Ingress tại một màn hình:

```text
LENS MENU > NETWORK > INGRESSES
+-----------------------------------------------------------------------------------------+
| Name           Namespace   LoadBalancers   Rules                                  Age   |
| main-ingress   default     localhost       myapp.local/api, myapp.local/          3m    |
+-----------------------------------------------------------------------------------------+
```

### Các thao tác trực quan chính trên Lens:
1. **Kiểm tra quy tắc định tuyến (Routing Rules)**:
   * Vào mục **Network > Ingresses**, bấm vào `main-ingress`.
   * Màn hình chi tiết hiển thị bảng ánh xạ rõ ràng:
     * **Host**: `myapp.local`
     * **Path**: `/api` trỏ về Backend Service `backend-service:80`
     * **Path**: `/` trỏ về Backend Service `backend-service:80`
2. **Kiểm tra Annotations cấu hình nâng cao**:
   * Quan sát mục **Annotations**: Bạn sẽ thấy các thiết lập như `nginx.ingress.kubernetes.io/rewrite-target: /` dùng để viết lại đường dẫn URL trước khi gửi vào backend container.
3. **Theo dõi địa chỉ tiếp nhận lưu lượng**:
   * Kiểm tra cột **LoadBalancers** (hoặc Address): Xem Ingress đã được cấp IP hoặc hostname từ Ingress Controller hay chưa.

---

## 4. Bài Thực Hành Lab (Hands-on CLI)

### Bước 1: Áp dụng file cấu hình Ingress
Tại thư mục `03-k8s-fundamentals/07-ingress`, chạy lệnh:
```bash
kubectl apply -f ingress.yaml
```

### Bước 2: Kiểm tra Ingress vừa tạo qua CLI
```bash
kubectl get ingress main-ingress
```
* **Hiện tượng trên Lens**: Mục Network > Ingresses lập tức hiển thị dòng `main-ingress` cùng danh sách các Host và Path đã cấu hình.

### Bước 3: Kiểm tra định tuyến bằng lệnh curl
Để mô phỏng một truy cập từ trình duyệt có tên miền `myapp.local` gửi đến cụm Kubernetes trên máy Mac của bạn:
```bash
curl -H "Host: myapp.local" http://localhost/api
```
*(Nếu môi trường của bạn chưa cài sẵn NGINX Ingress Controller, lệnh curl trên có thể chưa trả về phản hồi từ controller. Bạn có thể cài nhanh Ingress Controller cho Docker Desktop bằng lệnh: `kubectl apply -f https://raw.githubusercontent.com/kubernetes/ingress-nginx/main/deploy/static/provider/cloud/deploy.yaml`)*.

### Bước 4: Dọn dẹp tài nguyên
```bash
kubectl delete -f ingress.yaml
```

---

## 5. Góc Nhìn Solution Architect & Tình Huống Thực Tế

> **Xu hướng hiện đại của Solution Architect**: *Sự chuyển dịch từ Ingress sang Kubernetes Gateway API.*

### Đánh giá kiến trúc:
* **Hạn chế của Ingress truyền thống**:
  * Chuẩn Ingress ban đầu quá đơn giản, thiếu các tính năng nâng cao (như Header-based routing, Traffic Splitting cho Canary/A-B testing, Rate limiting).
  * Để khắc phục, các nhà cung cấp phải nhồi nhét hàng trăm tham số vào trường `annotations`, biến file YAML thành một "mớ bòng bong" khó bảo trì và không tương thích giữa các Cloud.
* **Chuẩn mới: Kubernetes Gateway API**:
  * Phân tách quyền hạn rõ ràng theo vai trò:
    * **Platform Engineer / Cloud Architect**: Quản trị đối tượng `GatewayClass` và `Gateway` (hạ tầng, mạng, chứng chỉ SSL).
    * **Backend Developer**: Chỉ quản trị đối tượng `HTTPRoute` hoặc `GRPCRoute` (định tuyến đường dẫn của riêng service mình quản lý).
  * Hỗ trợ nguyên bản (native) các chiến lược phát hành hiện đại như **Canary Deployment** (phân phối 10% traffic vào bản mới v2, 90% vào bản cũ v1) mà không cần cài đặt thêm Service Mesh phức tạp.
