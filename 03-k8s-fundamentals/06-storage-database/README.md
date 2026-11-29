# Module 06: Lưu Trữ Bền Vững (PV & PVC) & Cơ Sở Dữ Liệu Trên Kubernetes

Tài liệu này tiếp nối trực tiếp vấn đề ở cuối Module 05: mọi dữ liệu ghi trong container bình thường sẽ biến mất khi Pod bị xóa hoặc restart. Bài học này giải quyết bài toán lưu trữ dữ liệu lâu dài cho Database bằng **PersistentVolume (PV)** và **PersistentVolumeClaim (PVC)**.

---

## 1. Ngữ Cảnh & Bài Toán Cụ Thể (Nối Tiếp Module 05)

Giả sử bạn triển khai một cơ sở dữ liệu PostgreSQL chạy trên cụm 3-node của bạn:
* PostgreSQL ghi toàn bộ bảng dữ liệu khách hàng vào thư mục `/var/lib/postgresql/data` bên trong container.
* Nếu bạn không gắn ổ cứng bên ngoài, thư mục này nằm ngay trên lớp lưu trữ tạm thời của container.
* Khi Pod Postgres bị lỗi hoặc bị Kubernetes chuyển từ `desktop-worker` sang `desktop-worker2`, toàn bộ container cũ bị hủy -> **100% dữ liệu trong `/var/lib/postgresql/data` bị mất vĩnh viễn**.

```text
GIẢI PHÁP: TÁCH RỜI Ổ CỨNG KHỎI VÒNG ĐỜI CỦA POD

[ Pod Postgres cũ ]  --(Gắn kết)-->  [ Ổ cứng bền vững (PV) ]
         │                                     ▲
   (Bị xóa / Crash)                            │ (Dữ liệu vẫn nằm yên tại đây)
         ▼                                     │
[ Pod Postgres mới ] --(Tự gắn lại vào)────────┘
```

### Ba khái niệm cần phân biệt:
1. **PersistentVolume (PV)**: Là ổ cứng vật lý thực tế (trên AWS là ổ EBS, còn trên cụm `docker-desktop` của bạn là thư mục được cấp phát tự động).
2. **PersistentVolumeClaim (PVC)**: Là **"phiếu yêu cầu thuê ổ cứng"** do lập trình viên viết trong file YAML (ví dụ: *"Tôi cần 1GB dung lượng, chỉ cho phép 1 Node ghi tại một thời điểm"*).
3. **StorageClass / Provisioner**: Bộ máy tự động cấp phát PV mỗi khi nhận được PVC. *(Nếu bạn nhớ lại ảnh 13 Pod mặc định trên Lens của mình lúc đầu, Pod `local-path-provisioner` nằm ở namespace `local-path-storage` chính là bộ phận làm nhiệm vụ tự động tạo ổ cứng này cho cụm `kind` của bạn!)*.

---

## 2. Đọc Hiểu Từng Dòng Mã Nguồn YAML

Trong bài học này, chúng ta sử dụng 3 file phối hợp với nhau:

### 2.1. Phiếu yêu cầu ổ cứng: [postgres-pvc.yaml](file:///Users/trantuanhiep/Documents/Code/k8s-backend-lab/03-k8s-fundamentals/06-storage-database/postgres-pvc.yaml)

```yaml
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: postgres-pvc
  labels:
    app: postgres
spec:
  accessModes:
    - ReadWriteOnce
  resources:
    requests:
      storage: 1Gi
```
* **`kind: PersistentVolumeClaim`**: Khai báo yêu cầu cấp phát ổ đĩa tên là `postgres-pvc`.
* **`accessModes: [ReadWriteOnce]`**: Quy định tại một thời điểm, chỉ có **01 Node duy nhất** được quyền gắn và đọc-ghi vào ổ đĩa này (chế độ tiêu chuẩn cho Database để tránh 2 máy cùng ghi đè làm hỏng file dữ liệu).
* **`storage: 1Gi`**: Yêu cầu dung lượng tối thiểu 1 Gigabyte.

### 2.2. Triển khai Postgres gắn vào PVC: [postgres-deployment.yaml](file:///Users/trantuanhiep/Documents/Code/k8s-backend-lab/03-k8s-fundamentals/06-storage-database/postgres-deployment.yaml)

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: postgres-deployment
  labels:
    app: postgres
