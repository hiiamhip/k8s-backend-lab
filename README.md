# Kubernetes for Backend Engineers: From Junior to Solution Architect

Kho tài liệu lý thuyết kết hợp phòng lab thực hành chuyên sâu về Kubernetes (K8s), được thiết kế dành riêng cho Backend Engineer hướng tới năng lực thiết kế và vận hành hệ thống ở cấp độ Solution Architect.

---

## 1. Phương Pháp Học Tập: Lý Thuyết - Trực Quan Lens - Thực Hành Lab

Mỗi module trong chương trình được thiết kế đồng bộ theo chu trình 4 bước khép kín:

```text
+--------------------------------------------------------------------------+
| 1. Business Case & Pain Points                                           |
|    Phân tích sự cố và bế tắc vận hành thực tế nếu thiếu tính năng         |
+--------------------------------------------------------------------------+
                                     │
                                     ▼
+--------------------------------------------------------------------------+
| 2. Core Theory & Architecture                                            |
|    Bản chất kỹ thuật của K8s, cơ chế Reconciliation Loop & Sơ đồ ASCII    |
+--------------------------------------------------------------------------+
                                     │
                                     ▼
+--------------------------------------------------------------------------+
| 3. Visual Observability with Lens                                        |
|    Quan sát trạng thái cụm trực quan bằng giao diện đồ họa Lens          |
+--------------------------------------------------------------------------+
                                     │
                                     ▼
+--------------------------------------------------------------------------+
| 4. Hands-on Lab & SA Scenarios                                           |
|    Tự gõ lệnh CLI, đối chiếu hiện tượng trên Lens và phân tích Trade-offs|
+--------------------------------------------------------------------------+
```

1. **Business Case & Pain Points**: Không bắt đầu bằng lý thuyết khô khan. Đi từ bài toán thực tế của doanh nghiệp: downtime khi deploy, server crash lúc nửa đêm, cấu hình sai lệch, rò rỉ bộ nhớ, chi phí hạ tầng tăng vọt.
2. **Core Theory & Architecture**: Đi sâu vào bản chất Kubernetes giải quyết bài toán đó như thế nào bằng mô hình khai báo (Declarative) và vòng lặp tự sửa lỗi (Reconciliation Loop).
3. **Visual Observability with Lens**: Sử dụng công cụ **Lens (Kubernetes IDE)** để "nhìn tận mắt" cấu trúc cụm, trạng thái Pod, biểu đồ tài nguyên, logs và network routing mà không bị ngợp bởi các câu lệnh CLI phức tạp.
4. **Hands-on Lab**: Tự tay thực thi từng bước trên terminal, quan sát phản ứng tức thì của cụm trên Lens, rèn luyện phản xạ khắc phục sự cố (troubleshooting).

---

## 2. Cấu Trúc Toàn Bộ Chương Trình (Curriculum Roadmap)

```text
k8s-backend-lab/
├── 00-architecture/              # Tư duy kiến trúc, Control Plane và Worker Nodes
│   └── mental-model.md
├── 01-local-cluster-setup/       # Cài đặt cụm K8s nội bộ và kết nối giao diện Lens
│   └── setup.md
├── 02-app-source/                # Mã nguồn Backend mẫu chuẩn 12-Factor (Node.js/Express)
│   ├── package.json
│   ├── server.js                 # Probes, Graceful Shutdown, Metrics
│   └── Dockerfile
├── 03-k8s-fundamentals/          # Chuỗi 7 Module cốt lõi
│   ├── 01-pod/                   # Module 1: Pod - Đơn vị tính toán nguyên tử
│   ├── 02-deployment/            # Module 2: Deployment & ReplicaSet - Zero-Downtime Rollout
│   ├── 03-service/               # Module 3: Service & Networking - Service Discovery
│   ├── 04-configmap-secret/      # Module 4: ConfigMap & Secret - Quản lý cấu hình 12-Factor
│   ├── 05-probes-and-resources/  # Module 5: Health Checks & Resource Management
│   ├── 06-storage-database/      # Module 6: Persistent Volumes & Stateful Storage
│   └── 07-ingress/               # Module 7: Ingress & API Gateway Routing
└── 04-architect-handbook/        # Cẩm nang Solution Architect: Trinh sát hạ tầng 15 phút
    └── backend-to-sa-guide.md
```

---

## 3. Bản Đồ Tổng Quan Từng Module

