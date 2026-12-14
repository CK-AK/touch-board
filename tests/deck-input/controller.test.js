import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import test, {afterEach} from 'node:test';
import {URL} from 'node:url';

import {calls, Clutter, device, timers} from './mockGi.js';

const mock = new URL('./mockGi.js', import.meta.url);
const hooks = registerHooks({
    resolve(specifier, context, next) {
        if (specifier === 'gi://GLib' || specifier === 'gi://Clutter') {
            const name = specifier.slice(5);
            const url = `data:text/javascript,export {${name} as default} from '${mock}'`;
            return {url, shortCircuit: true};
        }
        return next(specifier, context);
    },
});
const {TouchpadController} = await import('../../src/lib/deck/input/controller.js');
const {PointerBackend} = await import('../../src/lib/deck/input/pointerBackend.js');
hooks.deregister();

afterEach(() => {
    calls.length = 0;
    assert.equal(timers.size, 0);
});

const time = 1234567;
const down = ['button', time, 1, 1];
const up = ['button', time, 1, 0];

function setup() {
    const controller = new TouchpadController();
    function send(type, id = 0, x = 0, y = 0, timeMs = 1) {
        controller.handleTouch({type, id, x, y, timeMs});
    }
    return {controller, send};
}

test('sensitivity scales movement only, after applying logical thresholds', () => {
    const {controller, send} = setup();
    controller.setSensitivity(2);
    send('begin');
    send('update', 0, 6);
    assert.deepEqual(calls, []);
    send('update', 0, 8);
    controller.setSensitivity(0.5);
    send('end', 0, 4, 2);
    send('begin', 1);
    send('begin', 2);
    send('update', 2, 0, 20);
    send('cancel', 1);
    controller.destroy();
    assert.deepEqual(calls, [
        ['move', time, 16, 0], ['move', time, -2, 1],
        ['scroll', time, 0, 10, 2, 0], ['scroll', time, 0, 0, 2, 2],
    ]);
});

test('controller reads desktop double-click time, falling back when unavailable', () => {
    const settings = Clutter.Settings;
    try {
        for (const setting of [settings, undefined, {get_default: () => ({double_click_time: 0})}]) {
            Clutter.Settings = setting;
            const {controller, send} = setup();
            send('begin');
            send('end');
            send('begin', 0, 0, 0, 351);
            send('end', 0, 8, 0, 352);
            controller.destroy();
            const move = ['move', time, 8, 0];
            assert.deepEqual(calls, setting === settings ? [down, up, down, move, up] : [down, up, move]);
            calls.length = 0;
        }
    } finally {
        Clutter.Settings = settings;
    }
});

test('hide, destroy and late events leave no active timer or held button', () => {
    const {controller, send} = setup();
    send('begin');
    controller.cancelAll();
    assert.equal(timers.size, 0);
    send('begin');
    const [hold] = timers.keys();
    timers.delete(hold);
    assert.equal(hold(), false);
    assert.deepEqual(calls, [down]);
    controller.destroy();
    controller.destroy();
    controller.cancelAll();
    send('end');
    send('begin');
    assert.deepEqual(calls, [down, up]);
});

test('destroy before the deadline removes the timer without a click', () => {
    const {controller, send} = setup();
    send('begin');
    controller.destroy();
    assert.deepEqual(calls, []);
});

test('releaseAll drains every held button once and destroyed devices stay silent', () => {
    const pointer = new PointerBackend();
    for (const name of ['left', 'middle', 'right']) {
        pointer.button(name, true);
        pointer.button(name, true);
    }
    pointer.releaseAll();
    pointer.destroy();
    pointer.destroy();
    pointer.move(10, 10);
    pointer.button('left', true);
    pointer.scroll(1, 0, 'begin');
    assert.deepEqual(calls, [1, 0].flatMap(state =>
        [1, 2, 3].map(button => ['button', time, button, state])));
});

test('finish flags cover exactly the axes used since the last scroll', () => {
    const pointer = new PointerBackend();
    pointer.scroll(10, 0, 'begin');
    pointer.scroll(0, -2, 'update');
    pointer.scroll(0, 0, 'end');
    pointer.scroll(3, 0, 'begin');
    pointer.destroy();
    assert.deepEqual(calls, [
        ['scroll', time, 10, 0, 2, 0], ['scroll', time, 0, -2, 2, 0],
        ['scroll', time, 0, 0, 2, 3], ['scroll', time, 3, 0, 2, 0],
        ['scroll', time, 0, 0, 2, 1],
    ]);
});

test('missing continuous scrolling fails construction for the loader', () => {
    const continuous = device.notify_scroll_continuous;
    try {
        device.notify_scroll_continuous = undefined;
        assert.throws(() => new TouchpadController(), /continuous scrolling/);
    } finally {
        device.notify_scroll_continuous = continuous;
    }
});
