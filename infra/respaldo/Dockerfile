FROM supabase/postgres:15.8.1.049

USER root

# Instala rclone desde apt y el binario oficial de age (Ubuntu focal no trae paquete apt para age).
ARG AGE_VERSION=1.2.1
RUN apt-get update \
    && apt-get install -y --no-install-recommends rclone ca-certificates curl \
    && rm -rf /var/lib/apt/lists/* \
    && ARCH="$(dpkg --print-architecture)" \
    && curl -fsSL "https://github.com/FiloSottile/age/releases/download/v${AGE_VERSION}/age-v${AGE_VERSION}-linux-${ARCH}.tar.gz" -o /tmp/age.tar.gz \
    && tar -xzf /tmp/age.tar.gz -C /tmp \
    && mv /tmp/age/age /tmp/age/age-keygen /usr/local/bin/ \
    && chmod +x /usr/local/bin/age /usr/local/bin/age-keygen \
    && rm -rf /tmp/age /tmp/age.tar.gz
