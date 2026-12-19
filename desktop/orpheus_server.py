# Leaf Desktop — Local Orpheus 3B Server (llama.cpp primary + transformers fallback)
# Tuned for NVIDIA TITAN RTX 24GB (Turing sm_75)
import asyncio
import hashlib
import io
import json
import os
import re
import threading
import time
import urllib.error
import urllib.request
import wave
from collections import OrderedDict
from contextlib import asynccontextmanager
from typing import Optional

import numpy as np
import torch
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from pydantic import BaseModel, Field

# Newer PyTorch builds (e.g. on Python 3.14) removed torch.jit.script;
# SNAC uses it only as a decorator on its snake activation, which runs fine eagerly.
if hasattr(torch, "jit") and not hasattr(torch.jit, "script"):
    def _noop_jit_script(obj=None, *args, **kwargs):
        return obj if obj is not None else (lambda fn: fn)

    torch.jit.script = _noop_jit_script  # type: ignore[attr-defined]

from snac import SNAC

MODEL_ID = os.getenv("ORPHEUS_MODEL_ID", "canopylabs/orpheus-3b-0.1-ft")
GGUF_LABEL = os.getenv("ORPHEUS_GGUF_NAME", "Orpheus-3b-FT-Q8_0.gguf (llama.cpp)")
SNAC_MODEL_ID = os.getenv("SNAC_MODEL_ID", "hubertsiuzdak/snac_24khz")
LLAMA_SERVER_URL = os.getenv("LLAMA_SERVER_URL", "http://127.0.0.1:8080").rstrip("/")
# "llamacpp" (force/wait for llama-server), "transformers", or "auto"
ORPHEUS_BACKEND = os.getenv("ORPHEUS_BACKEND", "auto").strip().lower()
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
CUSTOM_TOKEN_RE = re.compile(r"<custom_token_(\d+)>")


class SynthesizeRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=2000)
    voice: str = Field(default="tara")
    temperature: float = Field(default=0.6, ge=0.1, le=1.2)
    top_p: float = Field(default=0.95, ge=0.1, le=1.0)
    repetition_penalty: float = Field(default=1.1, ge=1.0, le=1.5)


def _check_llama_server(timeout_s: float = 1.5) -> bool:
    try:
        with urllib.request.urlopen(f"{LLAMA_SERVER_URL}/health", timeout=timeout_s) as resp:
            if resp.status != 200:
                return False
            body = json.loads(resp.read().decode("utf-8", errors="replace"))
            status = str(body.get("status", "")).lower()
            return status in ("ok", "ready", "")
    except Exception:
        return False


def _parse_custom_tokens_from_text(text: str) -> list[int]:
    """Extract raw Orpheus audio codebook integers (offset removed) from <custom_token_N> text."""
    # Trim to between <custom_token_1> (start of speech) and <custom_token_2> (end of speech) if present
    start_marker = "<custom_token_1>"
    end_marker = "<custom_token_2>"
    if start_marker in text:
        text = text.split(start_marker, 1)[1]
    if end_marker in text:
        text = text.split(end_marker, 1)[0]

    code_list: list[int] = []
    for match in CUSTOM_TOKEN_RE.finditer(text):
        num = int(match.group(1))
        if num >= 10:
            code_list.append(num - 10)
    return code_list


def _parse_audio_codes_from_ids(token_ids: list[int]) -> list[int]:
    if START_OF_SPEECH in token_ids:
        token_ids = token_ids[token_ids.index(START_OF_SPEECH) + 1 :]
    if END_OF_SPEECH in token_ids:
        token_ids = token_ids[: token_ids.index(END_OF_SPEECH)]
    return [tok - AUDIO_TOKEN_OFFSET for tok in token_ids if tok >= AUDIO_TOKEN_OFFSET]


def _split_long_piece(piece: str, max_words: int, max_chars: int) -> list[str]:
    if len(piece.split()) <= max_words and len(piece) <= max_chars:
        return [piece]
    # Try clause boundaries first, then fall back to words
    clauses = [c.strip() for c in re.split(r"(?<=[,;:\u2014])\s+", piece) if c.strip()]
    out: list[str] = []
    cur = ""
    for clause in clauses:
        candidate = f"{cur} {clause}".strip() if cur else clause
        if cur and (len(candidate.split()) > max_words or len(candidate) > max_chars):
            out.append(cur)
            cur = clause
        else:
            cur = candidate
        if len(cur.split()) > max_words or len(cur) > max_chars:
            words = cur.split()
            buf: list[str] = []
            for w in words:
                trial = " ".join(buf + [w])
                if buf and (len(buf) >= max_words or len(trial) > max_chars):
                    out.append(" ".join(buf))
                    buf = [w]
                else:
                    buf.append(w)
            cur = " ".join(buf)
    if cur:
        out.append(cur)
    return out


