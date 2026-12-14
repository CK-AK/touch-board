export const Band = Object.freeze({
    KEYBOARD: 0.6,
    BAR: 44,
    PAD_RATIO: 0.18,
    PAD_MIN: 112,
    PAD_MAX: 280,
    PAD_FLOOR: 72,
    PAD_WIDTH: 0.72,
    PAD_HEIGHT: 0.72,
});

function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
}

export function fullscreenBands(width, height) {
    const safeWidth = Math.max(0, Math.round(width));
    const safeHeight = Math.max(0, Math.round(height));
    const bar = Math.min(Band.BAR, Math.round(safeHeight * 0.08));
    const body = Math.max(0, safeHeight - bar);
    const keyboard = Math.round(body * Band.KEYBOARD);
    const palm = Math.max(0, body - keyboard);
    return {
        bar,
        keyboard,
        palm,
        padWidth: Math.round(safeWidth * Band.PAD_WIDTH),
        padHeight: Math.max(0, Math.round(palm * Band.PAD_HEIGHT)),
    };
}

export function normalTouchpadHeight({monitorHeight, keyboardHeight, availableHeight}) {
    const desired = clamp(Math.round(monitorHeight * Band.PAD_RATIO), Band.PAD_MIN, Band.PAD_MAX);
    const room = availableHeight - keyboardHeight;
    if (room >= desired)
        return desired;
    if (room >= Band.PAD_FLOOR)
        return room;
    return 0;
}
