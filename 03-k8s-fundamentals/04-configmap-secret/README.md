# Module 04: ConfigMap & Secret - Quản Lý Cấu Hình Chuẩn 12-Factor

Tài liệu này phân tích cơ chế tách biệt hoàn toàn giữa mã nguồn và cấu hình ứng dụng trong Kubernetes, xử lý dữ liệu nhạy cảm và cách kiểm tra trực quan trên **Lens**.

---

## 1. Ngữ Cảnh & Vấn Đề Doanh Nghiệp (Business Case & Pain Points)

### 1.1. Hiểm họa từ việc cấu hình sai cách (Anti-patterns)
Trong quá trình phát triển phần mềm, hai sai lầm phổ biến nhất của các đội ngũ phát triển là:

```text
SAI LẦM 1: HARDCODE CẤU HÌNH VÀO MÃ NGUỒN HOẶC DOCKERFILE
- Mã nguồn chứa chuỗi: const dbHost = "192.168.1.50"; const dbPass = "Secret123";
- Hậu quả:
  1. Rò rỉ thông tin bảo mật nghiêm trọng khi đẩy code lên GitHub/GitLab.
  2. Môi trường Staging và Production có cấu hình khác nhau -> Phải build 2 Docker Image khác nhau!
     Điều này vi phạm nguyên tắc "Build once, run anywhere" của container.

SAI LẦM 2: BUILD LẠI DOCKER IMAGE MỖI KHI ĐỔI MẬT KHẨU
- Khi đội ngũ DBA thay đổi mật khẩu Database hàng quý theo chính sách bảo mật:
  Lập trình viên phải commit code -> Kích hoạt CI/CD pipeline build lại image -> Deploy lại.
  Quy trình tốn thời gian và dễ phát sinh lỗi ngoài tầm kiểm soát.
```

### 1.2. Giải pháp: Nguyên tắc 12-Factor App trong Kubernetes
Nguyên tắc số 3 của 12-Factor App quy định: **"Lưu trữ cấu hình trong biến môi trường (Config in the environment)"**.
* Docker Image duy nhất được build một lần tại bước CI.
* Khi deploy vào từng môi trường cụ thể, Kubernetes sẽ bơm (inject) cấu hình tương ứng vào bên trong container thông qua:
  * **ConfigMap**: Dành cho các tham số thông thường (Port, URL dịch vụ ngoài, Log level).
  * **Secret**: Dành cho các dữ liệu nhạy cảm (Mật khẩu Database, API Token, Private Key).

---

## 2. Lý Thuyết Cốt Lõi: Cơ Chế Bơm Cấu Hình Vào Pod

### 2.1. Hai cách truyền dữ liệu từ ConfigMap/Secret vào Container

```text
===================================================================================
                CƠ CHẾ BƠM CẤU HÌNH CỦA KUBERNETES VÀO CONTAINER
===================================================================================

[ CONFIGMAP / SECRET ]
         │
         ├─────────────────────────────────────────┐
         ▼                                         ▼
[ CÁCH 1: BIẾN MÔI TRƯỜNG (ENV VARS) ]    [ CÁCH 2: MOUNTED VOLUME (FILE CẤU HÌNH) ]
- Bơm trực tiếp vào tiến trình khi start. - Mount dữ liệu thành file trong thư mục.
- Ưu điểm: Lập trình viên đọc rất dễ     - Ưu điểm: Phù hợp cho file lớn (JSON, YAML,
  qua process.env.DB_HOST.                chứng chỉ SSL .pem, NGINX config).
- Nhược điểm: Khi sửa ConfigMap,          - Ưu điểm: Khi sửa ConfigMap, nội dung file
  Pod PHẢI RESTART mới nhận giá trị mới.  trong container TỰ ĐỘNG CẬP NHẬT (không cần restart).
```

### 2.2. Sự thật quan trọng về Kubernetes Secret
Mặc định trong Kubernetes, đối tượng `Secret` chỉ được mã hóa dạng **Base64**:
```text
Chuỗi gốc: "my_db_password"  --->  Base64: "bXlfZGJfcGFzc3dvcmQ="
```
* **Cảnh báo bảo mật**: Base64 là thuật toán chuyển đổi định dạng (Encoding), **hoàn toàn không phải là mã hóa bảo mật (Encryption)**! Bất kỳ ai có quyền đọc Secret đều có thể giải mã ngược lại chỉ bằng 1 câu lệnh.
* **Chuẩn kiến trúc doanh nghiệp lớn**:
  * Dữ liệu etcd phải được bật cơ chế **Encryption at Rest** (dùng AWS KMS hoặc HashiCorp Vault).
  * Sử dụng **External Secrets Operator (ESO)**: Kubernetes tự động đồng bộ mật khẩu an toàn từ AWS Secrets Manager, GCP Secret Manager hoặc HashiCorp Vault về cụm theo thời gian thực mà không lưu file Secret thô trên Git.

---

## 3. Hướng Dẫn Quan Sát Trực Quan Trên Lens IDE

Trên giao diện **Lens**, việc quản lý ConfigMap và giải mã Secret cực kỳ trực quan:

