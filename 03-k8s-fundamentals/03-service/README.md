# Module 03: Service - Định Tuyến Mạng, Cân Bằng Tải & Service Discovery

Tài liệu này phân tích cơ chế kết nối mạng nội bộ giữa các microservices trong Kubernetes, bản chất của Service Abstraction và cách giám sát Endpoints trên giao diện **Lens**.

---

## 1. Ngữ Cảnh & Vấn Đề Doanh Nghiệp (Business Case & Pain Points)

### 1.1. Vấn đề địa chỉ IP biến động liên tục của Pod (IP Volatility)
Trong môi trường microservices, các dịch vụ cần gọi lẫn nhau liên tục (ví dụ: Frontend gọi Backend API, Backend API gọi Service Thanh toán hoặc Database). 

Tuy nhiên, trong Kubernetes:
```text
BÀI TOÁN BẾ TẮC VỀ MẠNG CỦA POD:
1. Pod có tính chất tạm bợ (Ephemeral):
   - Khi hệ thống tự động scale từ 3 Pod lên 10 Pod: Có 7 Pod mới được cấp 7 địa chỉ IP mới.
   - Khi một Node bị lỗi phần cứng: Các Pod trên đó bị xóa đi và tạo lại trên Node khác với IP hoàn toàn mới.
   - Khi cập nhật phiên bản (Rolling Update): Toàn bộ Pod cũ bị tiêu diệt, mang theo IP cũ biến mất.
2. Hậu quả:
   - Nếu Frontend cấu hình IP tĩnh để gọi Backend: Toàn bộ kết nối sẽ đứt gãy sau mỗi lần deploy hoặc scale.
   - Nếu tự dựng các phần mềm cân bằng tải như NGINX hoặc HAProxy thủ công:
     Kỹ sư phải liên tục viết script cập nhật file cấu hình upstream mỗi khi có Pod sinh ra hoặc mất đi.
```

### 1.2. Giải pháp Kubernetes: Service Abstraction
Kubernetes giải quyết triệt để bài toán này bằng đối tượng **Service**:
* Cung cấp một **Địa chỉ IP ảo cố định (ClusterIP)** không bao giờ thay đổi trong suốt vòng đời của Service.
* Cung cấp một **Tên miền DNS nội bộ ổn định**: Ví dụ `backend-service` hoặc `backend-service.default.svc.cluster.local`.
* Tự động theo dõi các Pod sống khỏe mạnh và thực hiện cân bằng tải tuần tự (Load Balancing) đến các Pod đó.

---

## 2. Lý Thuyết Cốt Lõi: Cơ Chế Hoạt Động Của Service

### 2.1. Cầu nối giữa Service và Pod: Nhãn (Label Selector) & Endpoints
Service không trực tiếp chứa container. Cơ chế liên kết hoạt động như sau:
1. Service sử dụng trường `spec.selector` (ví dụ: `app: backend-api`) để tìm kiếm các Pod mang nhãn tương ứng.
2. Kubernetes tự động tạo ra một đối tượng phụ trợ tên là **Endpoints** (hoặc EndpointSlices), chứa danh sách IP thực tế của tất cả các Pod thỏa mãn điều kiện và đang ở trạng thái `Ready`.
3. Khi người dùng hoặc microservice khác gửi request tới IP của Service, thành phần `kube-proxy` trên các Node sẽ chuyển tiếp gói tin trực tiếp tới một trong các IP nằm trong danh sách Endpoints.

