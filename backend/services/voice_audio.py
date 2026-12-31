"""Decode bounded voice clips into a fresh, metadata-free WAV."""

from io import BytesIO
from time import monotonic
import wave

import av
from fastapi import HTTPException
import numpy as np

from config import MAX_AUDIO_BYTES

SAMPLE_RATE = 16_000
MAX_SAMPLES = 30 * SAMPLE_RATE
MIN_SAMPLES = SAMPLE_RATE * 3 // 10


def normalize_voice_audio(data):
    if len(data) > MAX_AUDIO_BYTES:
        raise HTTPException(413, "Recording exceeds 2 MiB.")
    if not data:
        raise HTTPException(400, "Recording is empty.")

    if data[4:8] == b"ftyp":
        container_format, allowed_codecs = "mov", {"aac"}
    elif data[:4] == b"RIFF" and data[8:12] == b"WAVE":
        container_format, allowed_codecs = "wav", {"pcm_s16le"}
    else:
        raise HTTPException(415, "Use an AAC M4A or 16-bit PCM WAV recording.")

    deadline = monotonic() + 5
    sample_count = 0
    has_signal = False
    resampler = av.AudioResampler(format="s16", layout="mono", rate=SAMPLE_RATE)
    output = BytesIO()

    def write_frame(frame, wav):
        nonlocal sample_count, has_signal
        sample_count += frame.samples
        if sample_count > MAX_SAMPLES:
            raise HTTPException(422, "Recording exceeds 30 seconds.")
        samples = frame.to_ndarray()
        has_signal = has_signal or bool(np.any((samples > 64) | (samples < -64)))
        wav.writeframesraw(samples.astype("<i2", copy=False).tobytes())

    try:
        with (
            av.open(BytesIO(data), format=container_format, options={
                "enable_drefs": "0", "use_absolute_path": "0", "protocol_whitelist": "pipe",
            }) as container,
            wave.open(output, "wb") as wav,
        ):
            if len(container.streams) != 1 or len(container.streams.audio) != 1:
                raise HTTPException(415, "Recording must contain one audio track.")
            stream = container.streams.audio[0]
            codec = stream.codec_context
            if codec.name not in allowed_codecs or codec.channels not in (1, 2) or not 8_000 <= codec.sample_rate <= 48_000:
                raise HTTPException(415, "Recording codec, channels, or sample rate is unsupported.")
            codec.thread_count = 1
            wav.setparams((1, 2, SAMPLE_RATE, 0, "NONE", "not compressed"))
            for packet in container.demux(stream):
                if monotonic() >= deadline:
                    raise HTTPException(422, "Recording could not be decoded in time.")
                for frame in packet.decode():
                    for converted in resampler.resample(frame):
                        write_frame(converted, wav)
            for converted in resampler.resample(None):
                write_frame(converted, wav)
    except (av.error.FFmpegError, ValueError, EOFError, OverflowError):
        raise HTTPException(400, "Recording could not be decoded.") from None

    if sample_count < MIN_SAMPLES or not has_signal:
        raise HTTPException(422, "No usable sound detected. Record the question again.")
    return output.getvalue()
