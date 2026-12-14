const Request = Object.freeze({PATTERN: /^([1-9]\d{0,9}):(start|exit)$/});
const Acknowledgement = Object.freeze({PATTERN: /^([1-9]\d{0,9}):(ok|rejected|failed)$/});
const Serial = Object.freeze({MAX: 0x7fffffff});

function serialOf(match) {
    const serial = Number(match[1]);
    if (!Number.isSafeInteger(serial) || serial < 1)
        return null;
    return serial;
}

export function parseRequest(text) {
    if (typeof text !== 'string' || text === '')
        return null;
    const match = Request.PATTERN.exec(text);
    if (!match)
        return null;
    const serial = serialOf(match);
    if (serial === null)
        return null;
    return {serial, op: match[2]};
}

export function parseAck(text) {
    if (typeof text !== 'string' || text === '')
        return null;
    const match = Acknowledgement.PATTERN.exec(text);
    if (!match)
        return null;
    const serial = serialOf(match);
    if (serial === null)
        return null;
    return {serial, result: match[2]};
}

export function formatRequest(serial, op) {
    return `${serial}:${op}`;
}

export function formatAck(serial, result) {
    return `${serial}:${result}`;
}

export function nextSerial(serial) {
    const current = Number.isInteger(serial) && serial > 0 ? serial : 0;
    const next = current + 1;
    return next > Serial.MAX ? 1 : next;
}

export function nextRequestSerial(requestText, ackText) {
    const request = parseRequest(requestText);
    const ack = parseAck(ackText);
    return nextSerial(Math.max(request?.serial ?? 0, ack?.serial ?? 0));
}

export function isNewRequest(request, seenSerial) {
    return Boolean(request) && request.serial > seenSerial;
}