```text
===================================================================================
                     LUỒNG ĐỊNH TUYẾN MẠNG CỦA SERVICE
===================================================================================

[ CLIENT / FRONTEND POD ]
         │
         │ Gửi HTTP Request tới DNS: "http://backend-service:80"
         ▼
+---------------------------------------------------------------------------------+
| KUBERNETES SERVICE: backend-service                                             |
| Địa chỉ IP ảo cố định: 10.96.0.45 (ClusterIP) - Không bao giờ đổi               |
| Selector: app=backend-api                                                       |
+---------------------------------------------------------------------------------+
         │
         │ Tự động tra cứu danh sách Endpoints (do kube-proxy định tuyến iptables)
         ▼
+---------------------------------------------------------------------------------+
| ENDPOINTS: backend-service                                                      |
| Danh sách IP các Pod khỏe mạnh: [ 10.244.0.12, 10.244.0.13, 10.244.0.14 ]      |
+---------------------------------------------------------------------------------+
         │                           │                           │
         ├───────────────────────────┼───────────────────────────┤
         ▼ (Cân bằng tải Round-Robin)▼                           ▼
+-----------------+         +-----------------+         +-----------------+
| Pod 1           |         | Pod 2           |         | Pod 3           |
| IP: 10.244.0.12 |         | IP: 10.244.0.13 |         | IP: 10.244.0.14 |
+-----------------+         +-----------------+         +-----------------+
```

### 2.2. Bảng so sánh 3 loại Service phổ biến nhất

| Loại Service | Phạm vi truy cập | Cơ chế hoạt động | Ngữ cảnh sử dụng |
| :--- | :--- | :--- | :--- |
| **`ClusterIP`** *(Mặc định)* | Chỉ trong nội bộ Cluster. | Cấp 1 IP ảo nội bộ và DNS. Bên ngoài Internet hoàn toàn không thể gọi tới. | Dùng cho **Backend Microservices, Database nội bộ, Redis Cache**. |
| **`NodePort`** | Mạng nội bộ và bên ngoài cụm. | Mở một cổng tĩnh (từ dải 30000-32767) trên TẤT CẢ các Worker Node vật lý. Truy cập qua `<Node-IP>:<NodePort>`. | Dùng trong môi trường kiểm thử (Lab/Staging) hoặc mạng On-Premise nội bộ. |
| **`LoadBalancer`** | Toàn bộ Internet. | Tương tác với Cloud Provider (AWS, GCP, Azure) để tự động cấp phát một Load Balancer vật lý (kèm IP Public). | Dùng khi cần public trực tiếp dịch vụ ra Internet (lưu ý chi phí đám mây cao). |

---

## 3. Hướng Dẫn Quan Sát Trực Quan Trên Lens IDE

Giao diện **Lens** giúp bạn quan sát rõ ràng mối quan hệ giữa Service và các Pod IP:

```text
LENS MENU > NETWORK > SERVICES
+-----------------------------------------------------------------------------------------+
| Name              Namespace   Type        Cluster IP    Ports         External IP   Age |
| backend-service   default     ClusterIP   10.96.0.45    80:31234/TCP  <none>        2m  |
+-----------------------------------------------------------------------------------------+

LENS MENU > NETWORK > ENDPOINTS
+-----------------------------------------------------------------------------------------+
| Name              Namespace   Endpoints                                          Age    |
| backend-service   default     10.244.0.12:80, 10.244.0.13:80, 10.244.0.14:80     2m     |
+-----------------------------------------------------------------------------------------+
```

### Các thao tác trực quan chính trên Lens:
1. **Kiểm tra thông tin Service (Service Details)**:
   * Vào mục **Network > Services**, bấm vào `backend-service`.
   * Quan sát: **Cluster IP**, danh sách cổng (`Port -> TargetPort`), và mục **Selector** (`app=backend-api`).
2. **Kiểm tra danh sách Endpoints liên kết**:
   * Vào mục **Network > Endpoints**, bấm vào `backend-service`.
   * Bạn sẽ thấy danh sách cụ thể từng địa chỉ IP của các Pod đang được Service quản lý.
   * Nếu bạn scale tăng số lượng Pod trong Deployment, danh sách Endpoints trên màn hình này sẽ tự động nhảy số thêm IP ngay tức thì.
3. **Thực hiện Port Forward trực tiếp từ Service**:
   * Tại màn hình chi tiết Service trong Lens, bấm nút **Port Forward**.
   * Nhập cổng muốn mở trên máy Mac (ví dụ `8080`). Lens sẽ chuyển hướng lưu lượng từ `localhost:8080` qua Service tới các Pod phía sau một cách mượt mà.

---

