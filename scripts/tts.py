"""Voiceover for the daily Shorts with Piper (free, offline neural TTS).
stdin: JSON {"model": path, "out": dir, "cues": [{"id": "c0", "text": "..."}]}
stdout: JSON {"c0": seconds, ...}. Exits non-zero if Piper or the voice model is missing,
and build-shorts.mjs then renders a silent video as before."""
import json, sys, wave, os
from piper import PiperVoice, SynthesisConfig

req = json.load(sys.stdin)
voice = PiperVoice.load(req["model"])
cfg = SynthesisConfig(length_scale=float(req.get("length_scale", 0.92)))
os.makedirs(req["out"], exist_ok=True)
durs = {}
for cue in req["cues"]:
    path = os.path.join(req["out"], cue["id"] + ".wav")
    with wave.open(path, "wb") as wf:
        voice.synthesize_wav(cue["text"], wf, syn_config=cfg)
    with wave.open(path, "rb") as wf:
        durs[cue["id"]] = wf.getnframes() / float(wf.getframerate())
print(json.dumps(durs))
