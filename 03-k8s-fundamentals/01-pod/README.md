# Module 01: Pod - Đưa Ứng Dụng Đầu Tiên Lên Cụm Kubernetes

Tài liệu này đi từ bài toán cụ thể của một lập trình viên Backend: bạn đã có sẵn một Docker image và một cụm Kubernetes 3 máy chủ, làm thế nào để đưa ứng dụng lên chạy, giải thích từng dòng cấu hình trong `pod.yaml`, và quan sát trực quan trên **Lens**.

---

## 1. Ngữ Cảnh & Bài Toán Cụ Thể (Business Context)

Giả sử bạn vừa đóng gói xong một dịch vụ HTTP Backend nhỏ (dùng image mẫu `hashicorp/http-echo:0.2.3`, lắng nghe tại cổng `3000`).

Hiện tại bạn đang có trong tay cụm Kubernetes `docker-desktop` gồm **3 máy chủ**:
* `desktop-control-plane` (Bộ não điều khiển)
* `desktop-worker` (Máy thực thi số 1)
* `desktop-worker2` (Máy thực thi số 2)

### Vấn đề đặt ra:
Nếu làm theo thói quen cũ, bạn phải mở máy chủ lên và gõ `docker run -p 3000:3000 ...`. Nhưng trong Kubernetes:
1. Bạn **không tự chọn tay** là ứng dụng sẽ chạy trên `desktop-worker` hay `desktop-worker2`.
2. Kubernetes **không chạy trực tiếp một Docker container trần trụi**. Mọi container muốn chạy trong cụm đều phải được đặt bên trong một đơn vị vỏ bọc chuẩn tên là **Pod**.

```text
MÔ HÌNH CƠ BẢN NHẤT CỦA POD (1 Pod chứa 1 Container):

+-------------------------------------------------------------+
| POD: backend-api-pod                                        |
| (Vỏ bọc quản lý bởi K8s: Cấp IP riêng, xếp chỗ lên Node)    |
|                                                             |
|   +-----------------------------------------------------+   |
|   | CONTAINER: api-container                            |   |
|   | Image: hashicorp/http-echo:0.2.3                    |   |
|   | Port: 3000                                          |   |
|   +-----------------------------------------------------+   |
+-------------------------------------------------------------+
```

### Tại sao Kubernetes lại đặt tên vỏ bọc này là "Pod" mà không gọi luôn là "Container"?
Hãy hình dung:
* Trong 90% trường hợp cơ bản (như bài học này), **1 Pod chỉ chứa đúng 1 Container** (chính là ứng dụng Backend của bạn).
* Trong 10% trường hợp đặc biệt sau này: giả sử ứng dụng Backend của bạn cần một tiến trình phụ đi kèm sát sườn (ví dụ: một container nhỏ chuyên đọc file cấu hình mới về cho Backend). Khi đó, Kubernetes cho phép bạn đặt cả **2 container** vào chung **1 cái Pod**. Nhờ nằm chung vỏ bọc Pod, hai container này:
  1. Luôn được đặt trên **cùng một máy chủ (Node)** (không bao giờ bị xé lẻ sang 2 máy khác nhau).
  2. Gọi nhau trực tiếp qua **`localhost:PORT`** (vì dùng chung 1 địa chỉ IP của Pod).
  3. Dùng chung thư mục ổ đĩa lưu trữ.

*(Ghi chú: Tạm thời ở bước này, bạn chỉ cần nắm chắc trường hợp phổ biến nhất: **Pod là đơn vị vỏ bọc nhỏ nhất chứa 1 Container ứng dụng của bạn**).*

---

## 2. Đọc Hiểu Từng Dòng Mã Nguồn `pod.yaml`

