"""Shared frame/sample clock. Positions in the shot and score files are quarter notes."""

FPS = 60
RATE = 48_000
BPM = 128
BEAT = 60 / BPM
RIBBON_NOTES = tuple(8.25 + 0.75 * i for i in range(18))
LANDINGS = RIBBON_NOTES[-8:]
WIND_NOTES = (74, 81, 77, 69) * 2
WIND_ATTACK = 0.125
LENGTH = 96 * BEAT
FRAMES = int(LENGTH * FPS)
ALIGN = 80
HOLD = 43.0
STILLS = {"01-cut": 1.30, "02-still": 20.45, "03-register": 38.65}
