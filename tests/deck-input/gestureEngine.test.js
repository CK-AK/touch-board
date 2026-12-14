import assert from 'node:assert/strict';
import test from 'node:test';

import {GestureEngine} from '../../src/lib/deck/input/gestureEngine.js';

const down = ['button', 'left', true];
const up = ['button', 'left', false];
const rightClick = [['button', 'right', true], ['button', 'right', false]];

function fixture(doubleClickMs) {
    let now = 0;
    const pending = new Map();
    const events = [];
    const held = new Set();
    const timers = {
        schedule(delay, callback) {
            pending.set(callback, now + delay);
            return callback;
        },
        cancel(callback) {
            assert.ok(pending.delete(callback));
        },
    };
    const engine = new GestureEngine({
        move: (x, y) => events.push(['move', x, y]),
        scroll: (x, y, phase) => events.push(['scroll', x, y, phase]),
        button(button, pressed) {
            assert.notEqual(held.has(button), pressed);
            if (pressed)
                held.add(button);
            else
                held.delete(button);
            events.push(['button', button, pressed]);
        },
        releaseAll() {
            for (const button of held)
                this.button(button, false);
        },
    }, timers, doubleClickMs);

    function advance(ms) {
        now += ms;
        for (const [callback, deadline] of pending) {
            if (deadline <= now) {
                pending.delete(callback);
                callback();
            }
        }
    }
    function send(type, id = 0, x = 0, y = 0, timeMs = now) {
        engine.handleTouch({type, id, x, y, timeMs});
    }
    function tap(id) {
        send('begin', id);
        advance(30);
        send('end', id);
    }
    function done(expected) {
        assert.deepEqual(events, expected);
        assert.equal(pending.size, 0);
        assert.equal(held.size, 0);
    }
    return {engine, advance, send, tap, done, events, pending};
}

test('a stationary tap clicks on lift, including at 200 ms', () => {
    const {send, advance, events, done} = fixture();
    send('begin', 0, 400, 200);
    advance(200);
    assert.deepEqual(events, []);
    send('end', 0, 400, 200);
    done([down, up]);
});

test('sub-threshold jitter does not move the pointer', () => {
    const {send, done} = fixture();
    send('begin');
    send('update', 0, -4, 6);
    send('end', 0, 1, -1);
    done([down, up]);
});

test('8 px starts relative movement, returning to origin never clicks', () => {
    const {send, advance, done} = fixture();
    send('begin', 2, 100, 80);
    send('update', 2, 96, 80);
    send('update', 2, 92, 80);
    advance(1000);
    send('update', 2, 93.5, 79);
    send('end', 2, 100, 80);
    done([['move', -8, 0], ['move', 1.5, -1], ['move', 6.5, 1]]);
});

test('a displacement reported only on lift is not a tap', () => {
    const {send, done} = fixture();
    send('begin');
    send('end', 0, 6, 6);
    done([['move', 6, 6]]);
});

test('two short taps emit exactly two clicks, with no deferred click', () => {
    const {tap, advance, done} = fixture();
    tap(7);
    advance(150);
    tap(9);
    advance(1000);
    done([down, up, down, up]);
});

test('silent interval between tap and hold', () => {
    for (const ms of [201, 499]) {
        const {send, advance, done} = fixture();
        send('begin');
        advance(ms);
        send('end');
        done([]);
    }
});

test('long press holds at 500 ms and releases once even without motion', () => {
    const {send, advance, events, done} = fixture();
    send('begin');
    advance(499);
    assert.deepEqual(events, []);
    advance(1);
    assert.deepEqual(events, [down]);
    advance(500);
    send('end');
    done([down, up]);
});

test('long press drag tracks fine movement and transfers between fingers without a jump', () => {
    const {send, advance, done} = fixture();
    send('begin', 1, 20);
    advance(500);
    send('update', 1, 21);
    send('begin', 2, 400);
    send('update', 2, 500);
    send('end', 1, 21);
    send('update', 2, 502);
    send('end', 2, 502);
    done([down, ['move', 1, 0], ['move', 2, 0], up]);
});

test('second touch drag respects the fallback and configured double-click intervals', () => {
    for (const [setting, gap, drag] of [[undefined, 300, true], [undefined, 301, false],
        [400, 400, true], [400, 401, false], [100, 101, false]]) {
        const {tap, send, advance, done} = fixture(setting);
        tap();
        advance(gap);
        send('begin', 3, 20);
        advance(100);
        send('update', 3, 35);
        advance(600);
        send('end', 3, 35);
        const move = ['move', 15, 0];
        done(drag ? [down, up, down, move, up] : [down, up, move]);
    }
});

test('holding the second tap past the long press deadline does not press twice', () => {
    const {tap, send, advance, done} = fixture();
    tap();
    send('begin');
    advance(510);
    send('update', 0, 10, 20);
    send('end', 0, 10, 20);
    done([down, up, down, ['move', 10, 20], up]);
});

test('two-finger short tap waits for both lifts in either order, including synthetic ids', () => {
    for (const first of [100000, 100001]) {
        const {send, advance, events, done} = fixture();
        send('begin', 100000);
        advance(20);
        send('begin', 100001, 100);
        send('end', first, first === 100000 ? 0 : 100);
        assert.deepEqual(events, []);
        advance(30);
        send('end', 200001 - first, first === 100000 ? 100 : 0);
        done(rightClick);
    }
});