Thay vì gõ lệnh `docker run ...` dài dòng, trong Kubernetes bạn khai báo "tôi muốn tạo cái gì" bằng một file YAML. Hãy xem toàn bộ nội dung file [pod.yaml](file:///Users/trantuanhiep/Documents/Code/k8s-backend-lab/03-k8s-fundamentals/01-pod/pod.yaml):

```yaml
apiVersion: v1
kind: Pod
metadata:
  name: backend-api-pod
  labels:
    app: backend-api
    tier: backend
    env: development
spec:
  containers:
    - name: api-container
      image: hashicorp/http-echo:0.2.3
      args:
        - "-text=Xin chào! Đây là Pod Backend đầu tiên của bạn chạy trên Kubernetes."
        - "-listen=:3000"
      ports:
        - containerPort: 3000
          name: http
      resources:
        requests:
          memory: "64Mi"
          cpu: "50m"
        limits:
          memory: "128Mi"
          cpu: "100m"
```

### Giải thích chi tiết 4 phần cấu trúc bắt buộc của mọi file K8s YAML:

1. **`apiVersion: v1` và `kind: Pod`**:
   * Báo cho Kubernetes biết bạn muốn sử dụng API phiên bản nào (`v1`) và muốn tạo loại đối tượng gì (`Pod`).
2. **`metadata` (Thông tin định danh)**:
   * `name: backend-api-pod`: Tên duy nhất của Pod trong Namespace hiện tại (tương đương tên container khi bạn chạy `docker run --name`).
   * `labels`: Các nhãn dán (`app: backend-api`, `tier: backend`, `env: development`). Nhãn giống như thẻ tag phân loại để sau này các thành phần khác (như Service hoặc Deployment) tìm thấy Pod này mà nhóm lại.
3. **`spec` (Đặc tả chi tiết - Trạng thái mong muốn)**:
   * `containers`: Danh sách các container chạy bên trong Pod này (dấu `-` thể hiện đây là một mảng).
   * `name: api-container`: Tên của container bên trong Pod.
   * `image: hashicorp/http-echo:0.2.3`: Tên Docker image lấy từ Docker Hub.
   * `args`: Tham số truyền vào lúc container khởi động (bảo app echo dòng chữ chào mừng và mở cổng `3000`).
   * `ports`: Khai báo ứng dụng bên trong container đang lắng nghe ở cổng `3000`.
4. **`resources` (Giới hạn phần cứng cho Container)**:
   * `requests` (`64Mi` RAM, `50m` CPU): Cam kết tối thiểu. Bộ lập lịch (`kube-scheduler`) nhìn vào con số này để tìm xem giữa `desktop-worker` và `desktop-worker2`, máy nào còn đủ chỗ trống thì mới đặt Pod vào. *(Chú thích: `1000m` = 1 CPU core, vậy `50m` = 5% của 1 CPU core).*
   * `limits` (`128Mi` RAM, `100m` CPU): Mức trần tối đa. Ngăn không cho container này ngốn hết RAM/CPU của máy chủ nếu chẳng may code bị lỗi.

---

## 3. Luồng Hoạt Động Khi Bạn Gõ Lệnh Tạo Pod

Khi bạn gửi file `pod.yaml` lên cụm bằng terminal, chuỗi sự kiện diễn ra theo đúng thứ tự sau:

```text
1. TERMINAL (Bạn)
   Gõ lệnh: kubectl apply -f pod.yaml
       │
       ▼
2. DESKTOP-CONTROL-PLANE (Bộ não)
   - kube-apiserver nhận file YAML và lưu thông tin Pod vào etcd.
   - kube-scheduler kiểm tra: "Pod cần tối thiểu 64Mi RAM và 50m CPU".
   - kube-scheduler chọn 1 trong 2 máy Worker còn dư tài nguyên (ví dụ: desktop-worker).
       │
       ▼
3. DESKTOP-WORKER (Máy thực thi được chọn)
   - Kubelet trên máy desktop-worker nhận lệnh tạo Pod.
   - Tải image "hashicorp/http-echo:0.2.3" về máy và bật container chạy cổng 3000.
   - Báo cáo lại về Control Plane: Trạng thái Pod = Running!
```

---

## 4. Hướng Dẫn Thực Hành Từng Bước & Đối Chiếu Trên Lens

Hãy mở terminal, di chuyển vào đúng thư mục bài học và chạy lần lượt từng bước. **Chạy xong mỗi bước, hãy nhìn sang cửa sổ Lens để thấy kết quả trực quan.**

### Bước 1: Chuẩn bị màn hình Lens trước khi chạy lệnh
* Trên **Lens**, vào mục **`Workloads > Pods`**.
* Ở ô lọc **Namespace** phía trên bảng, chuyển từ `All namespaces` về lại **`default`**.
* Hiện tại bảng sẽ **trống trơn** (vì bạn chưa tạo Pod nào của riêng mình; 13 Pod bạn thấy lúc nãy nằm ở namespace hệ thống `kube-system`).

### Bước 2: Gửi file `pod.yaml` lên cụm
Tại terminal, gõ:
```bash
cd 03-k8s-fundamentals/01-pod
kubectl apply -f pod.yaml
```
* **Quan sát trên Terminal**: Hiện dòng `pod/backend-api-pod created`.
* **Quan sát trên Lens (trong Namespace `default`)**:
  * Ngay lập tức xuất hiện 1 dòng mới tên là **`backend-api-pod`**.
  * Cột **Status** chuyển từ màu cam (`ContainerCreating` - đang tải image) sang màu xanh lá cây (**`Running`**).
  * Nhìn sang cột **Node**: Bạn sẽ biết được `kube-scheduler` vừa xếp Pod của bạn vào máy `desktop-worker` hay `desktop-worker2`.

### Bước 3: Kiểm tra chi tiết Pod bằng CLI và Lens
Tại terminal, gõ:
```bash
# Xem trạng thái, IP nội bộ của Pod và tên Node đang chứa nó
kubectl get pods -o wide
```
Xem lịch sử quá trình tạo Pod (cực kỳ hữu ích khi Pod bị lỗi không chạy lên được):
```bash
kubectl describe pod backend-api-pod
```
*(Cuộn xuống phần `Events:` ở cuối cùng để đọc từng bước K8s đã làm: Scheduled -> Pulling -> Pulled -> Created -> Started).*

* **Làm tương tự trên Lens**: Bấm chuột trực tiếp vào dòng `backend-api-pod` trên Lens. Một bảng thông tin trượt ra bên phải hiển thị toàn bộ thông số IP, Node, CPU/RAM, và các Events y hệt lệnh `describe`.

### Bước 4: Xem Log của ứng dụng bên trong Pod
* **Trên CLI**:
  ```bash
  kubectl logs backend-api-pod
  ```
* **Trên Lens**: Ở góc trên bên phải của bảng thông tin `backend-api-pod` vừa mở, bấm vào biểu tượng **Pod Logs** (hình trang tài liệu). Bạn sẽ thấy log của ứng dụng đang chạy ở cổng 3000.

### Bước 5: Kết nối từ máy Mac vào bên trong Pod để kiểm tra HTTP (Port-Forward)
Hiện tại Pod `backend-api-pod` đang nằm bên trong mạng nội bộ của cụm Kubernetes (`10.244.x.x`), trình duyệt trên máy Mac chưa gọi thẳng vào IP đó được. Ta cần mở một đường hầm (Port-Forward) từ cổng `3000` của máy Mac nối thẳng vào cổng `3000` của Pod.

* **Cách 1 (Làm bằng Lens - Trực quan nhất)**:
  1. Trong bảng chi tiết của `backend-api-pod` trên Lens, cuộn xuống phần **Containers**.
  2. Nhìn dòng **Ports**: thấy `http: 3000/TCP`.
  3. Bấm nút **Forward** bên cạnh (hoặc chọn `3000 -> Open in browser`). Lens sẽ tự mở trình duyệt web gọi vào Pod và hiển thị dòng chữ:
     `Xin chào! Đây là Pod Backend đầu tiên của bạn chạy trên Kubernetes.`

* **Cách 2 (Làm bằng CLI)**:
  ```bash
  kubectl port-forward pod/backend-api-pod 3000:3000
  ```
  Sau đó mở trình duyệt hoặc một tab terminal khác gõ:
  ```bash
  curl http://localhost:3000
  ```
  *(Nhấn `Ctrl + C` ở terminal chạy port-forward để tắt đường hầm khi kiểm tra xong).*

### Bước 6: Truy cập vào dòng lệnh (Shell) bên trong Container
Đôi khi bạn cần chui vào bên trong container đang chạy để kiểm tra file hoặc biến môi trường:
* **Trên CLI**:
  ```bash
  kubectl exec -it backend-api-pod -- /bin/sh
  ```
  *(Gõ `exit` để thoát ra ngoài).*
* **Trên Lens**: Bấm vào biểu tượng **Pod Shell** (hình dấu nhắc `>_`) ở góc trên bên phải bảng chi tiết Pod. Lens tự mở một tab terminal bên dưới cho bạn gõ lệnh trực tiếp.

### Bước 7: Xóa Pod khi hoàn tất bài tập
* **Trên CLI**:
  ```bash
  kubectl delete -f pod.yaml
  ```
* **Quan sát trên Lens**: Dòng `backend-api-pod` chuyển sang trạng thái `Terminating` rồi biến mất khỏi danh sách.

---

## 5. Câu Hỏi Thực Tế Sau Bài Thực Hành (Tư Duy Solution Architect)

Sau khi vừa thực hành tạo và xóa Pod bằng tay, hãy suy nghĩ về vấn đề thực tế sau:

> **Vấn đề:** Giả sử bạn đang chạy `backend-api-pod` cho khách hàng sử dụng. Bỗng nhiên máy chủ `desktop-worker` bị sập nguồn, hoặc chính bạn vô tình gõ nhầm lệnh `kubectl delete pod backend-api-pod`. Điều gì vừa xảy ra?

* **Thực tế bạn vừa thấy ở Bước 7**: Khi bạn xóa `backend-api-pod`, nó **biến mất vĩnh viễn**! Kubernetes **KHÔNG tự tạo lại** một Pod mới để thay thế.
* **Lý do**: Đối tượng `Pod` đơn lẻ không có cơ chế quản lý số lượng bản sao hay tự phục hồi (Self-Healing).
* **Hướng giải quyết (Module 02)**: Trong thực tế công việc, kỹ sư hầu như không bao giờ dùng `kind: Pod` một mình, mà sẽ bọc Pod bên trong một bộ quản lý cấp cao hơn tên là **Deployment** — đây chính là nội dung của **Module 02**.
