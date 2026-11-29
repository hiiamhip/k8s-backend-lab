# Module 07: Ingress - Cổng Vào API Gateway & Định Tuyến Từ Internet

Tài liệu này là mảnh ghép cuối cùng nối tiếp toàn bộ các module trước: khi toàn bộ các Microservices (`backend-service`, `frontend-service`...) đã chạy ổn định bên trong cụm với Service `ClusterIP`, làm thế nào để đón người dùng từ bên ngoài Internet vào đúng dịch vụ mà không làm bùng nổ chi phí Load Balancer?

---

## 1. Ngữ Cảnh & Bài Toán Cụ Thể (Nối Tiếp Module 06)

Đến hết Module 06, mọi thứ bên trong cụm (Pod, Deployment, ClusterIP Service, ConfigMap, Secret, Probes, Database Storage) đều hoạt động trơn tru. Nhưng hiện tại các Service đều là `ClusterIP` — tức là **chỉ gọi được từ bên trong cụm**.

Giả sử hệ thống công ty có **30 Microservices** (Order Service, User Service, Payment Service, Catalog Service...):
* **Cách làm tốn kém**: Nếu bạn đổi cả 30 Service đó thành `type: LoadBalancer`, Cloud Provider (AWS/GCP) sẽ tạo ra **30 cái Load Balancer thật với 30 địa chỉ IP Public riêng** (~25$/tháng x 30 = 750$/tháng chỉ cho tiền cân bằng tải, chưa kể rối rắm quản lý 30 chứng chỉ SSL).
* **Cách làm chuẩn kiến trúc**: Chỉ mở **01 cổng vào duy nhất** đặt ở rìa cụm Kubernetes (gọi là **Ingress Controller**). Mọi request từ Internet đều đi qua cổng này, sau đó nó nhìn vào tên miền hoặc đường dẫn URL để chia về đúng Service nội bộ.

```text
                       NGƯỜI DÙNG INTERNET
                                │
             Gọi: http://myapp.local/api  hoặc  http://myapp.local/
                                │
                                ▼ (Chỉ đi qua 1 cửa ngõ duy nhất)
+---------------------------------------------------------------------------------+
| INGRESS CONTROLLER (Phần mềm Reverse Proxy thực thi: NGINX / Traefik)           |
| Đọc các quy tắc từ đối tượng Ingress ('main-ingress') để chia luồng traffic     |
+---------------------------------------------------------------------------------+
               │                                           │
    Path: /api │                                   Path: / │
               ▼                                           ▼
  [ backend-service:80 ]                      [ frontend-service:80 ]
    (ClusterIP nội bộ)                          (ClusterIP nội bộ)
```

---

## 2. Đọc Hiểu Từng Dòng Mã Nguồn `ingress.yaml`

