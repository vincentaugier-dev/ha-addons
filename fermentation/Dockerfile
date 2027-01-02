FROM python:3.12-slim

ARG BUILD_VERSION=dev
ARG BUILD_ARCH=amd64

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    ADDON_VERSION=${BUILD_VERSION}

WORKDIR /opt/fermentation
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY LICENSE run.py ./
COPY app/ ./app/

LABEL io.hass.type="addon" \
      io.hass.version="${BUILD_VERSION}" \
      io.hass.arch="${BUILD_ARCH}" \
      org.opencontainers.image.source="https://github.com/vincentaugier-dev/ha-addons" \
      org.opencontainers.image.licenses="AGPL-3.0-or-later"

CMD ["python", "/opt/fermentation/run.py"]
