import assert from 'node:assert/strict';
import test from 'node:test';

import {
    formatAck,
    formatRequest,
    isNewRequest,
    nextRequestSerial,
    nextSerial,
    parseAck,
    parseRequest,
} from '../../src/lib/deck/request.js';

test('parses start and exit requests and rejects stale text', () => {
    assert.deepEqual(parseRequest('4:start'), {serial: 4, op: 'start'});
    assert.deepEqual(parseRequest('4:exit'), {serial: 4, op: 'exit'});
    assert.equal(parseRequest(''), null);
    assert.equal(parseRequest('0:start'), null);
    assert.equal(parseRequest('4:begin'), null);
    assert.equal(parseRequest('4:start '), null);
});

test('parses acknowledgements', () => {
    assert.deepEqual(parseAck('4:ok'), {serial: 4, result: 'ok'});
    assert.deepEqual(parseAck('4:rejected'), {serial: 4, result: 'rejected'});
    assert.deepEqual(parseAck('4:failed'), {serial: 4, result: 'failed'});
    assert.equal(parseAck('4:start'), null);
});

test('serials increase and wrap without replaying the seen value', () => {
    assert.equal(nextSerial(0), 1);
    assert.equal(nextSerial(4), 5);
    assert.equal(nextSerial(0x7fffffff), 1);
    assert.equal(formatRequest(5, 'start'), '5:start');
    assert.equal(formatAck(5, 'ok'), '5:ok');
    assert.equal(isNewRequest(parseRequest('5:start'), 4), true);
    assert.equal(isNewRequest(parseRequest('4:start'), 4), false);
    assert.equal(isNewRequest(null, 4), false);
});

test('the next request serial follows whichever bridge value is newer', () => {
    assert.equal(nextRequestSerial('3:exit', '3:ok'), 4);
    assert.equal(nextRequestSerial('', '8:rejected'), 9);
    assert.equal(nextRequestSerial('2:start', ''), 3);
});
