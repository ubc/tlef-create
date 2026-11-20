// Pure observations only. Native keyboard seek size is browser-controlled.
// Do not infer a universal one-second increment from ArrowRight.
export function isPausedForwardKeyboardSeek(before, after) {
  return !!before && !!after && before.paused === true && after.paused === true
    && [before.currentTime, before.duration, after.currentTime, after.duration].every(Number.isFinite)
    && before.duration > 0 && before.duration === after.duration
    && before.currentTime >= 0 && before.currentTime < before.duration
    && after.currentTime > before.currentTime && after.currentTime <= before.duration;
}
