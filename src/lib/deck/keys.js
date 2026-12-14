export const DeckKey = Object.freeze({
    TOUCHPAD: 'touchpad-enabled',
    DECK: 'desktop-deck-enabled',
    SENSITIVITY: 'touchpad-sensitivity',
    MONITOR: 'desktop-deck-monitor',
    REQUEST: 'desktop-deck-request',
    ACK: 'desktop-deck-ack',
    RUNTIME: 'desktop-deck-runtime',
    MESSAGE: 'desktop-deck-message',
    SESSION: 'desktop-deck-session',
});

export const Runtime = Object.freeze({
    INACTIVE: 'inactive',
    ACTIVE: 'active',
    FAILED: 'failed',
});

export const Op = Object.freeze({
    START: 'start',
    EXIT: 'exit',
});

export const Ack = Object.freeze({
    OK: 'ok',
    REJECTED: 'rejected',
    FAILED: 'failed',
});

export const Synthetic = Object.freeze({
    FIRST_ID: 100000,
});
