FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PATH="/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin" \
    CLIPCUT_CLOUD=1 \
    CLIPCUT_DATA_DIR=/app/data \
    CLIPCUT_RETENTION_HOURS=48 \
    CLIPCUT_TEMP_HOURS=6 \
    HF_HOME=/app/data/hf \
    XDG_CACHE_HOME=/app/data/cache \
    PORT=8770

RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    libgl1 \
    libglib2.0-0 \
    fonts-dejavu-core \
    fonts-noto-core \
    curl \
    unzip \
    && rm -rf /var/lib/apt/lists/*

# Install Deno JS runtime so yt-dlp extracts all YouTube 1080p/4K formats cleanly
RUN curl -fsSL https://deno.land/install.sh | DENO_INSTALL=/usr/local sh || true

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .
RUN mkdir -p /app/data/hf /app/data/cache /app/data/models && \
    python -c "from faster_whisper import WhisperModel; WhisperModel('tiny', device='cpu', compute_type='int8', download_root='/app/data/models')" || true && \
    python -c "from faster_whisper import WhisperModel; WhisperModel('base', device='cpu', compute_type='int8', download_root='/app/data/models')" || true && \
    python -c "from faster_whisper import WhisperModel; WhisperModel('small', device='cpu', compute_type='int8', download_root='/app/data/models')" || true && \
    chmod -R 777 /app/data && chmod 777 /app

EXPOSE 8770

CMD ["sh", "-c", "uvicorn app:app --host 0.0.0.0 --port ${PORT:-8770}"]
