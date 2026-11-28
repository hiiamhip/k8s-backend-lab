# ==========================================
# Multi-stage Dockerfile tối ưu cho Kubernetes
# ==========================================

# Stage 1: Build & Dependencies
FROM node:20-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci --only=production

# Stage 2: Production Minimal Image
FROM node:20-alpine
WORKDIR /app

# Best Practice SA: Chạy app dưới non-root user (bảo mật trong Kubernetes)
USER node

# Copy dependencies từ stage builder
COPY --chown=node:node --from=builder /app/node_modules ./node_modules
COPY --chown=node:node package*.json ./
COPY --chown=node:node server.js ./

# Khai báo port lắng nghe
EXPOSE 3000

# Khởi động trực tiếp bằng node binary (để node nhận trực tiếp tín hiệu SIGTERM từ K8s)
# Lưu ý: Không dùng "npm start" vì npm sẽ nuốt mất tín hiệu SIGTERM!
CMD ["node", "server.js"]
