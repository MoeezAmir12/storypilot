"""Kokoro text-to-speech, run locally. One call writes one voiceover stem.

Usage:
  pip install kokoro-onnx soundfile numpy
  python tts-kokoro.py --text "The agent approves the refund." --out line-01.wav [--voice af_heart] [--speed 1.0]

Prints JSON: outputPath, sampleRate, durationSeconds, speechOnsetSeconds (first sample above -40 dBFS),
speechEndSeconds. Kokoro returns no word timings; use the onset to place the stem on its planned frame.
Model files (kokoro-v1.0.onnx and voices-v1.0.bin, from the kokoro-onnx releases on GitHub) are looked for in
~/.cache/kokoro, or in the folder KOKORO_HOME names; override with --model / --voices.
"""
import argparse
import json
import os
import sys

import numpy as np
import soundfile as sf
import kokoro_onnx

CACHE = os.environ.get("KOKORO_HOME") or os.path.join(os.path.expanduser("~"), ".cache", "kokoro")

parser = argparse.ArgumentParser()
parser.add_argument("--text")
parser.add_argument("--text-file")
parser.add_argument("--out", required=True)
parser.add_argument("--voice", default="af_heart")
parser.add_argument("--speed", type=float, default=1.0)
parser.add_argument("--model", default=os.path.join(CACHE, "kokoro-v1.0.onnx"))
parser.add_argument("--voices", default=os.path.join(CACHE, "voices-v1.0.bin"))
args = parser.parse_args()

text = args.text
if args.text_file:
    with open(args.text_file, encoding="utf-8") as handle:
        text = handle.read().strip()
if not text:
    sys.exit("No text given (--text or --text-file).")
for path in (args.model, args.voices):
    if not os.path.exists(path):
        sys.exit(f"Kokoro model file not found: {path}")

model = kokoro_onnx.Kokoro(args.model, args.voices)
samples, rate = model.create(text, voice=args.voice, speed=args.speed)
samples = np.asarray(samples, dtype=np.float32)
sf.write(args.out, samples, rate)

level = np.abs(samples)
above = np.nonzero(level > 0.01)[0]  # -40 dBFS
onset = float(above[0]) / rate if above.size else 0.0
end = float(above[-1]) / rate if above.size else 0.0
print(json.dumps({
    "outputPath": args.out,
    "sampleRate": rate,
    "durationSeconds": round(len(samples) / rate, 3),
    "speechOnsetSeconds": round(onset, 3),
    "speechEndSeconds": round(end, 3),
}))
