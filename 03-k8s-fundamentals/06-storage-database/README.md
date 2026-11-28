# Module 06: Lưu Trữ Bền Vững (PV & PVC) & Chạy Cơ Sở Dữ Liệu Trên Kubernetes

Tài liệu này phân tích cơ chế quản trị bộ nhớ lưu trữ bền vững trong Kubernetes, bản chất tách rời giữa PersistentVolume (PV) và PersistentVolumeClaim (PVC), kết hợp kiểm tra trạng thái Bound trực quan trên **Lens**.

---

## 1. Ngữ Cảnh & Vấn Đề Doanh Nghiệp (Business Case & Pain Points)

### 1.1. Thảm họa mất mát dữ liệu với ổ đĩa tạm thời (Ephemeral Storage)
Container được thiết kế với triết lý **Không lưu trạng thái (Stateless)**. Mọi file được tạo ra trong quá trình container chạy đều nằm trên lớp lưu trữ tạm thời (Writable Container Layer):

```text
KỊCH BẢN THẢM HỌA: CHẠY DATABASE MÀ KHÔNG GẮN VOLUME BỀN VỮNG
1. Doanh nghiệp triển khai một cơ sở dữ liệu PostgreSQL hoặc MySQL trên Kubernetes.
2. Khách hàng bắt đầu đăng ký tài khoản, nạp tiền, tạo hàng nghìn đơn hàng.
   Toàn bộ dữ liệu được ghi vào thư mục nội bộ: /var/lib/postgresql/data.
3. Sự cố xảy ra:
   - Máy chủ bị lỗi phần cứng hoặc container bị khởi động lại do lỗi thiếu RAM.
   - Kubernetes dời Pod sang một máy chủ vật lý khác để tự phục hồi.
4. Hậu quả đối với doanh nghiệp:
   - Toàn bộ thư mục /var/lib/postgresql/data biến mất hoàn toàn!
   - Pod mới khởi động với một cơ sở dữ liệu trắng trơn.
   - Toàn bộ dữ liệu khách hàng và lịch sử giao dịch bị xóa sạch không thể khôi phục!
```

### 1.2. Giải pháp: Tách biệt Vòng đời Dữ liệu khỏi Vòng đời của Container
Để dữ liệu tồn tại vĩnh viễn dù Pod có bị tiêu diệt hàng trăm lần, Kubernetes tách biệt hoàn toàn giữa:
* **Tiến trình xử lý (Pod / Container)**: Có thể chết đi và sinh lại bất kỳ lúc nào.
* **Hạ tầng lưu trữ (Persistent Volume)**: Tồn tại độc lập trên hệ thống lưu trữ bên ngoài (AWS EBS, GCP Persistent Disk, SAN/NAS). Khi Pod mới sinh ra, nó chỉ việc gắn (attach/mount) lại ổ đĩa đó.

---

## 2. Lý Thuyết Cốt Lõi: Mô Hình PV, PVC & StorageClass

Để phân định trách nhiệm rõ ràng giữa Quản trị viên hạ tầng (SysAdmin/DevOps) và Lập trình viên Backend, Kubernetes thiết kế mô hình:

```text
===================================================================================
               MÔ HÌNH QUẢN LÝ LƯU TRỮ TRONG KUBERNETES
===================================================================================

[ DEVELOPER (LẬP TRÌNH VIÊN) ]
Viết file khai báo nhu cầu: "Ứng dụng Database của tôi cần 1GB ổ đĩa chuẩn ReadWriteOnce"
       │
       ▼
+---------------------------------------------------------------------------------+
| PERSISTENT VOLUME CLAIM (PVC) - HỢP ĐỒNG YÊU CẦU LƯU TRỮ                        |
| Name: postgres-pvc | Dung lượng: 1Gi | Access Mode: ReadWriteOnce               |
+---------------------------------------------------------------------------------+
       │
       │ Kubernetes Storage Controller tự động tìm kiếm hoặc yêu cầu cấp phát
       ▼
+---------------------------------------------------------------------------------+
| STORAGE CLASS (BỘ CẤP PHÁT TỰ ĐỘNG - DYNAMIC PROVISIONER)                       |
| Giao tiếp với Cloud Driver (AWS EBS, GCP PD, HostPath trên máy Mac)             |
+---------------------------------------------------------------------------------+
       │
       │ Tự động khởi tạo ổ đĩa vật lý và ghép đôi (BOUND)
       ▼
+---------------------------------------------------------------------------------+
| PERSISTENT VOLUME (PV) - Ổ CỨNG VẬT LÝ THỰC TẾ                                  |
| Ổ cứng lưu trữ độc lập tồn tại trên hạ tầng máy chủ                             |
+---------------------------------------------------------------------------------+
       │
       │ Gắn (Mount) thư mục vào bên trong Container
       ▼
+---------------------------------------------------------------------------------+
| POSTGRES CONTAINER                                                              |
| Thư mục gắn kết: /var/lib/postgresql/data                                       |
+---------------------------------------------------------------------------------+
```

