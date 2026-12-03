# Kubernetes for Backend Engineers: From Junior to Solution Architect

A structured Kubernetes learning curriculum and hands-on laboratory repository designed for Backend Engineers transitioning from container fundamentals (Docker) to distributed system design and Solution Architecture on Kubernetes.

---

## 1. Scope and Engineering Principles

This repository bridges the gap between application code and cluster infrastructure through four core principles:

1. **Business-Case-First Pedagogy**: Every module begins with concrete production failure modes and operational pain points (deployment downtime, node crashes, dynamic Pod IPs, leaked credentials, cascading probe failures, ephemeral data loss, cloud Load Balancer cost explosion) before introducing Kubernetes abstractions.
2. **Declarative-First Operations**: All cluster mutations follow enterprise GitOps practices — modifying YAML manifests directly and applying desired state via `kubectl apply -f <file>.yaml`. Imperative CLI overrides (`kubectl scale`, `kubectl set image`) are separated as emergency break-glass references with explicit configuration drift warnings.
3. **Visual Observability with Lens IDE**: Each lab pairs `kubectl` CLI verification with real-time graphical inspection in **Lens** (Nodes, Workloads, Endpoints, ConfigMaps/Secrets, Resource Charts, Logs, Pod Shell, and Port-Forwarding).
4. **Cloud-Native Backend Readiness**: Includes a 12-Factor Node.js/Express reference service (`02-app-source`) implementing decoupled Liveness/Readiness endpoints, `SIGTERM` graceful shutdown, non-root container execution, and PostgreSQL integration.

---

## 2. Prerequisites and Local Environment

To run the labs locally, prepare the following tools:

* **Container Runtime & Local Kubernetes Cluster**: Docker Desktop with Kubernetes enabled (`kind` multi-node cluster recommended — 1 Control Plane + 2 Worker Nodes, or `kubeadm` single-node).
* **Kubernetes CLI**: `kubectl` configured to target the local cluster context (`docker-desktop`).
* **Visual Cluster IDE**: **Lens** (Kubernetes IDE) connected via `~/.kube/config` to observe cluster state visually.
* **Testing Utilities**: `curl` (for HTTP verification) and optionally Node.js / Docker (if building `02-app-source` locally).

Setup instructions and Lens configuration are documented in [01-local-cluster-setup/setup.md](./01-local-cluster-setup/setup.md).

---

## 3. Repository Structure

```text
k8s-backend-lab/
├── 00-architecture/              # Kubernetes mental model, Control Plane & Worker Nodes
│   └── mental-model.md
├── 01-local-cluster-setup/       # Local cluster setup (Docker Desktop kind/kubeadm) & Lens
│   └── setup.md
├── 02-app-source/                # 12-Factor reference backend (Node.js/Express + Dockerfile)
│   ├── package.json
│   ├── server.js                 # /healthz, /ready, /api/info, /api/orders, SIGTERM handler
│   └── Dockerfile                # Multi-stage build, non-root user, direct node entrypoint
├── 03-k8s-fundamentals/          # Seven sequential core modules (YAML manifests + guides)
│   ├── 01-pod/                   # Atomic compute unit, scheduling, logs, shell, port-forward
│   ├── 02-deployment/            # ReplicaSets, self-healing, zero-downtime rolling updates
│   ├── 03-service/               # ClusterIP, NodePort, LoadBalancer, Endpoints, CoreDNS
│   ├── 04-configmap-secret/      # 12-Factor env injection, Base64 caveats, Downward API
│   ├── 05-probes-and-resources/  # Liveness/Readiness probes, requests/limits, QoS, OOMKilled
│   ├── 06-storage-database/      # PV, PVC, StorageClass, stateful PostgreSQL persistence
│   └── 07-ingress/               # Layer 7 HTTP routing, Ingress Resource vs Controller
└── 04-architect-handbook/        # Production reconnaissance & troubleshooting playbook
    └── backend-to-sa-guide.md
```

---

## 4. Curriculum Roadmap

### Module Overview Matrix

