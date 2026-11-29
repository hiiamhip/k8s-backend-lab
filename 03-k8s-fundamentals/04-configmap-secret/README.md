# Module 04: ConfigMap & Secret - Tách Biệt Cấu Hình Chuẩn 12-Factor

Tài liệu này tiếp nối trực tiếp vấn đề ở cuối Module 03: các Service đã gọi được nhau bằng tên miền (như `postgres-service`), nhưng làm thế nào để đưa tên miền, port và mật khẩu Database vào ứng dụng mà không phải viết cứng vào mã nguồn hay build lại Docker image?

---

## 1. Ngữ Cảnh & Bài Toán Cụ Thể (Nối Tiếp Module 03)

Trong thực tế phát triển phần mềm, bạn chỉ build **01 Docker Image duy nhất** rồi dùng image đó để chạy trên nhiều môi trường:
* Môi trường **Staging**: Kết nối vào `staging-db`, bật `LOG_LEVEL = debug`.
* Môi trường **Production**: Kết nối vào `postgres-service`, bật `LOG_LEVEL = info`, dùng mật khẩu bảo mật riêng.

```text
VẤN ĐỀ KHI HARDCODE CẤU HÌNH VÀO MÃ NGUỒN / DOCKERFILE:
1. Nếu đổi mật khẩu Database: Phải sửa code -> commit -> chờ CI/CD build lại Docker Image -> deploy lại.
2. Nếu đẩy mật khẩu Database lên Git: Rò rỉ thông tin nhạy cảm cho toàn bộ những người có quyền đọc repo.

GIẢI PHÁP CỦA KUBERNETES:
Tách phần cấu hình ra khỏi Docker Image thành 2 đối tượng độc lập nằm trên cụm:
- ConfigMap : Chứa cấu hình thông thường (APP_ENV, PORT, DB_HOST, LOG_LEVEL).
- Secret    : Chứa thông tin nhạy cảm (DB_PASSWORD, JWT_SECRET).

Khi Pod khởi động, Kubernetes tự động "bơm" các giá trị này vào làm Biến Môi Trường (env)
bên trong container!
```

---

## 2. Đọc Hiểu Từng Dòng Mã Nguồn YAML

Trong bài học này, chúng ta làm việc với 3 file YAML phối hợp với nhau:

### 2.1. File cấu hình thông thường: [configmap.yaml](file:///Users/trantuanhiep/Documents/Code/k8s-backend-lab/03-k8s-fundamentals/04-configmap-secret/configmap.yaml)

```yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: app-config
  labels:
    app: backend-api
data:
  APP_ENV: "production"
  PORT: "3000"
  DB_HOST: "postgres-service"
  DB_PORT: "5432"
  DB_NAME: "order_db"
  LOG_LEVEL: "info"
```
* **`kind: ConfigMap`**: Khai báo kho chứa cấu hình dạng Key - Value thông thường.
* **`data:`**: Nơi liệt kê các cặp biến cấu hình (tất cả giá trị đều viết ở dạng chuỗi văn bản thuần).

### 2.2. File cấu hình bảo mật: [secret.yaml](file:///Users/trantuanhiep/Documents/Code/k8s-backend-lab/03-k8s-fundamentals/04-configmap-secret/secret.yaml)

```yaml
apiVersion: v1
kind: Secret
metadata:
  name: app-secret
  labels:
    app: backend-api
type: Opaque
data:
  DB_PASSWORD: cG9zdGdyZXNfc3VwZXJfc2VjcmV0XzEyMw==
  JWT_SECRET: amp0X3NlY3JldF94eXo=
```
* **`kind: Secret`** và **`type: Opaque`**: Loại Secret chứa dữ liệu Key - Value tùy ý.
* **`data:`**: Trong file YAML của Kubernetes, giá trị của Secret bắt buộc phải chuyển sang định dạng **Base64** (ví dụ `postgres_super_secret_123` chuyển thành `cG9zdGdyZXNfc3VwZXJfc2VjcmV0XzEyMw==`).
* **Lưu ý cực kỳ quan trọng**: Base64 chỉ là **mã hóa định dạng (Encoding)** để truyền tải, không phải mã hóa bảo mật (Encryption). Bất kỳ ai có quyền đọc Secret đều giải mã ngược lại được bằng lệnh `base64 --decode`. Do đó trong Production thực tế, file Secret thô không được đẩy lên Git mà sẽ dùng các công cụ như AWS Secrets Manager / HashiCorp Vault kết hợp External Secrets Operator.

### 2.3. File kết nối cấu hình vào Pod: [deployment-with-config.yaml](file:///Users/trantuanhiep/Documents/Code/k8s-backend-lab/03-k8s-fundamentals/04-configmap-secret/deployment-with-config.yaml)

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: backend-configured-deployment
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
          env:
            - name: APP_ENV
              valueFrom:
                configMapKeyRef:
                  name: app-config
                  key: APP_ENV
            - name: DB_HOST
              valueFrom:
                configMapKeyRef:
                  name: app-config
                  key: DB_HOST
            - name: DB_PASSWORD
              valueFrom:
                secretKeyRef:
                  name: app-secret
                  key: DB_PASSWORD
            - name: POD_NAME
              valueFrom:
                fieldRef:
                  fieldPath: metadata.name
            - name: NODE_NAME
              valueFrom:
                fieldRef:
                  fieldPath: spec.nodeName