### 2.1. Phân biệt PV và PVC (Mô hình Chủ nhà và Người thuê)

| Tiêu chí | PersistentVolume (PV) | PersistentVolumeClaim (PVC) |
| :--- | :--- | :--- |
| **Bản chất** | **Căn phòng trọ vật lý có sẵn**: Ổ cứng thực tế do hạ tầng cung cấp. | **Hợp đồng thuê phòng**: Yêu cầu về dung lượng và quyền truy cập của lập trình viên. |
| **Người tạo** | SysAdmin hoặc StorageClass tự động sinh ra. | Lập trình viên Backend viết trong file YAML. |
| **Vòng đời** | Tồn tại độc lập, không phụ thuộc vào bất kỳ Pod nào. | Gắn liền với nhu cầu lưu trữ của ứng dụng. |

### 2.2. Ba chế độ truy cập (Access Modes)

* **`ReadWriteOnce (RWO)`**: Ổ cứng chỉ được phép đọc-ghi bởi **MỘT Node duy nhất** tại một thời điểm (Điển hình cho các ổ cứng dạng block như AWS EBS, GCP Persistent Disk). Phù hợp cho Database (PostgreSQL, MySQL).
* **`ReadOnlyMany (ROX)`**: Được phép đọc đồng thời bởi nhiều Node (nhưng không được ghi). Phù hợp cho việc nạp file tài nguyên tĩnh hoặc mô hình AI.
* **`ReadWriteMany (RWX)`**: Được phép đọc và ghi đồng thời bởi **NHIỀU Node khác nhau**. Đòi hỏi hệ thống lưu trữ mạng dạng file như NFS, AWS EFS hoặc CephFS. Phù hợp cho hệ thống lưu trữ ảnh upload dùng chung cho nhiều backend pod.

---

## 3. Hướng Dẫn Quan Sát Trực Quan Trên Lens IDE

Giao diện **Lens** giúp bạn quan sát trạng thái ghép đôi (Bound) của ổ cứng một cách trực quan:

```text
LENS MENU > STORAGE > PERSISTENT VOLUME CLAIMS
+-----------------------------------------------------------------------------------------+
| Name            Namespace   Status   Volume          Capacity   Access Modes   StorageC.|
| postgres-pvc    default     Bound    pvc-8a9d12...   1Gi        RWO            hostpath |
+-----------------------------------------------------------------------------------------+
```

### Các thao tác trực quan chính trên Lens:
1. **Kiểm tra trạng thái Bound của PVC**:
   * Vào mục **Storage > PersistentVolumeClaims**.
   * Trạng thái **Bound** (màu xanh lá cây): Báo hiệu hợp đồng lưu trữ đã được thỏa mãn và đã được gắn với một ổ cứng PV thực tế.
   * Nếu trạng thái là **Pending** (màu cam): Báo hiệu hạ tầng chưa có ổ cứng phù hợp hoặc StorageClass đang gặp lỗi cấu hình.
2. **Kiểm tra StorageClasses có sẵn**:
   * Vào mục **Storage > StorageClasses**: Bạn sẽ thấy danh sách các driver cấp phát ổ đĩa tự động trong cụm (ví dụ `hostpath` trên Docker Desktop hoặc `standard` trên Kind).
3. **Kiểm tra điểm gắn kết bên trong Pod (Volume Mounts)**:
   * Vào **Workloads > Pods**, bấm vào Pod `postgres`.
   * Cuộn xuống mục **Volumes**: Quan sát thấy thư mục `/var/lib/postgresql/data` đang được gắn kết trực tiếp từ `postgres-pvc`.

---

## 4. Bài Thực Hành Lab (Hands-on CLI)

### Bước 1: Tạo yêu cầu cấp phát lưu trữ PVC
Tại thư mục `03-k8s-fundamentals/06-storage-database`, chạy lệnh:
```bash
kubectl apply -f postgres-pvc.yaml
```
Kiểm tra trạng thái PVC:
```bash
kubectl get pvc postgres-pvc
```
* **Hiện tượng trên Lens**: Mục Storage > PersistentVolumeClaims xuất hiện `postgres-pvc` với trạng thái `Bound`.

