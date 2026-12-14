import assert from 'node:assert/strict';
import test from 'node:test';

import {fullscreenBands, normalTouchpadHeight} from '../../src/lib/deck/layoutMath.js';

test('fullscreen bands keep the keyboard within 55 to 65 percent of the body', () => {
    const bands = fullscreenBands(2560, 1440);
    const body = 1440 - bands.bar;
    assert.equal(bands.keyboard + bands.palm, body);
    assert.ok(bands.keyboard / body >= 0.55);
    assert.ok(bands.keyboard / body <= 0.65);
    assert.ok(bands.padWidth < 2560);
    assert.ok(bands.padHeight < bands.palm);
    assert.equal(bands.bar, 44);
});

test('a normal touchpad uses free space and hides instead of covering keys', () => {
    assert.equal(normalTouchpadHeight({
        monitorHeight: 1440,
        keyboardHeight: 500,
        availableHeight: 1400,
    }), 259);
    assert.equal(normalTouchpadHeight({
        monitorHeight: 1440,
        keyboardHeight: 600,
        availableHeight: 700,
    }), 100);
    assert.equal(normalTouchpadHeight({
        monitorHeight: 1440,
        keyboardHeight: 680,
        availableHeight: 700,
    }), 0);
});

test('degenerate monitors do not produce negative bands', () => {
    const bands = fullscreenBands(0, 0);
    assert.deepEqual(bands, {bar: 0, keyboard: 0, palm: 0, padWidth: 0, padHeight: 0});
});
