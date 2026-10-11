"""YouTube acquisition and video speech/frame preparation for the notebook."""

import hashlib
import json
import math
import re
import shutil
import subprocess
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from yt_dlp import YoutubeDL

MAX_VIDEO_SECONDS = 600
SPEECH_MODEL = "whisper-1"


def sha256(path):
    with Path(path).open("rb") as handle:
        return hashlib.file_digest(handle, "sha256").hexdigest()


def youtube_id(url):
    parsed = urlparse(str(url))
    if parsed.scheme != "https":
        raise ValueError("Use an HTTPS YouTube video URL.")
    if parsed.hostname in {"youtube.com", "www.youtube.com", "m.youtube.com"}:
        video_id = parse_qs(parsed.query).get("v", [""])[0]
    elif parsed.hostname == "youtu.be":
        video_id = parsed.path.lstrip("/")
    else:
        raise ValueError("URL inputs currently support YouTube only.")
    if not re.fullmatch(r"[A-Za-z0-9_-]{11}", video_id):
        raise ValueError("Expected one YouTube video ID, not a playlist.")
    return video_id


def download_youtube(url, cache_root):
    video_id = youtube_id(url)
    folder = Path(cache_root) / video_id
    folder.mkdir(parents=True, exist_ok=True)
    manifest_path = folder / "source.json"
    media_path = folder / "source.mp4"
    if manifest_path.exists() and media_path.exists():
        manifest = json.loads(manifest_path.read_text())
        if sha256(media_path) != manifest["sha256"]:
            raise ValueError("Cached video changed; keep it for inspection instead of overwriting it.")
        return media_path, manifest

    def duration_filter(info, *, incomplete):
        if info.get("is_live") or (info.get("duration") or 0) > MAX_VIDEO_SECONDS:
            return "Notebook video limit: a completed video of at most 10 minutes."

    options = {
        "format": "bv[height<=720][ext=mp4]+ba[ext=m4a]/b[height<=720][ext=mp4]/b[height<=720]",
        "outtmpl": str(folder / "source.%(ext)s"), "merge_output_format": "mp4",
        "noplaylist": True, "quiet": True, "noprogress": True,
        "socket_timeout": 20, "retries": 1, "extractor_retries": 1,
        "max_filesize": 100 * 1024 * 1024, "match_filter": duration_filter,
        "js_runtimes": {"node": {}}, "overwrites": False,
    }
    with YoutubeDL(options) as downloader:
        # A prior download may already exist; fetch metadata without replacing it.
        info = downloader.extract_info(url, download=not media_path.exists())
    if not info or not media_path.is_file():
        raise ValueError("YouTube did not provide a downloadable video within the notebook limits.")
    manifest = {"id": video_id, "url": f"https://www.youtube.com/watch?v={video_id}",
                "title": info.get("title", video_id), "duration_seconds": info.get("duration"),
                "sha256": sha256(media_path), "download_height_limit": 720}
    manifest_path.write_text(json.dumps(manifest, indent=2))
    return media_path, manifest


def probe_video(path):
    if not shutil.which("ffmpeg") or not shutil.which("ffprobe"):
        raise RuntimeError("Install ffmpeg (which includes ffprobe) to process videos.")
    result = subprocess.run(
        ["ffprobe", "-v", "error", "-show_format", "-show_streams", "-of", "json", str(path)],
        check=True, capture_output=True, text=True, timeout=30)
    info = json.loads(result.stdout)
    if not any(stream["codec_type"] == "video" for stream in info["streams"]):
        raise ValueError("Standalone audio is not supported.")
    duration = float(info["format"]["duration"])
    if not math.isfinite(duration) or not 0 < duration <= MAX_VIDEO_SECONDS:
        raise ValueError("Notebook video limit: a positive duration of at most 10 minutes.")
    return duration, any(stream["codec_type"] == "audio" for stream in info["streams"])


def transcribe_video(path, folder, client, duration, source_hash):
    transcript_path = folder / f"speech-{SPEECH_MODEL}.json"
    if transcript_path.exists():
        transcript = json.loads(transcript_path.read_text())
        if transcript["source_sha256"] != source_hash:
            raise ValueError("The cached speech transcript belongs to a different video.")
        return {**transcript, "cache_hit": True}
    audio = folder / "speech.mp3"
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-i", str(path), "-vn", "-ac", "1",
         "-ar", "16000", "-b:a", "32k", str(audio)],
        check=True, capture_output=True, timeout=90)
    if audio.stat().st_size > 24 * 1024 * 1024:
        raise ValueError("Extracted video speech exceeds the transcription upload limit.")
    with audio.open("rb") as handle:
        response = client.audio.transcriptions.create(
            model=SPEECH_MODEL, file=handle, response_format="verbose_json",
            timestamp_granularities=["segment"], temperature=0)
    segments = [{"start": item.start, "end": item.end, "text": item.text.strip()}
                for item in response.segments or [] if item.text.strip()]
    if not segments:
        raise ValueError("Video contains audio, but transcription returned no speech; inspect it manually.")
    transcript = {"source_sha256": source_hash, "audio_sha256": sha256(audio),
                  "model": SPEECH_MODEL, "duration_seconds": duration, "segments": segments}
    transcript_path.write_text(json.dumps(transcript, indent=2))
    return {**transcript, "cache_hit": False}


def prepare_video(path, folder, client, frame_count=12):
    """Return original frame bytes and timestamped speech, with explicit coverage."""
    path, folder = Path(path), Path(folder)
    folder.mkdir(parents=True, exist_ok=True)
    duration, has_audio = probe_video(path)
    digest = sha256(path)
    count = min(frame_count, max(1, math.ceil(duration)))
    timestamps = [0.0] if count == 1 else [
        index * max(0, duration - 0.25) / (count - 1) for index in range(count)]
    frames = []
    for seconds in timestamps:
        frame = folder / f"{digest[:12]}-frame-{seconds:.3f}.jpg"
        if not frame.exists():
            subprocess.run(
                ["ffmpeg", "-v", "error", "-y", "-ss", str(seconds), "-i", str(path),
                 "-frames:v", "1", "-vf", "scale=1600:1600:force_original_aspect_ratio=decrease",
                 str(frame)], check=True, capture_output=True, timeout=45)
        frames.append({"seconds": seconds, "path": frame})
    speech = transcribe_video(path, folder, client, duration, digest) if has_audio else None
    return {"duration_seconds": duration, "frames": frames, "speech": speech,
            "sha256": digest, "has_audio": has_audio}
