# Leaf Desktop — Local Orpheus 3B Server (tuned for NVIDIA TITAN RTX 24GB)
import asyncio
import hashlib
import io
import os
import threading
import time
import wave
from collections import OrderedDict
from contextlib import asynccontextmanager
from typing import Optional

import numpy as np
import torch
from fastapi import FastAPI, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel, Field

# Newer PyTorch builds (e.g. on Python 3.14) removed torch.jit.script;
# SNAC uses it only as a decorator on its snake activation, which runs fine eagerly.
if hasattr(torch, "jit") and not hasattr(torch.jit, "script"):
    def _noop_jit_script(obj=None, *args, **kwargs):
        return obj if obj is not None else (lambda fn: fn)

    torch.jit.script = _noop_jit_script  # type: ignore[attr-defined]

from snac import SNAC
from transformers import AutoModelForCausalLM, AutoTokenizer

MODEL_ID = os.getenv("ORPHEUS_MODEL_ID", "canopylabs/orpheus-3b-0.1-ft")
SNAC_MODEL_ID = os.getenv("SNAC_MODEL_ID", "hubertsiuzdak/snac_24khz")
MAX_CACHE_ENTRIES = 160
SAMPLE_RATE = 24000

OFFICIAL_VOICES = ("tara", "leah", "jess", "leo", "dan", "mia", "zac", "zoe")

# Orpheus Llama-3 special token IDs
START_OF_HUMAN = 128259
END_OF_TEXT = 128009
END_OF_HUMAN = 128260
START_OF_SPEECH = 128257
END_OF_SPEECH = 128258
AUDIO_TOKEN_OFFSET = 128266


class SynthesizeRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=2000)
    voice: str = Field(default="tara")
    temperature: float = Field(default=0.6, ge=0.1, le=1.2)
    top_p: float = Field(default=0.95, ge=0.1, le=1.0)
    repetition_penalty: float = Field(default=1.1, ge=1.0, le=1.5)