def _split_text_for_orpheus(text: str, max_words: int = 35, max_chars: int = 220) -> list[str]:
    """Break long paragraphs into short sentence chunks so Orpheus never hits token limits."""
    normalized = " ".join(text.split()).strip()
    if not normalized:
        return []
    if len(normalized.split()) <= max_words and len(normalized) <= max_chars:
        return [normalized]

    raw_sentences = [
        s.strip()
        for s in re.split(
            r"(?:(?<=[.!?])|(?<=[.!?][\"'\u201d\u2019)\]]))\s+", normalized
        )
        if s.strip()
    ]
    pieces: list[str] = []
    for sentence in raw_sentences:
        pieces.extend(_split_long_piece(sentence, max_words, max_chars))

    # Group very short adjacent pieces so brief phrases stay naturally paced
    chunks: list[str] = []
    cur = ""
    for piece in pieces:
        candidate = f"{cur} {piece}".strip() if cur else piece
        if cur and (len(candidate.split()) > max_words or len(candidate) > max_chars):
            chunks.append(cur)
            cur = piece
        else:
            cur = candidate
    if cur:
        chunks.append(cur)
    return chunks or [normalized]


def _pcm16_chunks_to_wav(chunks: list[np.ndarray], pause_ms: int = 160) -> bytes:
    if not chunks:
        raise RuntimeError("Orpheus generated no audio chunks.")
    pause = np.zeros(int(SAMPLE_RATE * (pause_ms / 1000.0)), dtype=np.int16)
    stitched: list[np.ndarray] = []
    for idx, chunk in enumerate(chunks):
        if idx > 0 and pause.size > 0:
            stitched.append(pause)
        stitched.append(chunk)
    pcm16 = np.concatenate(stitched) if len(stitched) > 1 else stitched[0]

    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SAMPLE_RATE)
        wf.writeframes(pcm16.tobytes())
    return buf.getvalue()