spec:
  replicas: 1
  selector:
    matchLabels:
      app: postgres
  template:
    metadata:
      labels:
        app: postgres
    spec:
      containers:
        - name: postgres
          image: postgres:16-alpine
          ports:
            - containerPort: 5432
              name: postgres
          env:
            - name: POSTGRES_DB
              value: "order_db"
            - name: POSTGRES_USER
              value: "postgres"
            - name: POSTGRES_PASSWORD
              value: "postgres_super_secret_123"
          volumeMounts:
            - name: postgres-data-volume
              mountPath: /var/lib/postgresql/data
      volumes:
        - name: postgres-data-volume
          persistentVolumeClaim:
            claimName: postgres-pvc
```
* **`replicas: 1`**: Với Database RDBMS truyền thống, không thể tăng `replicas` tùy tiện như Backend API vì mỗi bản sao cần cơ chế đồng bộ dữ liệu phức tạp (Master-Replica).
* **Cách gắn ổ cứng vào Container gồm 2 bước khớp tên nhau (`postgres-data-volume`)**:
  1. Khối **`spec.volumes`** (nằm ở cấp Pod): Khai báo một ổ đĩa tên `postgres-data-volume`, lấy nguồn từ PVC có tên `postgres-pvc`.
  2. Khối **`containers[].volumeMounts`** (nằm ở cấp Container): Gắn ổ đĩa tên `postgres-data-volume` đó vào đúng thư mục `/var/lib/postgresql/data` bên trong container Postgres.

### 2.3. Service cho Postgres: [postgres-service.yaml](file:///Users/trantuanhiep/Documents/Code/k8s-backend-lab/03-k8s-fundamentals/06-storage-database/postgres-service.yaml)

```yaml
apiVersion: v1
kind: Service
metadata:
  name: postgres-service
  labels:
    app: postgres
spec:
  type: ClusterIP
  selector:
    app: postgres
  ports:
    - port: 5432
      targetPort: 5432
      name: postgres
```
* Mở Service nội bộ (`ClusterIP`) tên `postgres-service` tại cổng `5432` để các Pod Backend (cấu hình ở Module 04 với `DB_HOST=postgres-service`) có thể gọi tới.

---

## 3. Luồng Hoạt Động Khi Ghép Cặp PVC -> PV -> Pod

```text
1. Áp dụng postgres-pvc.yaml
   PVC ("Cần 1Gi ReadWriteOnce")
       │
       ▼ (local-path-provisioner tự động cấp phát khi Pod sử dụng PVC được tạo)
2. Sinh ra PersistentVolume (PV) thực tế
   Trạng thái PVC chuyển từ: Pending  --->  Bound (Đã ghép đôi thành công)
       │
       ▼
3. Pod Postgres chạy lên:
   Mount PV vào đường dẫn /var/lib/postgresql/data bên trong Container.
```

---

## 4. Hướng Dẫn Thực Hành Từng Bước & Đối Chiếu Trên Lens

### Bước 1: Tạo phiếu yêu cầu lưu trữ (PVC)
Tại terminal, di chuyển vào thư mục bài học và chạy:
```bash
cd 03-k8s-fundamentals/06-storage-database
kubectl apply -f postgres-pvc.yaml
```
* **Quan sát trên Lens**:
  * Ở menu bên trái, vào mục **`Storage > Persistent Volume Claims`** (Namespace `default`).
  * Bạn sẽ thấy `postgres-pvc` ở trạng thái **`Pending`** (với `local-path-provisioner`, PVC sẽ đợi cho đến khi có Pod đầu tiên đòi sử dụng nó thì mới tiến hành tạo ổ đĩa vật lý thật!).

### Bước 2: Triển khai PostgreSQL và Service
```bash
kubectl apply -f postgres-deployment.yaml
kubectl apply -f postgres-service.yaml
```
Chờ vài giây cho Pod Postgres chạy lên:
```bash
kubectl get pods -l app=postgres
kubectl get pvc postgres-pvc
```
* **Quan sát trên Lens**:
  * Quay lại **`Storage > Persistent Volume Claims`**: Trạng thái của `postgres-pvc` đã chuyển sang màu xanh **`Bound`**!
  * Mở mục **`Storage > Persistent Volumes`**: Bạn sẽ thấy một PV tên dạng `pvc-xxxxxxx` vừa được tự động sinh ra gắn với `postgres-pvc`.
  * Vào **`Workloads > Pods`**, bấm vào Pod Postgres -> cuộn xuống mục **`Volumes`**: Thấy rõ `/var/lib/postgresql/data` đang gắn với `postgres-pvc`.

### Bước 3: Chèn dữ liệu kiểm thử vào Database
Chạy lệnh sau để kết nối vào `psql` bên trong Pod Postgres, tạo bảng `users` và thêm 1 dòng dữ liệu:
```bash
PG_POD=$(kubectl get pods -l app=postgres -o jsonpath='{.items[0].metadata.name}')
echo "Đang ghi dữ liệu vào Pod: $PG_POD"

