# Mateu video-season render farm: everything media/video-season/render.sh needs, nothing else.
#   Playwright 1.65 + Chromium (base image; must match media/video-season/package.json), Node,
#   ffmpeg, Java 21 + Maven (the Explorer), espeak-ng + the Kokoro-82M TTS venv with its weights
#   (local, offline once built: no cloud TTS, no credentials).
FROM mcr.microsoft.com/playwright:v1.65.0-noble
ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update && apt-get install -y --no-install-recommends \
      openjdk-21-jdk-headless maven ffmpeg espeak-ng git curl ca-certificates \
      python3.12 python3.12-venv python3-pip \
      fonts-roboto fonts-noto-core fonts-noto-color-emoji fonts-liberation fonts-inter fonts-dejavu-core \
 && rm -rf /var/lib/apt/lists/*
ENV TOOLS=/tools HF_HOME=/tools/hf PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
# media/video-season/requirements.txt (the build context is media/video-season)
COPY requirements.txt /tools/requirements.txt
# torch from the CPU index first (the default wheel drags in GBs of CUDA), then the pinned stack.
RUN python3.12 -m venv /tools/venv \
 && /tools/venv/bin/python -I -m pip install -q --upgrade pip==25.2 \
 && /tools/venv/bin/python -I -m pip install -q torch==2.13.0 --index-url https://download.pytorch.org/whl/cpu \
 && /tools/venv/bin/python -I -m pip install -q -r /tools/requirements.txt \
 && rm -rf /root/.cache/pip
ARG KOKORO_REV=f3ff3571791e39611d31c381e3a41a3af07b4987
RUN /tools/venv/bin/python -I -c "from huggingface_hub import hf_hub_download as d; [print(d('hexgrad/Kokoro-82M', f, revision='$KOKORO_REV')) for f in ['config.json','kokoro-v1_0.pth','voices/af_heart.pt','voices/ef_dora.pt']]"
# Warm the G2P/spaCy path once so a job never downloads anything at runtime.
RUN /tools/venv/bin/python -I -c "from kokoro import KPipeline; p=KPipeline(lang_code='a', repo_id='hexgrad/Kokoro-82M', model=False); list(p('Hello farm.')); print('kokoro ok')"
ENV HF_HUB_OFFLINE=1
WORKDIR /farm