| Module | Tên Module | Bài Toán Doanh Nghiệp (Business Case) | Khái Niệm Cốt Lõi K8s | Điểm Quan Sát Trên Lens |
| :--- | :--- | :--- | :--- | :--- |
| **00** | [Mental Model](file:///Users/trantuanhiep/Documents/Code/k8s-backend-lab/00-architecture/mental-model.md) | Quản lý thủ công trên từng máy ảo dẫn đến lỗi cấu hình, không thể tự phục hồi khi server vật lý sập. | Control Plane (API Server, etcd, Scheduler, Controller), Worker Nodes (Kubelet, Kube-Proxy). | Cluster Overview, Nodes List, Cluster Events log. |
| **01** | [Cluster Setup & Lens](file:///Users/trantuanhiep/Documents/Code/k8s-backend-lab/01-local-cluster-setup/setup.md) | Chi phí thử nghiệm trên Cloud cao, cần môi trường nội bộ chuẩn xác để kiểm thử an toàn trước khi deploy. | Docker Desktop K8s / Kind, context switching qua `kubeconfig`. | Giao diện Lens: kết nối context, kiểm tra tình trạng kết nối node. |
| **02** | [App Source Standard](file:///Users/trantuanhiep/Documents/Code/k8s-backend-lab/02-app-source) | Container bị tắt đột ngột làm rớt kết nối khách hàng; K8s không biết khi nào app khởi động xong. | 12-Factor principles, `SIGTERM` Graceful Shutdown, HTTP endpoints cho Probes. | Lens Pod Shell & Pod Logs: quan sát luồng nhận tín hiệu thoát. |
| **03.1** | [Pod Deep Dive](file:///Users/trantuanhiep/Documents/Code/k8s-backend-lab/03-k8s-fundamentals/01-pod/README.md) | Nhiều tiến trình liên quan mật thiết (như app chính và bộ thu thập log) cần chia sẻ mạng và ổ đĩa mà không lộ ra ngoài. | Pod, Pause Container, Shared Network Namespace (`localhost`), Shared Volumes, Sidecar Pattern. | Workloads > Pods: trạng thái màu sắc, Container specifications, Port-forward button. |
| **03.2** | [Deployment & Rollout](file:///Users/trantuanhiep/Documents/Code/k8s-backend-lab/03-k8s-fundamentals/02-deployment/README.md) | Mỗi lần cập nhật code là hệ thống phải bảo trì gián đoạn (downtime); khi gặp lỗi nghiêm trọng không thể rollback tức thì. | Deployment, ReplicaSet, RollingUpdate Strategy (`maxSurge`, `maxUnavailable`), Rollback. | Workloads > Deployments & ReplicaSets: vòng tròn replica quay, lịch sử các phiên bản ReplicaSet. |
| **03.3** | [Service & DNS](file:///Users/trantuanhiep/Documents/Code/k8s-backend-lab/03-k8s-fundamentals/03-service/README.md) | Địa chỉ IP của Pod thay đổi liên tục khi scale hoặc restart, backend không biết IP nào của database để kết nối. | ClusterIP, NodePort, LoadBalancer, Endpoints/EndpointSlices, Kube-DNS nội bộ. | Network > Services & Endpoints: danh sách IP Pods gắn tự động vào Service. |
| **03.4** | [ConfigMap & Secret](file:///Users/trantuanhiep/Documents/Code/k8s-backend-lab/03-k8s-fundamentals/04-configmap-secret/README.md) | Hardcode mật khẩu DB vào image dẫn đến rò rỉ mã nguồn; thay đổi biến môi trường phải build lại toàn bộ image. | ConfigMap, Secret, Base64 encoding caveats, External Secrets Operator (AWS Secrets Manager, Vault). | Configuration > ConfigMaps & Secrets: xem key-value, mở biểu tượng con mắt để xem Secret đã giải mã. |
| **03.5** | [Probes & Resources](file:///Users/trantuanhiep/Documents/Code/k8s-backend-lab/03-k8s-fundamentals/05-probes-and-resources/README.md) | App bị treo luồng (deadlock) nhưng tiến trình không tắt khiến khách nhận timeout; một app rò rỉ RAM kéo sập toàn bộ máy chủ. | Liveness Probe, Readiness Probe, Startup Probe, `requests` vs `limits`, `OOMKilled` (Exit Code 137). | Workloads > Pods: cột Ready (0/1 vs 1/1), đồ thị tiêu thụ CPU/Memory real-time. |
| **03.6** | [Storage & Database](file:///Users/trantuanhiep/Documents/Code/k8s-backend-lab/03-k8s-fundamentals/06-storage-database/README.md) | Container bị xoá thì toàn bộ dữ liệu ghi trong ổ đĩa biến mất hoàn toàn (Ephemeral Storage). | PersistentVolume (PV), PersistentVolumeClaim (PVC), StorageClass, Access Modes. | Storage > PersistentVolumeClaims: trạng thái chuyển từ Pending sang Bound. |
| **03.7** | [Ingress & API Gateway](file:///Users/trantuanhiep/Documents/Code/k8s-backend-lab/03-k8s-fundamentals/07-ingress/README.md) | Cụm có 30 Microservices, nếu mỗi service dùng 1 Load Balancer Cloud sẽ tiêu tốn hàng nghìn USD mỗi tháng. | Ingress Resource, Ingress Controller (NGINX), Path-based & Host-based Routing, SSL Termination. | Network > Ingresses: danh sách domain, rule định tuyến đường dẫn và backend service tương ứng. |
| **04** | [Architect Handbook](file:///Users/trantuanhiep/Documents/Code/k8s-backend-lab/04-architect-handbook/backend-to-sa-guide.md) | Khi gia nhập một dự án mới với hàng trăm microservices, mất nhiều ngày mà không nắm được bức tranh hạ tầng tổng thể. | Kỹ thuật trinh sát 15 phút (Namespaces, Workloads, Networking, Storage), Troubleshooting Decision Tree. | Toàn diện Lens: chuyển namespace, kiểm tra Event log tổng, tra soát trạng thái toàn cụm. |

---

## 4. Quy Trình Vận Hành Từng Module Cùng Antigravity

Chúng ta sẽ lần lượt đi sâu vào từng module:
1. **Khảo sát tài liệu module**: Đọc và nắm vững Business Case, lý thuyết kỹ thuật và các điểm cần quan sát trên Lens.
2. **Chuẩn bị cấu hình YAML & Mã nguồn**: Kiểm tra tính chính xác của các file manifest cấu hình.
3. **Thực thi và đối chiếu trực quan**:
   * Người học tự chạy các lệnh `kubectl` được hướng dẫn trong lab.
   * Quan sát đồng thời sự thay đổi trực tiếp trên giao diện **Lens**.
   * Trao đổi, thảo luận các câu hỏi kiến trúc và kịch bản thực tế phát sinh.
