"""Synthetic regressions: independent system track, mute/gain, and delayed host-clock audio."""
import math
from pathlib import Path
import struct
import subprocess
import sys
import tempfile
import unittest
import wave

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "engine"))
from audio_fx import build_mixed_audio
from media_probe import find_bin


class RecordingAudioTests(unittest.TestCase):
    def test_system_only_mute_gain_and_delay(self):
        with tempfile.TemporaryDirectory() as tmp:
            d = Path(tmp)
            src = d / "sys.m4a"
            subprocess.run([find_bin("ffmpeg"), "-v", "error", "-y", "-f", "lavfi", "-i",
                            "sine=frequency=900:sample_rate=48000:duration=1", "-af", "asetpts=PTS+0.5/TB",
                            "-c:a", "aac", str(src)], check=True)
            clip = {"sysAudioUrl": str(src), "sourceStartMs": 0, "sourceEndMs": 1800, "outputStartMs": 0}
            levels = []
            for name, cfg in [("full", {}), ("half", {"masterGain": 0.5}), ("muted", {"systemMuted": True})]:
                out = d / f"{name}.wav"
                self.assertTrue(build_mixed_audio([clip], cfg, 1800, str(out), lambda p: p), name)
                with wave.open(str(out)) as w:
                    samples = struct.unpack("<" + "h" * (w.getnframes() * w.getnchannels()), w.readframes(w.getnframes()))
                    channels = w.getnchannels()
                rms = lambda xs: math.sqrt(sum(x * x for x in xs) / max(1, len(xs)))
                levels.append(rms(samples))
                if name == "full":
                    self.assertLess(rms(samples[:int(0.35 * 48000) * channels]), 5, "leading host-clock offset must stay silent")
                    self.assertGreater(rms(samples[int(0.65 * 48000) * channels:int(0.95 * 48000) * channels]), 100)
            self.assertAlmostEqual(levels[1] / levels[0], 0.5, delta=0.02)
            self.assertLess(levels[2], 1)


if __name__ == "__main__":
    unittest.main()