### Bước 2: Khởi tạo Database PostgreSQL và Service kết nối
```bash
kubectl apply -f postgres-deployment.yaml
kubectl apply -f postgres-service.yaml
```
Đợi vài giây cho Pod Postgres chuyển sang trạng thái `Running`:
```bash
kubectl get pods -l app=postgres
```

### Bước 3: Ghi dữ liệu kiểm thử vào Database
Truy cập trực tiếp vào Postgres bằng công cụ `psql` để tạo 1 bảng và chèn 1 bản ghi:
```bash
PG_POD=$(kubectl get pods -l app=postgres -o jsonpath='{.items[0].metadata.name}')
echo "Kết nối vào Pod: $PG_POD"

kubectl exec -it $PG_POD -- psql -U postgres -d order_db -c "
  CREATE TABLE customers (id SERIAL PRIMARY KEY, full_name VARCHAR(100));
  INSERT INTO customers (full_name) VALUES ('Nguyen Van A - Solution Architect');
"
```
Kiểm tra bản ghi vừa tạo:
```bash
kubectl exec -it $PG_POD -- psql -U postgres -d order_db -c "SELECT * FROM customers;"
```

### Bước 4: Thử nghiệm phá hủy Pod (Data Persistence Test)
Tiến hành xóa cưỡng bức Pod Postgres để giả lập sự cố máy chủ sập nguồn:
```bash
echo "Đang tiêu diệt Pod: $PG_POD"
kubectl delete pod $PG_POD
```
* **Hiện tượng trên Lens**: Pod cũ bị tắt, Kubernetes Deployment tự động sinh ra một Pod Postgres mới toanh với tên hoàn toàn khác.

### Bước 5: Kiểm tra tính nguyên vẹn của dữ liệu trên Pod mới
Chờ Pod mới đạt trạng thái Running và kiểm tra lại cơ sở dữ liệu:
```bash
NEW_PG_POD=$(kubectl get pods -l app=postgres -o jsonpath='{.items[0].metadata.name}')
echo "Kiểm tra dữ liệu trên Pod mới: $NEW_PG_POD"

kubectl exec -it $NEW_PG_POD -- psql -U postgres -d order_db -c "SELECT * FROM customers;"
```
* **Kết quả quan sát**: Bản ghi `'Nguyen Van A - Solution Architect'` **VẪN CÒN NGUYÊN VẸN 100%**!
* Điều này chứng minh dữ liệu không nằm trong container mà đã được lưu trữ bền vững trên PersistentVolume.

### Bước 6: Dọn dẹp tài nguyên
```bash
kubectl delete -f postgres-deployment.yaml
kubectl delete -f postgres-service.yaml
kubectl delete -f postgres-pvc.yaml
```

---

## 5. Góc Nhìn Solution Architect & Tình Huống Thực Tế

> **Câu hỏi phỏng vấn kiến trúc lớn**: *Có nên tự triển khai Database (PostgreSQL, MySQL) trực tiếp trên Kubernetes trong môi trường Production hay không?*

### Đánh giá của Solution Architect:
1. **Môi trường Dev / Testing / Staging**: **NÊN DÙNG TRÊN K8S**.
   * Tiết kiệm chi phí đám mây tối đa.
   * Dễ dàng tự động hóa dựng lại dữ liệu kiểm thử theo từng pull request (Ephemeral Environments).
2. **Môi trường Production Quy Mô Lớn**: **ƯU TIÊN DÙNG MANAGED DATABASE (AWS RDS, GCP Cloud SQL)** trừ khi có đội ngũ chuyên gia Storage chuyên trách.
   * **Lý do**: Việc tự vận hành RDBMS cụm lớn trên K8s đòi hỏi phải xử lý: Cấu hình Replica đồng bộ, tự động Failover khi Node chết, Backup định kỳ theo điểm thời gian (Point-in-Time Recovery), và quản lý IOPS của ổ đĩa.
   * Managed Service của các Cloud Provider đã giải quyết trọn gói các bài toán trên với cam kết SLA 99.99%.
3. **Nếu bắt buộc phải chạy Database trên K8s ở Production**:
   * **Bắt buộc sử dụng K8s Operator chuyên dụng** (ví dụ: `CloudNativePG` cho PostgreSQL hoặc `Percona Operator` cho MySQL), **tuyệt đối không dùng Deployment thông thường** để quản lý database production.
