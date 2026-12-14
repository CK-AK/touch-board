import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';

import {GestureEngine, Threshold} from './gestureEngine.js';
import {PointerBackend} from './pointerBackend.js';

const timers = {
    schedule(delay, callback) {
        return GLib.timeout_add(GLib.PRIORITY_DEFAULT, delay, () => {
            callback();
            return GLib.SOURCE_REMOVE;
        });
    },
    cancel(id) {
        GLib.Source.remove(id);
    },
};

function doubleClickTime() {
    try {
        const ms = Clutter.Settings.get_default().double_click_time;
        if (Number.isFinite(ms) && ms > 0)
            return ms;
    } catch {
        // The settings API may be unavailable on a different Shell version.
    }
    return Threshold.DOUBLE_CLICK_MS;
}

export class TouchpadController {
    constructor() {
        this._sensitivity = 1;
        const pointer = new PointerBackend();
        this._pointer = pointer;
        this._engine = new GestureEngine({
            move: (dx, dy) => pointer.move(dx * this._sensitivity, dy * this._sensitivity),
            button: (button, pressed) => pointer.button(button, pressed),
            scroll: (dx, dy, phase) => pointer.scroll(dx, dy, phase),
            releaseAll: () => pointer.releaseAll(),
        }, timers, doubleClickTime());
    }

    handleTouch(event) {
        this._engine?.handleTouch(event);
    }

    setSensitivity(value) {
        if (Number.isFinite(value))
            this._sensitivity = Math.min(2, Math.max(0.5, value));
    }

    cancelAll() {
        this._engine?.cancelAll();
    }

    destroy() {
        this.cancelAll();
        this._engine = null;
        this._pointer?.destroy();
        this._pointer = null;
    }
}