class OrpheusEngine:
    def __init__(self) -> None:
        self.device = "cuda" if torch.cuda.is_available() else "cpu"
        # TITAN RTX (Turing sm_75) does not have native BF16 tensor cores;
        # float16 avoids slow emulation and FlashAttention compatibility issues.
        if self.device == "cuda":
            self.dtype = (
                torch.bfloat16
                if torch.cuda.is_bf16_supported()
                and torch.cuda.get_device_capability(0)[0] >= 8
                else torch.float16
            )
        else:
            self.dtype = torch.float32

        self.tokenizer: Optional[AutoTokenizer] = None
        self.model: Optional[AutoModelForCausalLM] = None
        self.snac: Optional[SNAC] = None
        self.lock = threading.Lock()
        self.cache: OrderedDict[str, bytes] = OrderedDict()
        self.ready = False
        self.gpu_name = (
            torch.cuda.get_device_name(0) if self.device == "cuda" else "CPU"
        )

    def load(self) -> None:
        print(f"[Orpheus] Loading {MODEL_ID} on {self.gpu_name} ({self.dtype})...")
        self.tokenizer = AutoTokenizer.from_pretrained(MODEL_ID)

        # sdpa works cleanly on Turing (TITAN RTX) with float16; fall back to eager if needed
        attn_impl = "sdpa" if self.device == "cuda" else "eager"
        try:
            self.model = AutoModelForCausalLM.from_pretrained(
                MODEL_ID,
                dtype=self.dtype,
                attn_implementation=attn_impl,
            ).to(self.device)
            print(f"[Orpheus] Loaded with attention={attn_impl}")
        except Exception as exc:
            print(f"[Orpheus] attention={attn_impl} failed ({exc}); falling back to eager")
            self.model = AutoModelForCausalLM.from_pretrained(
                MODEL_ID,
                dtype=self.dtype,
                attn_implementation="eager",
            ).to(self.device)

        self.model.eval()

        print(f"[Orpheus] Loading SNAC 24kHz decoder ({SNAC_MODEL_ID})...")
        self.snac = SNAC.from_pretrained(SNAC_MODEL_ID).eval().to(self.device)
        self.ready = True
        print("[Orpheus] Engine ready on 24kHz WAV pipeline.")

    def _build_prompt_ids(self, voice: str, text: str) -> torch.Tensor:
        assert self.tokenizer is not None
        prompt = f"{voice}: {text}"
        text_ids = self.tokenizer(prompt, return_tensors="pt").input_ids.tolist()[0]
        full_ids = [START_OF_HUMAN] + text_ids + [END_OF_TEXT, END_OF_HUMAN]
        return torch.tensor([full_ids], dtype=torch.long, device=self.device)

    def _decode_snac_tokens(self, raw_audio_tokens: list[int]) -> bytes:
        assert self.snac is not None
        # Keep complete 7-token hierarchical frames only
        trimmed_len = (len(raw_audio_tokens) // 7) * 7
        if trimmed_len < 7:
            raise RuntimeError("Orpheus generated too few audio tokens for this sentence.")

        code_list = [tok - AUDIO_TOKEN_OFFSET for tok in raw_audio_tokens[:trimmed_len]]
        num_frames = trimmed_len // 7

        layer_1: list[int] = []
        layer_2: list[int] = []
        layer_3: list[int] = []

        for i in range(num_frames):
            base = 7 * i
            layer_1.append(code_list[base])
            layer_2.append(code_list[base + 1] - 4096)
            layer_3.append(code_list[base + 2] - (2 * 4096))
            layer_3.append(code_list[base + 3] - (3 * 4096))
            layer_2.append(code_list[base + 4] - (4 * 4096))
            layer_3.append(code_list[base + 5] - (5 * 4096))
            layer_3.append(code_list[base + 6] - (6 * 4096))

        # Guard against out-of-range codebook values
        codes = [
            torch.tensor([layer_1], dtype=torch.long, device=self.device).clamp(0, 4095),
            torch.tensor([layer_2], dtype=torch.long, device=self.device).clamp(0, 4095),
            torch.tensor([layer_3], dtype=torch.long, device=self.device).clamp(0, 4095),
        ]

        with torch.inference_mode():
            audio_hat = self.snac.decode(codes)

        waveform = audio_hat.detach().squeeze().float().cpu().numpy()
        waveform = np.clip(waveform, -1.0, 1.0)
        pcm16 = (waveform * 32767.0).astype(np.int16)

        buf = io.BytesIO()
        with wave.open(buf, "wb") as wf:
            wf.setnchannels(1)
            wf.setsampwidth(2)
            wf.setframerate(SAMPLE_RATE)
            wf.writeframes(pcm16.tobytes())
        return buf.getvalue()

    def synthesize(
        self,
        text: str,
        voice: str,
        temperature: float,
        top_p: float,
        repetition_penalty: float,
    ) -> bytes:
        if not self.ready or self.model is None:
            raise RuntimeError("Orpheus engine is still loading.")

        cache_key = hashlib.sha256(
            f"{voice}:{temperature:.2f}:{top_p:.2f}:{text}".encode("utf-8")
        ).hexdigest()

        with self.lock:
            if cache_key in self.cache:
                self.cache.move_to_end(cache_key)
                return self.cache[cache_key]

            input_ids = self._build_prompt_ids(voice, text)
            attention_mask = torch.ones_like(input_ids)
            # Orpheus emits ~82 tokens/sec of audio (~27 tokens/word at ~3 words/sec);
            # 42 tokens/word leaves headroom while preventing long runaway hangs.
            word_count = max(1, len(text.split()))
            max_new_tokens = min(1400, max(210, word_count * 42))

            t0 = time.perf_counter()
            with torch.inference_mode():
                generated = self.model.generate(
                    input_ids=input_ids,
                    attention_mask=attention_mask,
                    max_new_tokens=max_new_tokens,
                    do_sample=True,
                    temperature=temperature,
                    top_p=top_p,
                    repetition_penalty=repetition_penalty,
                    eos_token_id=END_OF_SPEECH,
                    pad_token_id=END_OF_TEXT,
                    use_cache=True,
                )

            output_ids = generated[0][input_ids.shape[1] :].tolist()
            elapsed = time.perf_counter() - t0

            # Extract tokens between START_OF_SPEECH (if emitted) and END_OF_SPEECH
            if START_OF_SPEECH in output_ids:
                start_idx = output_ids.index(START_OF_SPEECH) + 1
                output_ids = output_ids[start_idx:]
            if END_OF_SPEECH in output_ids:
                end_idx = output_ids.index(END_OF_SPEECH)
                output_ids = output_ids[:end_idx]

            audio_tokens = [tok for tok in output_ids if tok >= AUDIO_TOKEN_OFFSET]
            wav_bytes = self._decode_snac_tokens(audio_tokens)
            audio_sec = max(0.01, (len(wav_bytes) - 44) / (SAMPLE_RATE * 2))
            tok_per_sec = len(output_ids) / max(0.01, elapsed)
            print(
                f"[Orpheus] {len(output_ids)} tok in {elapsed:.1f}s "
                f"({tok_per_sec:.0f} tok/s) -> {audio_sec:.1f}s audio "
                f"({audio_sec / max(0.01, elapsed):.2f}x RT)"
            )

            self.cache[cache_key] = wav_bytes
            if len(self.cache) > MAX_CACHE_ENTRIES:
                self.cache.popitem(last=False)

            return wav_bytes


engine = OrpheusEngine()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    await asyncio.to_thread(engine.load)
    yield


app = FastAPI(title="Leaf Local Orpheus TTS", lifespan=lifespan)


@app.get("/health")
def health():
    vram_gb = None
    if torch.cuda.is_available():
        props = torch.cuda.get_device_properties(0)
        vram_gb = round(props.total_memory / (1024**3), 1)
    return {
        "status": "ok" if engine.ready else "loading",
        "model": MODEL_ID,
        "device": engine.gpu_name,
        "dtype": str(engine.dtype),
        "vram_gb": vram_gb,
        "voices": list(OFFICIAL_VOICES),
    }


@app.post("/tts")
async def tts(req: SynthesizeRequest):
    voice = req.voice.strip().lower()
    if voice not in OFFICIAL_VOICES:
        raise HTTPException(
            status_code=400,
            detail=f"Unknown Orpheus voice '{voice}'. Allowed: {', '.join(OFFICIAL_VOICES)}",
        )

    clean_text = " ".join(req.text.split()).strip()
    if not clean_text:
        raise HTTPException(status_code=400, detail="Text cannot be empty.")

    try:
        wav_bytes = await asyncio.to_thread(
            engine.synthesize,
            clean_text,
            voice,
            req.temperature,
            req.top_p,
            req.repetition_penalty,
        )
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc

    return Response(
        content=wav_bytes,
        media_type="audio/wav",
        headers={"Cache-Control": "private, max-age=3600"},
    )