class OrpheusEngine:
    def __init__(self) -> None:
        self.device = "cuda" if torch.cuda.is_available() else "cpu"
        # TITAN RTX (Turing sm_75) does not have native BF16 tensor cores;
        # float16 avoids slow emulation when using the transformers fallback.
        if self.device == "cuda":
            self.dtype = (
                torch.bfloat16
                if torch.cuda.is_bf16_supported()
                and torch.cuda.get_device_capability(0)[0] >= 8
                else torch.float16
            )
        else:
            self.dtype = torch.float32

        self.backend = "loading"
        self.tokenizer = None
        self.model = None
        self.snac: Optional[SNAC] = None
        self.lock = threading.Lock()
        self.cache: OrderedDict[str, bytes] = OrderedDict()
        self.ready = False
        self.gpu_name = (
            torch.cuda.get_device_name(0) if self.device == "cuda" else "CPU"
        )

    def _load_snac(self) -> None:
        print(f"[Orpheus] Loading SNAC 24kHz decoder ({SNAC_MODEL_ID}) on {self.gpu_name}...")
        self.snac = SNAC.from_pretrained(SNAC_MODEL_ID).eval().to(self.device)

    def _load_transformers_fallback(self) -> None:
        from transformers import AutoModelForCausalLM, AutoTokenizer

        print(f"[Orpheus] Loading {MODEL_ID} via transformers on {self.gpu_name} ({self.dtype})...")
        self.tokenizer = AutoTokenizer.from_pretrained(MODEL_ID)

        attn_impl = "sdpa" if self.device == "cuda" else "eager"
        try:
            self.model = AutoModelForCausalLM.from_pretrained(
                MODEL_ID,
                dtype=self.dtype,
                attn_implementation=attn_impl,
            ).to(self.device)
            print(f"[Orpheus] Loaded transformers with attention={attn_impl}")
        except Exception as exc:
            print(f"[Orpheus] attention={attn_impl} failed ({exc}); falling back to eager")
            self.model = AutoModelForCausalLM.from_pretrained(
                MODEL_ID,
                dtype=self.dtype,
                attn_implementation="eager",
            ).to(self.device)

        self.model.eval()
        self.backend = "transformers"

    def load(self) -> None:
        use_llamacpp = False
        if ORPHEUS_BACKEND == "llamacpp":
            print(f"[Orpheus] Waiting for llama.cpp server at {LLAMA_SERVER_URL}...")
            for _ in range(60):
                if _check_llama_server(timeout_s=1.0):
                    use_llamacpp = True
                    break
                time.sleep(1.0)
            if not use_llamacpp:
                print(
                    f"[Orpheus] llama.cpp not reachable at {LLAMA_SERVER_URL} yet; "
                    "will keep waiting for it on requests."
                )
            self.backend = "llama.cpp"
            self._load_snac()
            self.ready = True
            print(f"[Orpheus] Engine ready (llama.cpp -> {LLAMA_SERVER_URL}, SNAC on {self.gpu_name}).")
            return

        if ORPHEUS_BACKEND == "auto" and _check_llama_server(timeout_s=1.5):
            use_llamacpp = True

        if use_llamacpp:
            self.backend = "llama.cpp"
            self._load_snac()
            self.ready = True
            print(f"[Orpheus] Engine ready (llama.cpp -> {LLAMA_SERVER_URL}, SNAC on {self.gpu_name}).")
        else:
            self._load_transformers_fallback()
            self._load_snac()
            self.ready = True
            print(f"[Orpheus] Engine ready (transformers fallback on {self.gpu_name}).")

    def _decode_code_list_to_pcm16(self, code_list: list[int]) -> np.ndarray:
        assert self.snac is not None
        trimmed_len = (len(code_list) // 7) * 7
        if trimmed_len < 7:
            raise RuntimeError("Orpheus generated too few audio tokens for this sentence.")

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

        codes = [
            torch.tensor([layer_1], dtype=torch.long, device=self.device).clamp(0, 4095),
            torch.tensor([layer_2], dtype=torch.long, device=self.device).clamp(0, 4095),
            torch.tensor([layer_3], dtype=torch.long, device=self.device).clamp(0, 4095),
        ]

        with torch.inference_mode():
            audio_hat = self.snac.decode(codes)

        waveform = audio_hat.detach().squeeze().float().cpu().numpy()
        waveform = np.clip(waveform, -1.0, 1.0)
        return (waveform * 32767.0).astype(np.int16)

    def _synthesize_llamacpp_chunk(
        self,
        text: str,
        voice: str,
        temperature: float,
        top_p: float,
        repetition_penalty: float,
    ) -> tuple[np.ndarray, int]:
        word_count = max(1, len(text.split()))
        # Generous per-chunk headroom (~52 tok/word vs ~27 tok/word typical speech)
        max_new_tokens = min(2048, max(280, word_count * 52))
        prompt = f"<|audio|>{voice}: {text}<|eot_id|>"

        payload = json.dumps(
            {
                "prompt": prompt,
                "n_predict": max_new_tokens,
                "temperature": temperature,
                "top_p": top_p,
                "repeat_penalty": repetition_penalty,
                "stop": ["<custom_token_2>", "<|eot_id|>"],
                "stream": False,
                "cache_prompt": True,
                "return_tokens": True,
            }
        ).encode("utf-8")

        req = urllib.request.Request(
            f"{LLAMA_SERVER_URL}/completion",
            data=payload,
            headers={"Content-Type": "application/json"},
            method="POST",
        )

        try:
            with urllib.request.urlopen(req, timeout=120) as resp:
                data = json.loads(resp.read().decode("utf-8"))
        except urllib.error.URLError as exc:
            raise RuntimeError(
                f"llama.cpp server is not reachable at {LLAMA_SERVER_URL}: {exc}"
            ) from exc

        if data.get("stopped_limit"):
            print(f"[Orpheus/llama.cpp] Warning: chunk hit n_predict={max_new_tokens}")

        content = str(data.get("content", ""))
        code_list = _parse_custom_tokens_from_text(content)

        # Fallback to raw integer token IDs if llama-server hid special token strings
        if len(code_list) < 7 and isinstance(data.get("tokens"), list):
            raw_ids = [int(t) for t in data["tokens"]]
            code_list = _parse_audio_codes_from_ids(raw_ids)

        pcm16 = self._decode_code_list_to_pcm16(code_list)
        return pcm16, len(code_list)

    def _synthesize_llamacpp(
        self,
        text: str,
        voice: str,
        temperature: float,
        top_p: float,
        repetition_penalty: float,
    ) -> tuple[bytes, int, int, float]:
        chunks = _split_text_for_orpheus(text)
        t0 = time.perf_counter()
        pcm_parts: list[np.ndarray] = []
        total_tokens = 0
        for chunk in chunks:
            pcm16, n_tok = self._synthesize_llamacpp_chunk(
                chunk, voice, temperature, top_p, repetition_penalty
            )
            pcm_parts.append(pcm16)
            total_tokens += n_tok
        elapsed = time.perf_counter() - t0
        wav_bytes = _pcm16_chunks_to_wav(pcm_parts, pause_ms=160)
        return wav_bytes, len(chunks), total_tokens, elapsed

    def _synthesize_transformers_chunk(
        self,
        text: str,
        voice: str,
        temperature: float,
        top_p: float,
        repetition_penalty: float,
    ) -> tuple[np.ndarray, int]:
        assert self.tokenizer is not None and self.model is not None
        prompt = f"{voice}: {text}"
        text_ids = self.tokenizer(prompt, return_tensors="pt").input_ids.tolist()[0]
        full_ids = [START_OF_HUMAN] + text_ids + [END_OF_TEXT, END_OF_HUMAN]
        input_ids = torch.tensor([full_ids], dtype=torch.long, device=self.device)
        attention_mask = torch.ones_like(input_ids)

        word_count = max(1, len(text.split()))
        max_new_tokens = min(2048, max(280, word_count * 52))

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
        code_list = _parse_audio_codes_from_ids(output_ids)
        pcm16 = self._decode_code_list_to_pcm16(code_list)
        return pcm16, len(code_list)

    def _synthesize_transformers(
        self,
        text: str,
        voice: str,
        temperature: float,
        top_p: float,
        repetition_penalty: float,
    ) -> tuple[bytes, int, int, float]:
        chunks = _split_text_for_orpheus(text)
        t0 = time.perf_counter()
        pcm_parts: list[np.ndarray] = []
        total_tokens = 0
        for chunk in chunks:
            pcm16, n_tok = self._synthesize_transformers_chunk(
                chunk, voice, temperature, top_p, repetition_penalty
            )
            pcm_parts.append(pcm16)
            total_tokens += n_tok
        elapsed = time.perf_counter() - t0
        wav_bytes = _pcm16_chunks_to_wav(pcm_parts, pause_ms=160)
        return wav_bytes, len(chunks), total_tokens, elapsed

    def synthesize(
        self,
        text: str,
        voice: str,
        temperature: float,
        top_p: float,
        repetition_penalty: float,
    ) -> bytes:
        if not self.ready or self.snac is None:
            raise RuntimeError("Orpheus engine is still loading.")

        cache_key = hashlib.sha256(
            f"{self.backend}:{voice}:{temperature:.2f}:{top_p:.2f}:{text}".encode("utf-8")
        ).hexdigest()

        with self.lock:
            if cache_key in self.cache:
                self.cache.move_to_end(cache_key)
                return self.cache[cache_key]

            if self.backend == "llama.cpp":
                wav_bytes, n_chunks, n_tok, elapsed = self._synthesize_llamacpp(
                    text, voice, temperature, top_p, repetition_penalty
                )
            else:
                wav_bytes, n_chunks, n_tok, elapsed = self._synthesize_transformers(
                    text, voice, temperature, top_p, repetition_penalty
                )

            audio_sec = max(0.01, (len(wav_bytes) - 44) / (SAMPLE_RATE * 2))
            tok_per_sec = n_tok / max(0.01, elapsed)
            print(
                f"[Orpheus/{self.backend}] {n_chunks} chunk(s), {n_tok} tok in {elapsed:.1f}s "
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

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://tauri.localhost",
        "https://tauri.localhost",
        "tauri://localhost",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:1420",
        "http://127.0.0.1:1420",
    ],
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type"],
)


@app.get("/health")
def health():
    llama_online = _check_llama_server(timeout_s=0.8) if engine.backend == "llama.cpp" else True
    is_ready = engine.ready and llama_online
    vram_gb = None
    if torch.cuda.is_available():
        props = torch.cuda.get_device_properties(0)
        vram_gb = round(props.total_memory / (1024**3), 1)
    return {
        "status": "ok" if is_ready else "loading",
        "backend": engine.backend,
        "model": GGUF_LABEL if engine.backend == "llama.cpp" else MODEL_ID,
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