Hãy đọc toàn bộ file [ingress.yaml](file:///Users/trantuanhiep/Documents/Code/k8s-backend-lab/03-k8s-fundamentals/07-ingress/ingress.yaml):

```yaml
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: main-ingress
  annotations:
    nginx.ingress.kubernetes.io/rewrite-target: /
spec:
  rules:
    - host: myapp.local
      http:
        paths:
          - path: /api
            pathType: Prefix
            backend:
              service:
                name: backend-service
                port:
                  number: 80
          - path: /
            pathType: Prefix
            backend:
              service:
                name: backend-service
                port:
                  number: 80
```

### Giải thích chi tiết từng trường cấu hình:

1. **`apiVersion: networking.k8s.io/v1` và `kind: Ingress`**:
   * Khai báo một bảng quy tắc định tuyến HTTP/HTTPS tên là `main-ingress`.
2. **`metadata.annotations`**:
   * `nginx.ingress.kubernetes.io/rewrite-target: /`: Ghi chú đặc biệt dành cho NGINX Ingress Controller. Nghĩa là khi người dùng gọi `myapp.local/api`, NGINX sẽ cắt phần `/api` viết lại thành `/` trước khi chuyển vào `backend-service`.
3. **`spec.rules[].host: myapp.local`**:
   * Quy định tên miền áp dụng luật này (Virtual Host). Nếu request gửi đến không mang tên miền `myapp.local`, quy tắc này sẽ không kích hoạt.
4. **`http.paths`**: Danh sách các đường dẫn (Path-based Routing):
   * **`path: /api`**, **`pathType: Prefix`**: Bất kỳ đường dẫn nào bắt đầu bằng `/api` (như `/api`, `/api/orders`, `/api/users`) sẽ khớp vào luật này.
   * **`backend.service`**: Đích đến bên trong cụm khi khớp đường dẫn trên: chuyển vào Service có tên **`backend-service`** ở cổng **`80`**.

---

## 3. Phân Biệt Hai Thành Phần Hay Bị Nhầm: Ingress vs Ingress Controller

Điểm quan trọng nhất cần ghi nhớ khi làm việc với Ingress:

| Thành phần | Bản chất | Có sẵn khi vừa cài K8s không? |
| :--- | :--- | :--- |
| **Ingress Resource** (file `ingress.yaml` bạn viết) | Chỉ là **tờ giấy ghi quy tắc định tuyến** (luật chia đường dẫn). | **Có sẵn** (bạn chỉ cần chạy `kubectl apply -f ingress.yaml`). |
| **Ingress Controller** (ví dụ: `ingress-nginx`) | Là **phần mềm thực sự đứng ở cổng cụm** (như NGINX chạy trong Pod) để đọc tờ giấy quy tắc trên và điều hướng gói tin. | **KHÔNG CÓ SẴN mặc định**. Trên môi trường mới, kỹ sư phải cài đặt 1 Ingress Controller trước thì `ingress.yaml` mới thực sự chạy được traffic. |

*(Lưu ý: Trên các cụm Cloud như AWS EKS hay cụm local mới tạo, nếu chưa cài Ingress Controller, bạn vẫn `apply` được file `ingress.yaml` vào etcd, nhưng gọi vào `localhost` sẽ chưa có ai đứng ra nhận traffic).*

---

## 4. Hướng Dẫn Thực Hành Từng Bước & Đối Chiếu Trên Lens

### Bước 1: Chuẩn bị Deployment và Service làm đích đến
Nếu bạn đã dọn dẹp ở các bài trước, hãy bật lại Deployment (Module 02) và Service (Module 03) để Ingress có nơi trỏ về:
```bash
cd 03-k8s-fundamentals/07-ingress
kubectl apply -f ../02-deployment/deployment.yaml
kubectl apply -f ../03-service/service.yaml
```

### Bước 2: Áp dụng file cấu hình Ingress
```bash
kubectl apply -f ingress.yaml
```
Kiểm tra qua CLI:
```bash
kubectl get ingress main-ingress
kubectl describe ingress main-ingress
```
* **Quan sát trên Lens**:
  * Ở thanh menu bên trái, vào mục **`Network > Ingresses`** (Namespace `default`).
  * Bấm vào dòng **`main-ingress`**: Bạn sẽ nhìn thấy giao diện bảng ánh xạ rất trực quan:
    * **Host**: `myapp.local`
    * **Paths**: `/api` và `/` đều hiển thị mũi tên trỏ thẳng tới `backend-service:80`.

### Bước 3: (Tùy chọn) Cài NGINX Ingress Controller để test gọi thật trên máy Mac
Nếu cụm `docker-desktop` (`kind`) của bạn chưa cài sẵn Ingress Controller (bạn có thể kiểm tra bằng cách xem cột `Address` của `kubectl get ingress` có trống không):
1. Nếu chỉ muốn xem cấu trúc Ingress trên Lens và CLI, bạn có thể dừng ở Bước 2.
2. Nếu muốn test gọi lệnh `curl -H "Host: myapp.local" http://localhost/api` chạy thông suốt từ máy Mac vào cụm `kind`, bạn có thể cài NGINX Ingress Controller bản dành cho Kind:
   ```bash
   kubectl apply -f https://raw.githubusercontent.com/kubernetes/ingress-nginx/main/deploy/static/provider/kind/deploy.yaml
   ```
   *(Lưu ý: Trên cụm `kind` trong Docker Desktop, cổng host mapping 80/443 phụ thuộc cấu hình cổng của container node `kind`; nếu chưa cấu hình port mapping khi tạo cụm, ta có thể kiểm tra hoạt động của NGINX Ingress Controller bằng cách `kubectl port-forward -n ingress-nginx svc/ingress-nginx-controller 8080:80`, rồi gọi `curl -H "Host: myapp.local" http://localhost:8080/api`).*

### Bước 4: Dọn dẹp tài nguyên khi hoàn tất
```bash
kubectl delete -f ingress.yaml
kubectl delete -f ../03-service/service.yaml
kubectl delete -f ../02-deployment/deployment.yaml
```

---

## 5. Tổng Kết Hành Trình 7 Module & Bước Tiếp Theo

Chúc mừng bạn đã đi qua trọn vẹn 7 mảnh ghép cốt lõi của Kubernetes:

```text
[ Internet ]
     │
     ▼
[ 07. Ingress ] ──► [ 03. Service (ClusterIP) ] ──► [ 02. Deployment ]
                                                           │
                                                           ▼
[ 04. ConfigMap / Secret ] ───(Bơm cấu hình)───► [ 01. Pod & 05. Probes/Resources ]
                                                           │
                                                           ▼
                                            [ 06. PVC / PV (Database Storage) ]
```

### Bước tiếp theo để nâng tầm Solution Architect:
Hãy đọc tiếp tài liệu tổng hợp ở [04-architect-handbook/backend-to-sa-guide.md](file:///Users/trantuanhiep/Documents/Code/k8s-backend-lab/04-architect-handbook/backend-to-sa-guide.md) để nắm bộ quy trình 15 phút đọc vị bất kỳ hệ thống Kubernetes nào ngoài thực tế và cây quyết định xử lý các lỗi thường gặp (`Pending`, `ImagePullBackOff`, `CrashLoopBackOff`, `OOMKilled`).
