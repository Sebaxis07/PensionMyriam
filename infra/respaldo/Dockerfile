FROM supabase/postgres:15.8.1.049

USER root

# Instala age (cifrado de respaldos) y rclone (copia externa a Google Drive u otro remoto).
RUN apt-get update \
    && apt-get install -y --no-install-recommends age rclone ca-certificates \
    && rm -rf /var/lib/apt/lists/*
