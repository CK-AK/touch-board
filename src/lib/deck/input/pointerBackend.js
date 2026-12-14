import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';

import {defaultSeat} from '../../seat.js';

const Buttons = Object.freeze({
    left: Clutter.BUTTON_PRIMARY,
    middle: Clutter.BUTTON_MIDDLE,
    right: Clutter.BUTTON_SECONDARY,
});

export class PointerBackend {
    constructor() {
        const device = defaultSeat().create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
        if (!device || typeof device.notify_relative_motion !== 'function' ||
            typeof device.notify_button !== 'function' ||
            typeof device.notify_scroll_continuous !== 'function')
            throw new Error('Touch Board requires a virtual pointer with continuous scrolling');

        this._device = device;
        this._pressed = new Set();
        this._axes = Clutter.ScrollFinishFlags.NONE;
    }

    move(dx, dy) {
        this._device?.notify_relative_motion(GLib.get_monotonic_time(), dx, dy);
    }

    button(button, pressed) {
        if (!this._device || this._pressed.has(button) === pressed)
            return;
        const state = pressed ? Clutter.ButtonState.PRESSED : Clutter.ButtonState.RELEASED;
        this._device.notify_button(GLib.get_monotonic_time(), Buttons[button], state);
        if (pressed)
            this._pressed.add(button);
        else
            this._pressed.delete(button);
    }

    scroll(dx, dy, phase) {
        if (!this._device)
            return;
        const flags = Clutter.ScrollFinishFlags;
        const finish = phase === 'end' || phase === 'cancel';
        if (finish) {
            if (this._axes === flags.NONE)
                return;
            dx = dy = 0;
        } else {
            if (dx)
                this._axes |= flags.HORIZONTAL;
            if (dy)
                this._axes |= flags.VERTICAL;
        }
        this._device.notify_scroll_continuous(GLib.get_monotonic_time(), dx, dy,
            Clutter.ScrollSource.FINGER, finish ? this._axes : flags.NONE);
        if (finish)
            this._axes = flags.NONE;
    }

    releaseAll() {
        for (const button of this._pressed)
            this.button(button, false);
        this.scroll(0, 0, 'cancel');
    }

    destroy() {
        this.releaseAll();
        this._device = null;
    }
}