kubectl exec -it $PG_POD -- psql -U postgres -d order_db -c "
  CREATE TABLE users (id SERIAL PRIMARY KEY, name VARCHAR(50));
  INSERT INTO users (name) VALUES ('Hiep Solution Architect');
"
```
Kiểm tra lại dữ liệu vừa chèn:
```bash
kubectl exec -it $PG_POD -- psql -U postgres -d order_db -c "SELECT * FROM users;"
```

### Bước 4: Thử nghiệm xóa phăng Pod Postgres (Kiểm chứng dữ liệu còn hay mất)
```bash
echo "Đang xóa Pod Postgres cũ: $PG_POD"
kubectl delete pod $PG_POD
```
* **Quan sát trên Lens (`Workloads > Pods`)**: Pod Postgres cũ bị hủy, Deployment tự động sinh ra một Pod Postgres mới với tên hoàn toàn khác. Chờ vài giây để Pod mới chuyển sang xanh `Running`.

### Bước 5: Kiểm tra lại dữ liệu trên Pod mới
```bash
NEW_PG_POD=$(kubectl get pods -l app=postgres -o jsonpath='{.items[0].metadata.name}')
echo "Đang kiểm tra dữ liệu trên Pod mới: $NEW_PG_POD"

kubectl exec -it $NEW_PG_POD -- psql -U postgres -d order_db -c "SELECT * FROM users;"
```
* **Kết quả quan sát**: Dòng dữ liệu `'Hiep Solution Architect'` vẫn **còn nguyên vẹn 100%**! Dữ liệu đã được bảo toàn qua ổ cứng PV gắn lại vào Pod mới.

### Bước 6: Dọn dẹp tài nguyên
```bash
kubectl delete -f postgres-deployment.yaml
kubectl delete -f postgres-service.yaml
kubectl delete -f postgres-pvc.yaml
```

---

## 5. Câu Hỏi Thực Tế & Cầu Nối Sang Module 07

### 5.1. Góc nhìn Solution Architect: Có nên chạy Database trên Kubernetes ở Production không?
* **Dev / Test / Staging**: **Rất nên**. Nhanh, rẻ, dễ dựng lại môi trường bằng code.
* **Production lớn**: Phần lớn kiến trúc sư chọn dịch vụ **Managed Database** bên ngoài cụm K8s (như AWS RDS, Google Cloud SQL) để Cloud lo phần sao lưu tự động (Backup), Point-in-Time Recovery và Multi-AZ Failover. Nếu tự chạy Database trên K8s ở Production, cần sử dụng các K8s Operator chuyên biệt (như `CloudNativePG`) thay vì `Deployment` thông thường.

### 5.2. Cầu nối sang Module 07:
> Toàn bộ Backend API, Config, Probes và Database bên trong cụm đã kết nối hoàn chỉnh với nhau. Nhưng hiện tại mới chỉ có các máy bên trong cụm gọi được nhau (`ClusterIP`), hoặc bạn phải dùng `kubectl port-forward` để test.
> Làm thế nào để người dùng thực từ Internet gõ tên miền (ví dụ `myapp.local/api`) và đi thẳng vào đúng `backend-service` bên trong cụm?

Đó chính là bài toán cổng vào **Ingress** ở **Module 07**.
