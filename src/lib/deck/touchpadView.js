import GObject from 'gi://GObject';
import GLib from 'gi://GLib';
import Clutter from 'gi://Clutter';
import St from 'gi://St';

import {Synthetic} from './keys.js';

const Style = Object.freeze({
    PAD: 'touch-board-touchpad',
    SURFACE: 'touch-board-touchpad-surface',
    ZONES: 'touch-board-touchpad-zones',
    ZONE: 'touch-board-touchpad-zone',
});

const Signal = Object.freeze({
    TOUCH: 'touch-event',
    CLICKED: 'clicked',
    CAPTURED: 'captured-event',
});

const Pointer = Object.freeze({
    TYPES: new Set([
        Clutter.EventType.BUTTON_PRESS,
        Clutter.EventType.BUTTON_RELEASE,
        Clutter.EventType.MOTION,
        Clutter.EventType.ENTER,
        Clutter.EventType.LEAVE,
    ]),
});

function timeOf(event) {
    const stamp = event.get_time();
    if (stamp > 0)
        return stamp;
    return Math.floor(GLib.get_monotonic_time() / 1000);
}

function localPoint(actor, event) {
    const [x, y] = event.get_coords();
    const [ok, localX, localY] = actor.transform_stage_point(x, y);
    if (!ok)
        return null;
    return {x: localX, y: localY};
}

export const TouchpadView = GObject.registerClass(
class TouchpadView extends St.Widget {
    _init(onEvent) {
        super._init({
            style_class: Style.PAD,
            reactive: false,
            can_focus: false,
            layout_manager: new Clutter.BinLayout(),
            x_expand: true,
        });
        this._onEvent = onEvent;
        this._nextSynthetic = Synthetic.FIRST_ID;
        this._surface = new St.Widget({
            style_class: Style.SURFACE,
            reactive: true,
            can_focus: false,
            x_expand: true,
            y_expand: true,
        });
        this._surface.connect(Signal.TOUCH, (_actor, event) => this._onTouch(event));
        this._surface.connect(Signal.CAPTURED, (_actor, event) => {
            if (Pointer.TYPES.has(event.type()))
                return Clutter.EVENT_STOP;
            return Clutter.EVENT_PROPAGATE;
        });
        this.add_child(this._surface);

        const zones = new St.BoxLayout({
            style_class: Style.ZONES,
            can_focus: false,
            reactive: false,
            x_expand: false,
            y_expand: false,
            x_align: Clutter.ActorAlign.END,
            y_align: Clutter.ActorAlign.CENTER,
        });
        zones.add_child(this._zone('Left', 1));
        zones.add_child(this._zone('Right', 2));
        this.add_child(zones);
    }

    _zone(label, fingers) {
        const button = new St.Button({
            label,
            style_class: Style.ZONE,
            can_focus: false,
        });
        button.connect(Signal.CLICKED, () => this._synthesize(fingers));
        return button;
    }

    _synthesize(count) {
        const timeMs = Math.floor(GLib.get_monotonic_time() / 1000);
        const ids = [];
        for (let index = 0; index < count; index++) {
            ids.push(this._nextSynthetic);
            this._nextSynthetic += 1;
        }
        for (let index = 0; index < ids.length; index++) {
            this._emit({
                type: 'begin',
                id: ids[index],
                x: 12 + index * 16,
                y: 12,
                timeMs,
            });
        }
        for (let index = 0; index < ids.length; index++) {
            this._emit({
                type: 'end',
                id: ids[index],
                x: 12 + index * 16,
                y: 12,
                timeMs: timeMs + 30,
            });
        }
    }

    _emit(event) {
        if (this._onEvent)
            this._onEvent(event);
    }

    _onTouch(event) {
        const sequence = event.get_event_sequence();
        if (!sequence)
            return Clutter.EVENT_STOP;
        const point = localPoint(this._surface, event);
        if (!point)
            return Clutter.EVENT_STOP;
        const type = event.type();
        let name = null;
        if (type === Clutter.EventType.TOUCH_BEGIN)
            name = 'begin';
        else if (type === Clutter.EventType.TOUCH_UPDATE)
            name = 'update';
        else if (type === Clutter.EventType.TOUCH_END)
            name = 'end';
        else if (type === Clutter.EventType.TOUCH_CANCEL)
            name = 'cancel';
        if (name) {
            this._emit({
                type: name,
                id: sequence.get_slot(),
                x: point.x,
                y: point.y,
                timeMs: timeOf(event),
            });
        }
        return Clutter.EVENT_STOP;
    }
});
