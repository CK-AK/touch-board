import assert from 'node:assert/strict';

// Only the GI boundary is stubbed. Exercise the production seat helper and backend.
export const calls = [];
export const timers = new Map();
export const device = {
    notify_relative_motion: (...args) => calls.push(['move', ...args]),
    notify_button: (...args) => calls.push(['button', ...args]),
    notify_scroll_continuous: (...args) => calls.push(['scroll', ...args]),
};

export const Clutter = {
    BUTTON_PRIMARY: 1, BUTTON_MIDDLE: 2, BUTTON_SECONDARY: 3,
    ButtonState: {PRESSED: 1, RELEASED: 0},
    InputDeviceType: {POINTER_DEVICE: 0},
    ScrollSource: {FINGER: 2},
    ScrollFinishFlags: {NONE: 0, HORIZONTAL: 1, VERTICAL: 2},
    Settings: {get_default: () => ({double_click_time: 400})},
    get_default_backend: () => ({
        get_default_seat: () => ({
            create_virtual_device(type) {
                assert.equal(type, 0);
                return device;
            },
        }),
    }),
};

export const GLib = {
    PRIORITY_DEFAULT: 0,
    SOURCE_REMOVE: false,
    get_monotonic_time: () => 1234567,
    timeout_add(priority, delay, callback) {
        assert.equal(priority, 0);
        assert.equal(delay, 500);
        timers.set(callback, delay);
        return callback;
    },
    Source: {remove: callback => assert.ok(timers.delete(callback))},
};
