# Module 03: Service - Địa Chỉ IP Cố Định, DNS Nội Bộ & Cân Bằng Tải

Tài liệu này tiếp nối trực tiếp vấn đề phát hiện ở cuối Module 02: Deployment tạo ra nhiều bản sao Pod nằm rải trên các Node khác nhau với địa chỉ IP thay đổi liên tục. Bài học này giải quyết bài toán định tuyến và kết nối ổn định bằng đối tượng **Service**.

---

## 1. Ngữ Cảnh & Bài Toán Cụ Thể (Nối Tiếp Module 02)

Từ kết quả thực hành Module 02, hệ thống của bạn đang có 3 Pod của `backend-api-deployment` chạy rải rác trên `desktop-worker` và `desktop-worker2`.

```text
BẾ TẮC KẾT NỐI KHI CHƯA CÓ SERVICE:
[ Pod Frontend ] muốn gọi API tới nhóm 3 Pod Backend bên dưới:
  - Pod Backend 1: IP 10.244.1.10 (trên desktop-worker)
  - Pod Backend 2: IP 10.244.2.15 (trên desktop-worker2)
  - Pod Backend 3: IP 10.244.1.18 (trên desktop-worker)

VẤN ĐỀ:
1. Nếu cấu hình cứng 3 IP này vào code Frontend: Khi 1 Pod Backend bị restart, nó được cấp
   IP mới (ví dụ 10.244.2.22). Frontend gọi vào IP cũ sẽ bị lỗi kết nối ngay lập tức.
2. Khi scale lên 5 Pod: Có thêm 2 IP mới sinh ra, Frontend không tự biết để chia tải sang.
```

### Giải pháp Kubernetes: Service
**Service** là một đối tượng mạng trừu tượng đứng phía trước nhóm Pod để làm 3 việc:
1. Cấp **01 địa chỉ IP ảo cố định** (không bao giờ đổi dù các Pod phía sau có chết đi sống lại bao nhiêu lần).
2. Cấp **01 tên miền DNS nội bộ cố định** (ví dụ: `http://backend-service`).
3. Tự động theo dõi danh sách IP thực tế của các Pod khỏe mạnh và chia tải đều (**Load Balancing**) cho chúng.

---

## 2. Đọc Hiểu Từng Dòng Mã Nguồn `service.yaml`

