# Multi-stage Dockerfile: compiles C++20 apex_engine (pybind11) and runs FastAPI backend
FROM python:3.12-slim AS builder

RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    cmake \
    git \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /build
COPY engine /build/engine

RUN pip install --no-cache-dir pybind11 setuptools wheel && \
    cd /build/engine && \
    cmake -S . -B build -DCMAKE_BUILD_TYPE=Release -DBUILD_TESTS=ON -DBUILD_PYTHON_BINDINGS=ON && \
    cmake --build build -j$(nproc) && \
    ctest --test-dir build --output-on-failure && \
    pip install --no-cache-dir . --no-build-isolation

FROM python:3.12-slim AS runtime

WORKDIR /app
COPY --from=builder /usr/local/lib/python3.12/site-packages /usr/local/lib/python3.12/site-packages
COPY backend/requirements.txt /app/requirements.txt
RUN pip install --no-cache-dir -r /app/requirements.txt

COPY backend/app /app/app

EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
