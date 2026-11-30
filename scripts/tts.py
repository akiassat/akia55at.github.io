"""Voiceover for the daily Shorts.
stdin: JSON {"model": path, "voices": path?, "voice": name?, "out": dir, "cues": [{"id": "c0", "text": "..."}]}
stdout: JSON {"c0": seconds, ...}.

Engines (picked from the model file):
- Kokoro (kokoro-v1.0.onnx + voices-v1.0.bin, Apache-2.0): natural, human-sounding narration.
  Ali asked for a far less robotic voice on 2026-11-30, so this is the default in the workflows.
- Piper (*.onnx with a .onnx.json next to it): the older, more robotic fallback.
Exits non-zero if the engine or model is missing, and build-shorts.mjs then renders a silent video."""
import json, sys, wave, os

req = json.load(sys.stdin)
os.makedirs(req["out"], exist_ok=True)
durs = {}

if req.get("voices"):
    import numpy as np
    import soundfile as sf
    from kokoro_onnx import Kokoro
    kokoro = Kokoro(req["model"], req["voices"])
    # A blend of two warm American voices reads less "assistant-like" than either alone.
    name = req.get("voice") or "af_heart"
    style = name
    if "," in name:
        a, b = name.split(",", 1)
        style = np.add(kokoro.get_voice_style(a) * 0.6, kokoro.get_voice_style(b) * 0.4)
    speed = float(req.get("speed", 1.02))
    for cue in req["cues"]:
        samples, rate = kokoro.create(cue["text"], voice=style, speed=speed, lang="en-us")
        # Trim leading/trailing silence so lines land right on their scene.
        loud = np.where(np.abs(samples) > 0.01)[0]
        if len(loud):
            samples = samples[max(0, loud[0] - int(rate * 0.03)): loud[-1] + int(rate * 0.08)]
        path = os.path.join(req["out"], cue["id"] + ".wav")
        sf.write(path, samples, rate)
        durs[cue["id"]] = len(samples) / float(rate)
else:
    from piper import PiperVoice, SynthesisConfig
    voice = PiperVoice.load(req["model"])
    cfg = SynthesisConfig(length_scale=float(req.get("length_scale", 0.92)))
    for cue in req["cues"]:
        path = os.path.join(req["out"], cue["id"] + ".wav")
        with wave.open(path, "wb") as wf:
            voice.synthesize_wav(cue["text"], wf, syn_config=cfg)
        with wave.open(path, "rb") as wf:
            durs[cue["id"]] = wf.getnframes() / float(wf.getframerate())

print(json.dumps(durs))
