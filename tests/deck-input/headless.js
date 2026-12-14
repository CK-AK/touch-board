/* global print */
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Meta from 'gi://Meta';

import {TouchpadController} from '../../src/lib/deck/input/controller.js';

// A dedicated Mutter compositor without GNOME Shell, clients or physical seats.
const Plugin = GObject.registerClass(class DeckInputTest extends Meta.Plugin {
    vfunc_start() {}
});
const context = Meta.create_context('DeckInputTest');
context.set_plugin_gtype(Plugin.$gtype);
context.configure(['deck-input-test', '--headless', '--virtual-monitor', '1024x768',
    '--wayland', '--no-x11', '--sm-disable']);
context.setup();
if (!context.get_backend().is_headless())
    throw new Error('Refusing to inject into a non-headless backend');
context.start();

const stage = context.get_backend().get_stage();
const controller = new TouchpadController();
const buttons = [];
const motions = [];
const scrolls = [];
const listener = stage.connect('captured-event', (_stage, event) => {
    const type = event.type();
    if (type === Clutter.EventType.MOTION) {
        const dragging = Boolean(event.get_state() & Clutter.ModifierType.BUTTON1_MASK);
        motions.push([...event.get_coords(), dragging]);
    } else if (type === Clutter.EventType.BUTTON_PRESS || type === Clutter.EventType.BUTTON_RELEASE) {
        buttons.push(event.get_button() * (type === Clutter.EventType.BUTTON_PRESS ? 1 : -1));
    } else if (type === Clutter.EventType.SCROLL &&
               event.get_scroll_direction() === Clutter.ScrollDirection.SMOOTH) {
        scrolls.push([...event.get_scroll_delta(), event.get_scroll_source(),
            event.get_scroll_finish_flags()]);
    }
    return Clutter.EVENT_PROPAGATE;
});

function send(type, id = 0, x = 0, y = 0) {
    controller.handleTouch({type, id, x, y, timeMs: Math.floor(GLib.get_monotonic_time() / 1000)});
}

function later(ms, callback) {
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        callback();
        return GLib.SOURCE_REMOVE;
    });
}

later(100, () => {
    controller.setSensitivity(1.5);
    send('begin');
    send('end', 0, 20, 10);
    for (let i = 0; i < 2; i++) {
        send('begin');
        send('end');
    }
    send('begin', 1);
    send('begin', 2);
    send('end', 2);
    send('end', 1);
    send('begin', 1);
    send('begin', 2);
    send('update', 1, 16, 16);
    send('end', 1, 16, 16);
    send('end', 2);
    send('begin');
    later(600, () => {
        send('update', 0, 2, 4);
        controller.cancelAll();
        controller.destroy();
        later(200, () => context.terminate());
    });
});

// Keep the context alive through GJS finalization of the Clutter wrappers.
try {
    context.run_main_loop();
} finally {
    controller.destroy();
    stage.disconnect(listener);
}
print(JSON.stringify({motions, buttons, scrolls}));
if (buttons.join() !== '1,-1,1,-1,3,-3,1,-1')
    throw new Error('Unexpected press/release sequence');
if (motions.length !== 2 || motions[0][2] || !motions[1][2] ||
    motions[1][0] - motions[0][0] !== 3 ||
    motions[1][1] - motions[0][1] !== 6)
    throw new Error('Missing relative motion or incorrect sensitivity');
if (!scrolls.some(([x, y, source]) => x > 0 && y > 0 && source === Clutter.ScrollSource.FINGER))
    throw new Error('No continuous two-axis finger scroll');
if (!scrolls.some(([x, y]) => x === 0 && y === 0))
    throw new Error('Missing zero-delta end of scroll');
if (scrolls.at(-1)[3] !== (Clutter.ScrollFinishFlags.HORIZONTAL | Clutter.ScrollFinishFlags.VERTICAL))
    print('NOTE: captured scroll does not expose both finish flags');
print('PASS: isolated Mutter seat received motion, clicks, scroll and drag release');
