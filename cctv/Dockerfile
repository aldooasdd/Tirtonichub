# Robot CCTV uji Jogja: Chrome (Playwright) buka portal Bardi → ambil gambar tiap kamera → YOLO hitung orang → lapor ke Hub.
FROM mcr.microsoft.com/playwright/python:v1.49.1-noble
RUN apt-get update && apt-get install -y --no-install-recommends libgl1 libglib2.0-0 && rm -rf /var/lib/apt/lists/*
RUN pip install --no-cache-dir torch torchvision --index-url https://download.pytorch.org/whl/cpu \
 && pip install --no-cache-dir ultralytics==8.3.40 playwright==1.49.1
# Chromium bawaan Playwright tanpa codec H.264 → pakai Google Chrome asli.
RUN playwright install --with-deps chrome
WORKDIR /app
RUN python -c "from ultralytics import YOLO; YOLO('yolov8n.pt'); YOLO('yolov8n-pose.pt')" && pip install --no-cache-dir lap
COPY robot.py .
# Chrome dengan layar virtual (xvfb): video WebRTC portal Bardi lebih andal daripada headless.
# ponytail: xvfb-run macet di kontainer (python tak pernah start) → nyalakan Xvfb sendiri.
ENV DISPLAY=:99
CMD ["sh", "-c", "Xvfb :99 -screen 0 1600x1000x24 -nolisten tcp & sleep 2; exec python -u robot.py"]
