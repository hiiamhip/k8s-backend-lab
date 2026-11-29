# Module 05: Health Checks (Probes) & Quản Lý Tài Nguyên (Requests/Limits)

Tài liệu này tiếp nối trực tiếp vấn đề phát hiện ở cuối Module 04: làm sao Kubernetes biết chính xác thời điểm ứng dụng đã sẵn sàng phục vụ khách hàng, phát hiện khi tiến trình bị treo ngầm, và ngăn chặn một container bị lỗi bộ nhớ làm sập toàn bộ Worker Node.

---

## 1. Ngữ Cảnh & Bài Toán Cụ Thể (Nối Tiếp Module 04)

Khi ứng dụng Backend chạy thực tế trên cụm 3-node, chỉ kiểm tra trạng thái container `Running` là chưa đủ vì 3 tình huống sau thường xuyên xảy ra:

1. **Ứng dụng đang khởi động nhưng đã nhận khách**: Container vừa bật lên (trạng thái đã là `Running`), nhưng code bên trong cần thêm 10 giây để kết nối xong với Database. Nếu Service gửi request vào ngay lúc này, người dùng nhận lỗi `502 Bad Gateway`.
2. **Tiến trình bị treo ngầm (Deadlock)**: Code gặp lỗi vòng lặp vô tận hoặc treo Event Loop. Tiến trình vẫn tồn tại (container không tự thoát), nhưng không trả lời được bất kỳ request HTTP nào.
3. **Một container lỗi làm sập cả máy chủ (Noisy Neighbor)**: Một Pod bị lỗi rò rỉ bộ nhớ (Memory Leak) ngốn hết toàn bộ RAM của `desktop-worker`, khiến các Pod khác trên cùng máy `desktop-worker` bị hệ điều hành tắt hàng loạt.

```text
GIẢI PHÁP CỦA KUBERNETES:
1. Readiness Probe : Kiểm tra xem Pod đã SẴN SÀNG NHẬN TRAFFIC chưa? (Nếu chưa -> Tạm ngắt khỏi Service).
2. Liveness Probe  : Kiểm tra xem Pod còn SỐNG HAY ĐÃ TREO NGẦM? (Nếu chết/treo -> Kill và Restart container).
3. Requests/Limits : Đóng khung lượng CPU và RAM tối thiểu/tối đa cho từng container.
```

---

## 2. Đọc Hiểu Từng Dòng Mã Nguồn `deployment-probes-resources.yaml`