test('two fingers invalidate a pending second-tap drag', () => {
    const {tap, send, done} = fixture();
    tap();
    send('begin', 1);
    send('begin', 2);
    send('end', 1);
    send('end', 2);
    done([down, up, ...rightClick]);
});

test('two-finger hold, late lift and opposing motion cannot click', () => {
    for (const ms of [0, 201, 600]) {
        const {send, advance, done} = fixture();
        send('begin', 1);
        send('begin', 2, 40);
        if (!ms) {
            send('update', 1, -10);
            send('update', 2, 50);
        }
        advance(ms);
        send('end', 1, ms ? 0 : -10);
        send('end', 2, ms ? 40 : 50);
        done([]);
    }
});

test('scroll uses centroid deltas, finishes once, then resumes from the remaining finger', () => {
    for (const [x, y] of [[10, 0], [0, -10]]) {
        const {send, events, done} = fixture();
        send('begin', 1, 200, 50);
        send('begin', 2, 600, 100);
        send('update', 1, 200 + x, 50 + y);
        assert.deepEqual(events, []);
        send('update', 2, 600 + x, 100 + y);
        send('update', 2, 600 + x * 2, 100 + y * 2);
        send('end', 2, 600 + x * 2, 100 + y * 2);
        send('update', 1, 201 + x, 52 + y);
        send('end', 1, 201 + x, 52 + y);
        done([['scroll', x, y, 'begin'], ['scroll', x / 2, y / 2, 'update'],
            ['scroll', 0, 0, 'end'], ['move', 1, 2]]);
    }
});

test('moving finger joins a pair, then a replacement finger starts a fresh scroll', () => {
    const {send, done} = fixture();
    send('begin', 1);
    send('update', 1, 12);
    send('begin', 2, 100);
    send('update', 1, 12, 20);
    send('end', 1, 12, 20);
    send('begin', 3, 400);
    send('update', 3, 380);
    send('end', 2, 100);
    send('end', 3, 380);
    done([['move', 12, 0], ['scroll', 0, 10, 'begin'], ['scroll', 0, 0, 'end'],
        ['scroll', -10, 0, 'begin'], ['scroll', 0, 0, 'end']]);
});

test('cancel or third finger interrupts scroll once, stray updates cannot resume it', () => {
    for (const third of [false, true]) {
        const {send, tap, done} = fixture();
        send('begin', 1);
        send('begin', 2);
        send('update', 2, -20, 40);
        if (third)
            send('begin', 3);
        else
            send('cancel', 1);
        send('update', 2, 40, 60);
        send('end', 2);
        send('end', 1);
        send('end', 3);
        tap();
        done([['scroll', -10, 20, 'begin'], ['scroll', 0, 0, 'cancel'], down, up]);
    }
});

test('duplicate begin, unknown ids/types and duplicate ends are ignored', () => {
    const {engine, send, done} = fixture();
    engine.handleTouch(null);
    send('begin', 1);
    send('begin', 1, 500);
    send('invalid', 1, 500);
    send('update', 2, 10);
    send('cancel', 2);
    send('end', 2);
    send('end', 1);
    send('end', 1);
    send('cancel', 1);
    done([down, up]);
});

test('bad timestamps or coordinates abort safely and allow immediate reuse', () => {
    for (const bad of [{timeMs: 99}, {timeMs: NaN}, {timeMs: Infinity}, {timeMs: -1},
        {x: NaN}, {y: Infinity}]) {
        const {engine, send, advance, tap, done} = fixture();
        advance(100);
        send('begin');
        advance(500);
        engine.handleTouch({type: 'end', id: 0, timeMs: 600, x: 0, y: 0, ...bad});
        send('begin', 1, 0, 0, NaN);
        tap();
        done([down, up, down, up]);
    }
});

test('time reversal cannot create a short tap or arm a second touch drag', () => {
    const {send, done} = fixture();
    send('begin', 1, 0, 0, 10);
    send('end', 1, 0, 0, 9);
    send('begin', 1, 0, 0, 100);
    send('end', 1, 0, 0, 150);
    send('begin', 1, 0, 0, 50);
    send('end', 1, 10, 0, 60);
    done([down, up, ['move', 10, 0]]);
});

test('cancelAll disarms a pending tap and stale timer even after immediate slot reuse', () => {
    const {engine, send, tap, pending, advance, done} = fixture();
    tap();
    send('begin');
    const [stale] = pending.keys();
    engine.cancelAll();
    engine.cancelAll();
    send('begin');
    stale();
    send('end', 0, 10);
    advance(1000);
    done([down, up, ['move', 10, 0]]);
});

test('cancel, hide and repeated cleanup release a held button exactly once', () => {
    for (const cancel of [true, false]) {
        const {engine, send, advance, done} = fixture();
        send('begin');
        advance(500);
        if (cancel)
            engine.handleTouch({type: 'cancel', id: 0});
        engine.cancelAll();
        engine.cancelAll();
        send('cancel');
        send('end');
        advance(1000);
        done([down, up]);
    }
});