| Module | Topic | Business Problem Addressed | Core Kubernetes Concepts | Visual Checkpoints in Lens |
| :--- | :--- | :--- | :--- | :--- |
| **00** | [Mental Model](./00-architecture/mental-model.md) | Single-host Docker cannot self-heal or distribute workloads when a physical server fails. | Control Plane (`kube-apiserver`, `etcd`, `kube-scheduler`, `kube-controller-manager`), Worker Nodes (`kubelet`, `kube-proxy`), Reconciliation Loop. | Cluster Overview, Nodes List, Cluster Events. |
| **01** | [Cluster Setup](./01-local-cluster-setup/setup.md) | Cloud clusters incur fixed costs and slow feedback loops during early experimentation. | Local multi-node `kind` vs single-node `kubeadm`, `kubeconfig` context management. | Navigator cluster connection, Node `Ready` status. |
| **02** | [App Source](./02-app-source) | Abrupt container termination drops active requests; K8s lacks startup/readiness signals. | 12-Factor config, `SIGTERM` graceful shutdown, `/healthz` vs `/ready`, non-root `Dockerfile`. | Pod Logs & Pod Shell (`>_`). |
| **03.1** | [Pod](./03-k8s-fundamentals/01-pod/README.md) | Tightly coupled processes need shared localhost networking and local volumes on the same host. | Pod abstraction, `apiVersion`/`kind`/`metadata`/`spec`, resource `requests` & `limits`. | Workloads > Pods (`default` namespace), Port-Forward button. |
| **03.2** | [Deployment](./03-k8s-fundamentals/02-deployment/README.md) | Naked Pods do not recover when deleted/crashed; version upgrades cause service downtime. | `Deployment`, `ReplicaSet`, `RollingUpdate` (`maxSurge`, `maxUnavailable`), declarative rollback. | Workloads > Deployments & ReplicaSets replica transitions. |
| **03.3** | [Service](./03-k8s-fundamentals/03-service/README.md) | Pod IPs change continuously on restart and scaling, breaking inter-service communication. | `ClusterIP`, `NodePort`, `LoadBalancer`, `selector`, `Endpoints`, internal CoreDNS. | Network > Services & Endpoints live IP mapping. |
| **03.4** | [ConfigMap & Secret](./03-k8s-fundamentals/04-configmap-secret/README.md) | Hardcoding DB hosts/passwords into images leaks credentials and forces image rebuilds. | `ConfigMap`, `Secret`, Base64 encoding vs encryption, Downward API (`fieldRef`). | Configuration > ConfigMaps & Secrets (Eye icon decode). |
| **03.5** | [Probes & Resources](./03-k8s-fundamentals/05-probes-and-resources/README.md) | Slow startups drop traffic; deadlocked processes stay alive; memory leaks crash entire nodes. | `livenessProbe`, `readinessProbe`, `startupProbe`, QoS classes, `OOMKilled` (Exit 137). | Workloads > Pods (`Ready 0/1` vs `1/1`, CPU/Memory graphs). |
| **03.6** | [Storage & Database](./03-k8s-fundamentals/06-storage-database/README.md) | Container restarts wipe ephemeral filesystems, causing permanent database data loss. | `PersistentVolume` (PV), `PersistentVolumeClaim` (PVC), `StorageClass`, `ReadWriteOnce`. | Storage > PVCs (`Pending` to `Bound`), Volume mounts. |
| **03.7** | [Ingress](./03-k8s-fundamentals/07-ingress/README.md) | Exposing 30 microservices via individual Cloud Load Balancers multiplies infrastructure cost. | `Ingress` rules, Ingress Controller (NGINX), path/host routing, TLS termination. | Network > Ingresses host/path-to-service mapping. |
| **04** | [Architect Handbook](./04-architect-handbook/backend-to-sa-guide.md) | Onboarding onto unfamiliar production clusters requires rapid topology and health discovery. | 15-minute cluster reconnaissance workflow, failure decision tree, K8s-ready checklist. | Cross-namespace auditing, Cluster Events & HPA inspection. |

### Sequential Learning Chain (`03-k8s-fundamentals`)

Each module directly resolves the architectural limitation uncovered at the end of the preceding module:

```text
[ 01. Pod ] ──(Lacks self-healing)──> [ 02. Deployment ] ──(Dynamic Pod IPs)──> [ 03. Service ]
                                                                                        │
     ┌──────────────────────────────────────────────────────────────────────────────────┘
     ▼
[ 04. ConfigMap & Secret ] ──(Lacks health/resource guards)──> [ 05. Probes & Resources ]
                                                                        │
     ┌──────────────────────────────────────────────────────────────────┘
     ▼
[ 06. Storage & Database ] ──(Internal cluster access only)──> [ 07. Ingress ]
```

---

## 5. Execution Workflow and Conventions

### Four-Stage Lab Cycle

```text
+-----------------------------------+     +-----------------------------------+
| 1. Business Case & Spec           | --> | 2. YAML Manifest Walkthrough      |
|    Pain points and K8s design     |     |    Line-by-line field semantics   |
+-----------------------------------+     +-----------------------------------+
                                                            |
                                                            v
+-----------------------------------+     +-----------------------------------+
| 4. Architect Trade-offs           | <-- | 3. Declarative Apply & Lens Audit |
|    Production patterns & pitfalls |     |    kubectl apply + UI inspection  |
+-----------------------------------+     +-----------------------------------+
```

### Command Separation Standard

* **State-Changing Commands (Declarative-First)**: Modify the target `.yaml` manifest and reconcile cluster state using `kubectl apply -f <file>.yaml` (and clean up with `kubectl delete -f <file>.yaml`).
* **Read-Only Observation Commands**: Inspect cluster state without mutation using `kubectl get`, `kubectl describe`, `kubectl logs`, and `kubectl rollout status` alongside **Lens**.

### Documentation Conventions

* **Pure ASCII Diagrams**: Architecture and execution flows use plain-text ASCII art inside fenced `text` blocks to guarantee consistent rendering across all Markdown viewers without Mermaid dependencies.
* **Module Structure**: Every module in `03-k8s-fundamentals/` follows a uniform five-part structure: Business Context -> YAML Code Walkthrough -> Execution Flow -> Step-by-Step Lab & Lens Verification -> Architect Transition Questions.
