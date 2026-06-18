# ========== Python 基础镜像 ==========
FROM python:3.12-slim

# ========== 设置工作目录 ==========
WORKDIR /app

# ========== 安装依赖 ==========
# 先复制 requirements.txt（利用 Docker 缓存，requirements 不变时不重复安装）
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# ========== 复制项目代码 ==========
COPY . .

# ========== 创建 session 目录（挂载卷用）==========
RUN mkdir -p /app/session

# ========== 暴露端口 ==========
EXPOSE 8000

# ========== 启动命令 ==========
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