```

### Giải thích cơ chế lấy dữ liệu trong khối `env:`:
1. **`configMapKeyRef`**: Lấy giá trị từ khóa (`key`) nằm trong ConfigMap tên là `app-config`.
2. **`secretKeyRef`**: Lấy giá trị từ khóa `DB_PASSWORD` nằm trong Secret tên là `app-secret`. Kubernetes sẽ **tự động giải mã Base64** thành chuỗi gốc `postgres_super_secret_123` trước khi đưa vào biến môi trường của container!
3. **`fieldRef` (Downward API)**: Tự động lấy thông tin động của chính hạ tầng K8s (`metadata.name` là tên ngẫu nhiên của Pod, `spec.nodeName` là tên Worker Node đang chứa Pod) để truyền vào cho ứng dụng biết mình đang chạy ở đâu.

---

## 3. Luồng Hoạt Động Bơm Cấu Hình Vào Container

```text
[ ConfigMap: app-config ]  --->  (DB_HOST = "postgres-service")  ───┐
                                                                    │
[ Secret: app-secret ]     --->  (Tự động giải mã Base64)       ───┼──> [ CONTAINER ]
                                 (DB_PASSWORD = "postgres_...")     │    Đọc qua
[ Downward API ]           --->  (POD_NAME, NODE_NAME)          ───┘    process.env
```

---

## 4. Hướng Dẫn Thực Hành Từng Bước & Đối Chiếu Trên Lens

### Bước 1: Tạo ConfigMap và Secret lên cụm
Tại terminal, di chuyển vào thư mục bài học và chạy:
```bash
cd 03-k8s-fundamentals/04-configmap-secret
kubectl apply -f configmap.yaml
kubectl apply -f secret.yaml
```
* **Quan sát trên Lens**:
  1. Ở thanh menu bên trái, mở mục **`Configuration > ConfigMaps`**: Thấy xuất hiện `app-config`. Bấm vào để xem bảng các cặp Key - Value.
  2. Mở mục **`Configuration > Secrets`**: Thấy xuất hiện `app-secret`. Bấm vào mục `Data` -> bạn sẽ thấy trường `DB_PASSWORD` đang bị che bằng dấu chấm `••••`. **Bấm vào biểu tượng con mắt (Show)** bên cạnh: Lens sẽ giải mã Base64 và hiển thị trực tiếp mật khẩu gốc `postgres_super_secret_123`.

### Bước 2: Kiểm tra giải mã Secret bằng CLI
```bash
kubectl describe configmap app-config
kubectl get secret app-secret -o jsonpath='{.data.DB_PASSWORD}' | base64 --decode
echo ""
```

### Bước 3: Triển khai Deployment sử dụng cấu hình trên
```bash
kubectl apply -f deployment-with-config.yaml
```
* **Quan sát trên Lens (`Workloads > Pods`)**:
  * Chờ 2 Pod mới của `backend-configured-deployment` chuyển sang xanh `Running`.
  * Bấm vào một Pod bất kỳ -> Cuộn xuống phần **`Environment`**: Bạn sẽ thấy Lens hiển thị rõ ràng từng biến môi trường (`APP_ENV`, `DB_HOST`, `DB_PASSWORD`, `POD_NAME`, `NODE_NAME`) kèm chú thích biến đó được lấy từ đâu.

### Bước 4: Chui vào bên trong Container kiểm tra biến môi trường thực tế
Chạy lệnh sau để in toàn bộ biến môi trường đang tồn tại bên trong tiến trình container:
```bash
POD_NAME=$(kubectl get pods -l app=backend-api -o jsonpath='{.items[0].metadata.name}')
echo "Đang kiểm tra Pod: $POD_NAME"
kubectl exec -it $POD_NAME -- env | grep -E "APP_ENV|DB_|POD_|NODE_"
```
* **Kết quả quan sát**: Bạn sẽ thấy đầy đủ `APP_ENV=production`, `DB_HOST=postgres-service`, `DB_PASSWORD=postgres_super_secret_123` (đã giải mã sẵn), cùng tên Pod và tên Node chính xác.

### Bước 5: Lưu ý khi cập nhật ConfigMap & Dọn dẹp
* **Ghi nhớ quan trọng**: Nếu bạn sửa một biến trong `configmap.yaml` và apply lại, các Pod đang chạy theo kiểu biến môi trường (`env`) **không tự cập nhật giá trị mới** cho đến khi chúng được khởi động lại (`kubectl rollout restart deployment/backend-configured-deployment`).
* Dọn dẹp tài nguyên khi hoàn tất:
```bash
kubectl delete -f deployment-with-config.yaml
kubectl delete -f configmap.yaml
kubectl delete -f secret.yaml
```

---

## 5. Câu Hỏi Thực Tế & Cầu Nối Sang Module 05

> **Vấn đề phát sinh từ Module 04:**
> Lúc này ứng dụng đã nhận đủ cấu hình và kết nối được tới Database. Tuy nhiên, trong quá trình vận hành thực tế:
> 1. Nếu ứng dụng cần 10 giây để nạp cache và kết nối DB mới xong, làm sao ngăn Service không gửi traffic khách hàng vào Pod trong 10 giây đầu đó?
> 2. Nếu container bị treo luồng (deadlock) hoặc bị rò rỉ bộ nhớ (memory leak), làm sao Kubernetes phát hiện để tự restart container hoặc giới hạn không cho nó làm sập cả máy `desktop-worker`?

Đó chính là bài toán kiểm tra sức khỏe và giới hạn tài nguyên (**Probes & Resources**) ở **Module 05**.