Hãy đọc toàn bộ file [deployment-probes-resources.yaml](file:///Users/trantuanhiep/Documents/Code/k8s-backend-lab/03-k8s-fundamentals/05-probes-and-resources/deployment-probes-resources.yaml):

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: backend-production-ready
  labels:
    app: backend-api
spec:
  replicas: 2
  selector:
    matchLabels:
      app: backend-api
  template:
    metadata:
      labels:
        app: backend-api
    spec:
      containers:
        - name: backend-api
          image: nginxdemos/hello:plain-text
          ports:
            - containerPort: 80
              name: http
          resources:
            requests:
              cpu: "100m"
              memory: "128Mi"
            limits:
              cpu: "500m"
              memory: "256Mi"
          livenessProbe:
            httpGet:
              path: /
              port: 80
            initialDelaySeconds: 5
            periodSeconds: 10
            timeoutSeconds: 2
            failureThreshold: 3
          readinessProbe:
            httpGet:
              path: /
              port: 80
            initialDelaySeconds: 3
            periodSeconds: 5
            timeoutSeconds: 2
            failureThreshold: 2
```

### Giải thích chi tiết từng khối cấu hình:

#### A. Khối `resources` (Giới hạn phần cứng)
* **`requests` (`cpu: "100m"`, `memory: "128Mi"`)**: Mức tài nguyên tối thiểu được cam kết dành riêng cho container. `kube-scheduler` dùng con số này để tìm Node còn đủ chỗ trống trước khi đặt Pod vào.
* **`limits` (`cpu: "500m"`, `memory: "256Mi"`)**: Ngưỡng trần tối đa container được phép sử dụng:
  * Nếu vượt **`limits.cpu`**: Kubernetes **không giết** container, chỉ bóp băng thông CPU lại (**CPU Throttling**) khiến xử lý chậm đi.
  * Nếu vượt **`limits.memory`**: Hệ điều hành Linux sẽ bắn chết container ngay lập tức với mã lỗi **`OOMKilled` (Exit Code 137)** để bảo vệ các Pod khác trên cùng Node.

#### B. Khối `livenessProbe` và `readinessProbe`
Cả hai đều cấu hình `kubelet` định kỳ gọi thử HTTP GET tới `path: /` ở `port: 80` bên trong container:
* **`initialDelaySeconds`**: Sau khi container bật lên, đợi bao nhiêu giây mới bắt đầu kiểm tra lần đầu (tránh giết nhầm app lúc vừa khởi động).
* **`periodSeconds`**: Chu kỳ kiểm tra lặp lại (ví dụ: cứ 5 giây hoặc 10 giây kiểm tra 1 lần).
* **`timeoutSeconds`**: Quá thời gian này mà app không trả lời thì tính là 1 lần thất bại.
* **`failureThreshold`**: Thất bại liên tiếp bao nhiêu lần thì Kubernetes ra tay hành động.

### Bảng phân biệt hành động của 2 Probes (Rất hay hỏi khi phỏng vấn):

| Đặc điểm | `readinessProbe` (Sẵn sàng) | `livenessProbe` (Sự sống) |
| :--- | :--- | :--- |
| **Hành động khi Fail** | **Tạm rút IP của Pod ra khỏi Service Endpoints** (ngừng nhận request mới). Container **KHÔNG bị restart**. | **KILL và RESTART** lại container ngay lập tức. |
| **Nên kiểm tra gì?** | Được phép kiểm tra kết nối Database, Redis (như endpoint `/ready` trong `02-app-source/server.js`). | **Chỉ kiểm tra tiến trình còn phản hồi không**, tuyệt đối không ping Database bên ngoài (tránh việc DB sập làm toàn bộ Pod backend bị restart dây chuyền). |

*(Ngoài ra còn có `startupProbe` dùng bảo vệ riêng cho các app khởi động rất chậm như Java Spring Boot để tạm hoãn 2 probe trên cho đến khi app bật xong).*

---

## 3. Luồng Hoạt Động Thực Tế Của Probes & QoS

```text
KHI CONTAINER BẮT ĐẦU CHẠY:
1. Container bật lên -> Trạng thái trên Lens: Running, nhưng cột Ready là [ 0/1 ] (chưa nhận traffic).
2. Sau 3 giây (initialDelaySeconds) -> Kubelet gọi readinessProbe:
   - Nếu HTTP 200: Cột Ready đổi thành [ 1/1 ] -> Service thêm IP của Pod vào Endpoints để nhận khách.
   - Nếu Lỗi (500/Timeout) 2 lần liên tiếp -> Cột Ready về lại [ 0/1 ] -> Ngắt IP khỏi Service.
3. Song song đó, mỗi 10 giây -> Kubelet gọi livenessProbe:
   - Nếu Lỗi 3 lần liên tiếp -> Kubelet kết luận app bị treo -> Kill container và tạo lại mới (Restarts tăng +1).
```

---

## 4. Hướng Dẫn Thực Hành Từng Bước & Đối Chiếu Trên Lens

### Bước 1: Triển khai Deployment có cấu hình Probes và Resources
Tại terminal, di chuyển vào thư mục bài học và chạy lệnh:
```bash
cd 03-k8s-fundamentals/05-probes-and-resources
kubectl apply -f deployment-probes-resources.yaml
```

### Bước 2: Quan sát trạng thái Ready `0/1` -> `1/1` trên Lens & CLI
Chạy ngay lệnh theo dõi trạng thái Pod:
```bash
kubectl get pods -l app=backend-api -w
```
*(Nhấn `Ctrl + C` để thoát chế độ theo dõi `-w`).*

* **Quan sát trên Lens (`Workloads > Pods`)**:
  * Trong 3 giây đầu tiên, Pod đã hiện chữ `Running`, nhưng cột **Containers** hiển thị ô vuông chưa sẵn sàng (hoặc Ready `0/1`).
  * Sau khi `readinessProbe` gọi thành công lần đầu, cột Ready chuyển sang **`1/1`** màu xanh lá cây.
  * Nhìn sang cột **`QoS`**: Bạn sẽ thấy Kubernetes tự động gán nhãn **`Burstable`** (vì `requests < limits`).

### Bước 3: Xem chi tiết cấu hình Probes và tài nguyên
```bash
kubectl describe deployment backend-production-ready
```
Hoặc bấm trực tiếp vào tên một Pod trên **Lens**:
* Quan sát biểu đồ tiêu thụ **CPU** và **Memory** theo thời gian thực ngay phía trên bảng thông tin Pod.
* Cuộn xuống phần **Conditions**: Thấy rõ các mốc `PodScheduled`, `Initialized`, `ContainersReady`, `Ready` đều là `True`.
* Cuộn xuống phần **Containers**: Thấy rõ cấu hình `Liveness` và `Readiness` đang hoạt động.

### Bước 4: Kiểm tra mức tiêu thụ tài nguyên qua CLI
```bash
kubectl top pods -l app=backend-api
```
*(Lưu ý: Nếu cụm local chưa cài `metrics-server`, lệnh CLI này sẽ báo chưa có Metrics API, bạn có thể quan sát trực tiếp thông số CPU/Memory trong bảng Pod của Lens hoặc bỏ qua bước CLI này).*

### Bước 5: Dọn dẹp tài nguyên
```bash
kubectl delete -f deployment-probes-resources.yaml
```

---

## 5. Câu Hỏi Thực Tế & Cầu Nối Sang Module 06

> **Vấn đề phát sinh từ Module 05:**
> Đến đây, các dịch vụ Backend API không lưu trạng thái (Stateless) của bạn đã có tự phục hồi, cân bằng tải, tách cấu hình, kiểm tra sức khỏe và giới hạn tài nguyên đầy đủ.
> Nhưng nếu bạn dùng `Deployment` để chạy **Cơ sở dữ liệu (PostgreSQL)**, khi Pod Postgres bị restart hoặc bị K8s chuyển từ `desktop-worker` sang `desktop-worker2`, toàn bộ dữ liệu khách hàng ghi trên ổ đĩa tạm của container cũ sẽ **mất sạch hoàn toàn**.

Làm thế nào để dữ liệu của Database tồn tại vĩnh viễn dù Pod có bị xóa hay khởi động lại bao nhiêu lần? Đó là nội dung của **Module 06: Storage & Database (PV / PVC)**.