## 4. Bài Thực Hành Lab (Hands-on CLI)

### Bước 1: Đảm bảo Deployment đang hoạt động
Nếu chưa chạy Deployment từ bài trước, hãy áp dụng lại:
```bash
kubectl apply -f ../02-deployment/deployment.yaml
```

### Bước 2: Tạo Service kết nối nội bộ
Tại thư mục `03-k8s-fundamentals/03-service`, áp dụng cấu hình:
```bash
kubectl apply -f service.yaml
```

### Bước 3: Kiểm tra Service và Endpoints qua CLI
```bash
# Xem thông tin Service
kubectl get svc backend-service

# Xem danh sách IP thực tế của Pods được gắn vào Service
kubectl get endpoints backend-service
```
* Đối chiếu kết quả lệnh trên với danh sách IP của Pod:
```bash
kubectl get pods -o wide -l app=backend-api
```
-> Bạn sẽ thấy các địa chỉ IP trong Endpoints trùng khớp 100% với IP của 3 Pod đang chạy.

### Bước 4: Kiểm thử Service Discovery & DNS nội bộ bằng Pod tạm thời
Để kiểm tra xem các Pod khác có thể gọi tên miền `http://backend-service` được hay không, khởi chạy một container curl độc lập:
```bash
kubectl run curl-client --image=curlimages/curl --restart=Never -it --rm -- \
  curl -s http://backend-service
```
* **Kết quả quan sát**: Màn hình in ra phản hồi từ một trong các Pod Backend.
* Chạy lại lệnh trên nhiều lần: Bạn sẽ nhận thấy traffic được tự động phân phối luân phiên tới các Pod khác nhau trong cụm.

### Bước 5: Thử nghiệm hiện tượng "Mất Endpoints" (Lỗi phổ biến nhất)
Mở file `service.yaml`, cố tình sửa nhãn trong phần `selector` thành `app: wrong-label` và apply lại:
```bash
# Giả lập lỗi gõ sai nhãn
kubectl apply -f - <<EOF
apiVersion: v1
kind: Service
metadata:
  name: backend-service
spec:
  type: ClusterIP
  selector:
    app: wrong-label
  ports:
    - port: 80
      targetPort: 80
EOF
```
Kiểm tra lại endpoints:
```bash
kubectl get endpoints backend-service
```
* **Hiện tượng trên Lens & CLI**: Cột Endpoints hiển thị `<none>`.
* Trên Lens: Mở mục Network > Endpoints, bạn sẽ thấy danh sách trống trơn. Đây là nguyên nhân số 1 dẫn đến lỗi mất kết nối giữa các microservices!

### Bước 6: Khôi phục cấu hình chuẩn và dọn dẹp
```bash
kubectl apply -f service.yaml
kubectl delete -f service.yaml
```

---

## 5. Góc Nhìn Solution Architect & Tình Huống Thực Tế

> **Tình huống phỏng vấn SA**: *Một cụm Kubernetes có 50 Microservices. Mỗi microservice có nên tạo một Service dạng `type: LoadBalancer` để các service khác gọi nhau không?*

### Phân tích kiến trúc:
* **Tuyệt đối không!**
* **Vấn đề chi phí (Cost)**: Trên Cloud (như AWS), mỗi Service `LoadBalancer` sẽ sinh ra một Network Load Balancer (NLB) thật với chi phí khoảng 20-30$/tháng. 50 services sẽ tiêu tốn hơn 1,000$/tháng chỉ riêng tiền Load Balancer.
* **Độ trễ và bảo mật (Latency & Security)**: Nếu gọi qua LoadBalancer công khai, gói tin phải đi vòng ra ngoài Internet rồi mới quay ngược lại cụm, gây tăng độ trễ và mở rộng bề mặt tấn công mạng.
* **Chuẩn thiết kế**:
  * 100% giao tiếp giữa các Microservices nội bộ **bắt buộc dùng Service loại `ClusterIP`**.
  * Chỉ các cổng đón khách từ Internet mới đi qua một tầng gateway duy nhất: **Ingress** (Module 07).
