"""Shared frame/sample clock. Positions in the shot and score files are quarter notes."""

FPS = 60
RATE = 48_000
BPM = 128
BEAT = 60 / BPM
LENGTH = 96 * BEAT
FRAMES = int(LENGTH * FPS)
ALIGN = 80
HOLD = 43.0
STILLS = {"01-cut": 1.30, "02-still": 20.45, "03-register": 38.65}
