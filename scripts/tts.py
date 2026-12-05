"""Voiceover for the daily Shorts.
stdin: JSON {"model": path, "voices": path?, "voice": name?, "out": dir, "cues": [{"id": "c0", "text": "..."}]}
stdout: JSON {"c0": seconds, ...}.

Engines: Chatterbox when "engine" is "chatterbox" (free, most natural open-source voice; the owner 2026-11-30 "stay free"),
ElevenLabs when "eleven_key" is given (ELEVENLABS_API_KEY), else (picked from the model file):
- Kokoro (kokoro-v1.0.onnx + voices-v1.0.bin, Apache-2.0): natural, human-sounding narration.
  the owner asked for a far less robotic voice on 2026-11-30, so this is the default in the workflows.
- Piper (*.onnx with a .onnx.json next to it): the older, more robotic fallback.
Exits non-zero if the engine or model is missing, and build-shorts.mjs then renders a silent video."""
import json, sys, wave, os

req = json.load(sys.stdin)
os.makedirs(req["out"], exist_ok=True)
durs = {}

if req.get("engine") == "chatterbox":
    # Chatterbox (Resemble AI, MIT license): open-source voice that rates close to ElevenLabs in blind tests.
    # Runs on the CPU in GitHub Actions; slower than Kokoro, so build-shorts falls back to Kokoro if it fails.
    import torch, torchaudio as ta
    from chatterbox.tts import ChatterboxTTS
    torch.set_num_threads(max(1, os.cpu_count() or 1))
    model = ChatterboxTTS.from_pretrained(device="cpu")
    torch.manual_seed(int(req.get("seed", 7)))
    for cue in req["cues"]:
        wav = model.generate(cue["text"], exaggeration=float(req.get("exaggeration", 0.55)), cfg_weight=float(req.get("cfg", 0.45)), temperature=0.7)
        x = wav.squeeze(0)
        loud = (x.abs() > 0.01).nonzero()
        if len(loud):
            x = x[max(0, int(loud[0]) - int(model.sr * 0.03)): int(loud[-1]) + int(model.sr * 0.08)]
        path = os.path.join(req["out"], cue["id"] + ".wav")
        ta.save(path, x.unsqueeze(0), model.sr)
        durs[cue["id"]] = x.shape[0] / float(model.sr)
elif req.get("eleven_key"):
    # ElevenLabs (paid, most natural). One request per line; mp3 converted to wav for exact timing.
    import urllib.request, subprocess
    vid = req.get("voice") or "21m00Tcm4TlvDq8ikWAM"
    prev = ""
    for cue in req["cues"]:
        body = json.dumps({"text": cue["text"], "model_id": req.get("eleven_model", "eleven_multilingual_v2"),
                           "previous_text": prev,
                           "voice_settings": {"stability": 0.4, "similarity_boost": 0.8, "style": 0.35, "use_speaker_boost": True}}).encode()
        r = urllib.request.Request(f"https://api.elevenlabs.io/v1/text-to-speech/{vid}?output_format=mp3_44100_128", data=body,
                                   headers={"xi-api-key": req["eleven_key"], "Content-Type": "application/json", "Accept": "audio/mpeg"})
        mp3 = os.path.join(req["out"], cue["id"] + ".mp3")
        with urllib.request.urlopen(r, timeout=60) as resp, open(mp3, "wb") as f:
            f.write(resp.read())
        path = os.path.join(req["out"], cue["id"] + ".wav")
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", mp3, "-af", "silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse", path], check=True)
        with wave.open(path, "rb") as wf:
            durs[cue["id"]] = wf.getnframes() / float(wf.getframerate())
        prev = (prev + " " + cue["text"])[-400:]
elif req.get("voices"):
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
