import assert from 'node:assert/strict';
import test from 'node:test';

import {DisabledTouchpadController} from '../../src/lib/deck/disabledController.js';
import {MockTouchpadController} from '../../src/lib/deck/mockController.js';

test('the mock records touches and a sensitivity value without injecting a pointer', () => {
    const controller = new MockTouchpadController();
    controller.setSensitivity(1.5);
    controller.handleTouch({type: 'begin', id: 100000, x: 1, y: 2, timeMs: 10});
    controller.cancelAll();
    assert.equal(controller.sensitivity, 1.5);
    assert.deepEqual(controller.events, [
        {type: 'begin', id: 100000, x: 1, y: 2, timeMs: 10},
        {type: 'cancel-all'},
    ]);
});

test('destroy is idempotent for both stand-ins', () => {
    const mock = new MockTouchpadController();
    mock.destroy();
    mock.destroy();
    mock.handleTouch({type: 'end', id: 1, x: 0, y: 0, timeMs: 1});
    assert.deepEqual(mock.events, [{type: 'cancel-all'}]);

    const disabled = new DisabledTouchpadController(new Error('missing'));
    disabled.handleTouch({type: 'begin', id: 1, x: 0, y: 0, timeMs: 1});
    disabled.cancelAll();
    disabled.destroy();
    disabled.destroy();
    assert.equal(disabled.alive, false);
    assert.match(disabled.error.message, /missing/);
});