```text
LENS MENU > CONFIGURATION > CONFIGMAPS
+-----------------------------------------------------------------------------------------+
| Name                Namespace   Keys                             Age                    |
| app-config          default     APP_ENV, DB_HOST                 3m                     |
+-----------------------------------------------------------------------------------------+

LENS MENU > CONFIGURATION > SECRETS
+-----------------------------------------------------------------------------------------+
| Name                Namespace   Type      Keys                   Age                    |
| app-secret          default     Opaque    DB_PASSWORD            3m                     |
+-----------------------------------------------------------------------------------------+
```

### Các thao tác trực quan chính trên Lens:
1. **Kiểm tra và chỉnh sửa ConfigMap**:
   * Vào mục **Configuration > ConfigMaps**, bấm vào `app-config`.
   * Toàn bộ các cặp Key - Value hiển thị rõ ràng. Bạn có thể bấm nút **Edit** (hình cây bút chì) để sửa giá trị trực tiếp trên giao diện nếu cần kiểm thử nhanh.
2. **Giải mã Secret ngay lập tức (Show Secret)**:
   * Vào mục **Configuration > Secrets**, bấm vào `app-secret`.
   * Trong phần **Data**, bạn sẽ thấy trường `DB_PASSWORD` được che bằng các dấu chấm `••••••••`.
   * Bấm vào biểu tượng **Con mắt (Show)** bên cạnh: Lens sẽ tự động giải mã Base64 và hiển thị mật khẩu dạng văn bản thuần (Plain Text) ngay lập tức!
3. **Kiểm tra biến môi trường đã vào Pod chưa**:
   * Vào **Workloads > Pods**, bấm vào Pod đang chạy.
   * Cuộn xuống mục **Environment**: Lens liệt kê toàn bộ các biến môi trường được lấy từ ConfigMap, Secret kèm theo nguồn trỏ (source reference).

---

## 4. Bài Thực Hành Lab (Hands-on CLI)

### Bước 1: Khởi tạo ConfigMap và Secret
Tại thư mục `03-k8s-fundamentals/04-configmap-secret`, áp dụng các file:
```bash
# 1. Tạo ConfigMap chứa thông số thông thường
kubectl apply -f configmap.yaml

# 2. Tạo Secret chứa mật khẩu bảo mật
kubectl apply -f secret.yaml
```

### Bước 2: Kiểm tra dữ liệu vừa tạo qua CLI
```bash
# Xem nội dung ConfigMap
kubectl describe configmap app-config

# Thử giải mã Secret từ CLI bằng lệnh base64 decode
kubectl get secret app-secret -o jsonpath='{.data.DB_PASSWORD}' | base64 --decode
echo ""
```
* **Hiện tượng**: Chuỗi mật khẩu ban đầu được in ra màn hình.

### Bước 3: Triển khai Pod nhận cấu hình
Áp dụng file deployment đã được gắn cấu hình từ ConfigMap, Secret và **Downward API**:
```bash
kubectl apply -f deployment-with-config.yaml
```

### Bước 4: Kiểm tra biến môi trường bên trong Container thực tế
Lấy tên Pod đang chạy và kiểm tra bảng biến môi trường:
```bash
POD_NAME=$(kubectl get pods -l app=backend-api -o jsonpath='{.items[0].metadata.name}')
echo "Đang kiểm tra Pod: $POD_NAME"

kubectl exec -it $POD_NAME -- env | grep -E "APP_ENV|DB_|POD_|NODE_"
```
* **Kết quả quan sát**:
  * `APP_ENV=production` (Lấy từ ConfigMap)
  * `DB_HOST=postgres-service` (Lấy từ ConfigMap)
  * `DB_PASSWORD=SuperSecurePass123!` (Lấy từ Secret)
  * `POD_NAME=...` và `NODE_NAME=...` (Lấy tự động từ hạ tầng K8s thông qua Downward API mà không cần khai báo tĩnh!)

### Bước 5: Dọn dẹp tài nguyên
```bash
kubectl delete -f deployment-with-config.yaml
kubectl delete -f configmap.yaml
kubectl delete -f secret.yaml
```

---

## 5. Góc Nhìn Solution Architect & Tình Huống Thực Tế

> **Tình huống thực tế**: *Khi bạn cập nhật một giá trị trong ConfigMap, tại sao các Pod đang chạy không tự động nhận giá trị mới nếu bạn đang dùng cách truyền qua biến môi trường (`env`)?*

### Phân tích kiến trúc:
* **Hạn chế của Linux Process**: Biến môi trường của một tiến trình Linux chỉ được nạp **đúng một lần** tại thời điểm tiến trình đó được khởi tạo (`fork`/`exec`). Hệ điều hành không hỗ trợ cập nhật biến môi trường cho một tiến trình đang chạy.
* **Cách khắc phục chuẩn**:
  * **Giải pháp 1**: Kích hoạt Rollout Restart để K8s tạo lại Pod mới:
    ```bash
    kubectl rollout restart deployment/backend-configured-deployment
    ```
  * **Giải pháp 2**: Sử dụng công cụ tự động hóa như **Reloader** (K8s Controller tự động phát hiện thay đổi trong ConfigMap/Secret để trigger Rolling Update).
  * **Giải pháp 3**: Mount ConfigMap dưới dạng **Volume (File)** và viết code backend lắng nghe sự kiện thay đổi file (File Watcher).