Hãy đọc toàn bộ file [service.yaml](file:///Users/trantuanhiep/Documents/Code/k8s-backend-lab/03-k8s-fundamentals/03-service/service.yaml):

```yaml
apiVersion: v1
kind: Service
metadata:
  name: backend-service
  labels:
    app: backend-api
spec:
  type: ClusterIP
  selector:
    app: backend-api
  ports:
    - name: http
      protocol: TCP
      port: 80
      targetPort: 80
```

### Giải thích chi tiết từng trường cấu hình:

1. **`metadata.name: backend-service`**:
   * Tên của Service. Đồng thời, `coredns` (Pod DNS hệ thống bạn thấy trên Lens) sẽ tự động đăng ký tên miền nội bộ là **`backend-service`**. Bất kỳ Pod nào trong cùng Namespace chỉ cần gọi `http://backend-service` là kết nối được.
2. **`spec.type: ClusterIP`**:
   * Loại Service mặc định của Kubernetes: Chỉ cấp 1 IP ảo nội bộ (`ClusterIP`) dùng để các Pod bên trong cụm giao tiếp với nhau. Người dùng ngoài Internet không thể gọi thẳng vào IP này.
3. **`spec.selector` (`app: backend-api`)**:
   * **Đây là cầu nối quan trọng nhất**: Service không chứa code, nó dùng bộ lọc nhãn `app: backend-api` để tự động tìm toàn bộ các Pod đang mang nhãn `app: backend-api` (khớp với nhãn trong `deployment.yaml` ở Module 02).
4. **`spec.ports`**:
   * `port: 80`: Cổng mà Service mở ra để các Pod khác gọi vào (`http://backend-service:80`).
   * `targetPort: 80`: Cổng thực tế mà container bên trong Pod Backend đang lắng nghe (`containerPort: 80` trong `deployment.yaml`).

---

## 3. Luồng Hoạt Động: Cơ Chế `Service` -> `Endpoints` -> `Pods`

Khi bạn tạo `backend-service`, Kubernetes tự động sinh ra một đối tượng đi kèm tên là **`Endpoints`** chứa danh sách IP hiện tại của các Pod khớp nhãn:

```text
[ POD FRONTEND / CLIENT TRONG CỤM ]
         │
         │ Gọi tên miền: http://backend-service:80
         ▼ (CoreDNS dịch tên miền thành ClusterIP: 10.96.x.x)
+-----------------------------------------------------------------------+
| SERVICE: backend-service (ClusterIP cố định, Selector: app=backend-api)|
+-----------------------------------------------------------------------+
         │
         │ Tra cứu danh sách IP sống trong đối tượng phụ trợ ENDPOINTS
         ▼
+-----------------------------------------------------------------------+
| ENDPOINTS: backend-service                                            |
| Tự động cập nhật theo thời gian thực:                                 |
|   - 10.244.1.10:80                                                    |
|   - 10.244.2.15:80                                                    |
|   - 10.244.1.18:80                                                    |
+-----------------------------------------------------------------------+
         │                        │                        │
         ▼                        ▼                        ▼
  [ Pod Backend 1 ]        [ Pod Backend 2 ]        [ Pod Backend 3 ]
```

### Bảng phân biệt 3 loại Service phổ biến:

| Loại Service | Phạm vi gọi được | Ngữ cảnh sử dụng |
| :--- | :--- | :--- |
| **`ClusterIP`** *(Mặc định)* | Chỉ bên trong Cluster. | Giao tiếp nội bộ: Frontend gọi Backend, Backend gọi Database/Redis. |
| **`NodePort`** | Gọi được từ máy ngoài qua IP của Node + 1 cổng tĩnh (30000-32767). | Dùng để test nhanh trong môi trường nội bộ/lab. |
| **`LoadBalancer`** | Gọi từ Internet công khai qua IP Public của Cloud Load Balancer. | Dùng khi muốn đưa một dịch vụ ra ngoài Internet (tuy nhiên chi phí cao, thực tế thường dùng Ingress ở Module 07). |

---

## 4. Hướng Dẫn Thực Hành Từng Bước & Đối Chiếu Trên Lens

### Bước 1: Đảm bảo Deployment của Module 02 đang chạy
Nếu cuối Module 02 bạn đã xóa Deployment, hãy bật lại nó để có sẵn 3 Pod làm đích đến cho Service:
```bash
cd 03-k8s-fundamentals/03-service
kubectl apply -f ../02-deployment/deployment.yaml
```
Kiểm tra trên Lens mục `Workloads > Pods` (Namespace `default`) thấy đủ 3 Pod `Running`.

### Bước 2: Tạo Service `backend-service`
```bash
kubectl apply -f service.yaml
```
* **Quan sát trên Lens**:
  1. Vào menu bên trái: **`Network > Services`**. Bạn sẽ thấy `backend-service`, cột **Type** là `ClusterIP`, cột **Cluster IP** có một địa chỉ dạng `10.96.x.x`.
  2. Vào menu bên trái: **`Network > Endpoints`**. Bấm vào dòng `backend-service` -> Bạn sẽ thấy danh sách **chính xác 3 IP của 3 Pod Backend** được tự động điền vào đây!

### Bước 3: Kiểm chứng tự động cập nhật Endpoints trên CLI và Lens
Đối chiếu trực tiếp bằng CLI:
```bash
kubectl get svc backend-service
kubectl get endpoints backend-service
kubectl get pods -o wide -l app=backend-api
```
* Bạn sẽ thấy IP trong `kubectl get endpoints` khớp 100% với cột `IP` của 3 Pod.
* **Thử nghiệm Declarative**: Mở file `../02-deployment/deployment.yaml`, sửa `replicas: 3` thành `replicas: 5` rồi chạy `kubectl apply -f ../02-deployment/deployment.yaml`. Quay lại nhìn mục **`Network > Endpoints`** trên Lens: danh sách IP tự động tăng từ 3 lên 5 ngay tức thì mà bạn không cần sửa bất kỳ dòng nào trong `service.yaml`! *(Nhớ sửa `replicas` lại về `3` và apply lại nếu muốn tiết kiệm RAM).*

### Bước 4: Dùng một Pod tạm để gọi thử `http://backend-service` từ bên trong cụm
Vì `ClusterIP` chỉ gọi được từ bên trong cụm, ta tạo tạm một container có công cụ `curl` chạy bên trong cụm để kiểm tra DNS nội bộ (tự xóa sau khi thoát nhờ cờ `--rm`):
```bash
kubectl run curl-test --image=curlimages/curl --restart=Never -it --rm -- \
  curl -s http://backend-service
```
* **Kết quả quan sát**: Hệ thống trả về thông tin Server name (chính là tên của 1 trong các Pod Backend) và IP của Pod đó.
* Nếu chạy lại lệnh trên 3-4 lần liên tiếp, bạn sẽ thấy **Server name thay đổi luân phiên** giữa các Pod khác nhau — đó chính là tính năng cân bằng tải (Load Balancing) tự động của Service!

### Bước 5: Thử nghiệm lỗi phổ biến nhất (Gõ sai Selector Label)
Để nhớ sâu cơ chế ghép nối của `selector`:
1. Mở file [service.yaml](file:///Users/trantuanhiep/Documents/Code/k8s-backend-lab/03-k8s-fundamentals/03-service/service.yaml), cố tình sửa dòng `app: backend-api` trong `spec.selector` thành `app: wrong-name` và lưu lại.
2. Áp dụng cấu hình mới:
   ```bash
   kubectl apply -f service.yaml
   kubectl get endpoints backend-service
   ```
* **Hiện tượng trên CLI & Lens**: Cột Endpoints hiển thị `<none>` (trống trơn trên Lens mục `Network > Endpoints`). Khi gặp lỗi mất kết nối trong dự án thực tế, kiểm tra `Endpoints` trống hay không là thao tác chẩn đoán đầu tiên.

### Bước 6: Khôi phục chuẩn và dọn dẹp
1. Sửa lại `app: wrong-name` trong [service.yaml](file:///Users/trantuanhiep/Documents/Code/k8s-backend-lab/03-k8s-fundamentals/03-service/service.yaml) về đúng `app: backend-api` và lưu file.
2. Áp dụng lại và dọn dẹp khi học xong:
```bash
# Áp dụng lại file service chuẩn để thấy Endpoints có lại danh sách IP
kubectl apply -f service.yaml

# Dọn dẹp bài lab khi học xong
kubectl delete -f service.yaml
kubectl delete -f ../02-deployment/deployment.yaml
```

---

## 5. Câu Hỏi Thực Tế & Cầu Nối Sang Module 04

> **Vấn đề phát sinh từ Module 03:**
> Lúc này các Microservice bên trong cụm đã gọi được nhau ổn định qua tên miền Service (ví dụ Backend API có thể gọi sang `postgres-service`).
> Nhưng trong mã nguồn Backend API (`02-app-source/server.js`), làm thế nào để ứng dụng biết phải kết nối tới `DB_HOST = "postgres-service"`, `PORT = 3000` hay mật khẩu Database mà **không phải viết cứng (hardcode)** trực tiếp vào trong code hay Docker image?

Đó chính là bài toán tách biệt cấu hình bằng **ConfigMap & Secret** ở **Module 04**.
