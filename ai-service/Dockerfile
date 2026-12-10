FROM python:3.12-slim
WORKDIR /app
COPY ai-service/requirements.txt ai-service/requirements-ocr.txt ./
# requirements-ocr.txt: offline OCR for the Smart Bill Scanner (rapidocr + onnxruntime, headless OpenCV).
RUN pip install --no-cache-dir -r requirements.txt -r requirements-ocr.txt
COPY ai-service .
COPY datasets/validation /datasets/validation
COPY datasets/simulated/dishes.json /datasets/simulated/dishes.json
RUN useradd -m app && chown -R app /app
USER app
EXPOSE 8000
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
