// All distances are actor-local logical pixels. Event times and timer delays are ms.
export const Threshold = Object.freeze({
    TAP_MS: 200,
    DISTANCE: 8,
    HOLD_MS: 500,
    DOUBLE_CLICK_MS: 300,
});

function moved(dx, dy) {
    return dx * dx + dy * dy >= Threshold.DISTANCE ** 2;
}

export class GestureEngine {
    constructor(sink, timers, doubleClickMs = Threshold.DOUBLE_CLICK_MS) {
        this._sink = sink;
        this._timers = timers;
        this._doubleClickMs = doubleClickMs;
        this._contacts = new Map();
        this._hold = null;
        this._lastTap = null;
        this._mode = 'idle';
    }

    handleTouch(event) {
        if (!event)
            return;
        const {type, id, x, y, timeMs} = event;
        const point = this._contacts.get(id);
        if (type === 'begin') {
            if (point || !Number.isSafeInteger(id))
                return;
        } else if (!point) {
            return;
        } else if (type === 'cancel') {
            this.cancelAll();
            return;
        } else if (type !== 'update' && type !== 'end') {
            return;
        }

        // A broken sequence must never turn into a click or leave a held button.
        if (!Number.isFinite(x) || !Number.isFinite(y) ||
            !Number.isFinite(timeMs) || timeMs < 0 ||
            (this._contacts.size && timeMs < this._time)) {
            this.cancelAll();
            return;
        }
        this._time = timeMs;
        if (type === 'begin') {
            this._begin(id, x, y);
            return;
        }
        // Some devices only report the final displacement on lift.
        this._update(point, x, y);
        if (type === 'end')
            this._end(id, point);
    }

    _begin(id, x, y) {
        const point = {x, y, startX: x, startY: y};
        this._contacts.set(id, point);
        if (this._contacts.size === 1) {
            this._mode = 'tap';
            this._primary = point;
            this._startTime = this._time;
            const gap = this._time - this._lastTap;
            this._second = this._lastTap !== null && gap >= 0 && gap <= this._doubleClickMs;
            this._lastTap = null;
            this._hold = this._timers.schedule(Threshold.HOLD_MS, () => {
                if (this._primary !== point || this._mode !== 'tap')
                    return;
                this._hold = null;
                this._startDrag();
            });
            return;
        }

        this._stopHold();
        // Once held, keep the button down until the last finger lifts.
        if (this._mode === 'drag' || this._mode === 'ignore')
            return;
        if (this._contacts.size > 2) {
            if (this._mode === 'scroll')
                this._sink.scroll(0, 0, 'cancel');
            this._mode = 'ignore';
            return;
        }

        this._rightTap = this._mode === 'tap';
        this._mode = 'pair';
        this._baseline = this._centroid();
    }

    _stopHold() {
        if (this._hold !== null) {
            this._timers.cancel(this._hold);
            this._hold = null;
        }
    }

    _startDrag() {
        this._mode = 'drag';
        this._sink.button('left', true);
    }

    _centroid() {
        const [a, b] = this._contacts.values();
        return {x: (a.x + b.x) / 2, y: (a.y + b.y) / 2};
    }

    _update(point, x, y) {
        let dx = x - point.x;
        let dy = y - point.y;
        point.x = x;
        point.y = y;
        if (this._mode === 'ignore' || (!dx && !dy))
            return;

        if (this._mode === 'pair' || this._mode === 'scroll') {
            if (moved(x - point.startX, y - point.startY))
                this._rightTap = false;
            const center = this._centroid();
            dx = center.x - this._baseline.x;
            dy = center.y - this._baseline.y;
            const starting = this._mode === 'pair';
            if (starting && !moved(dx, dy))
                return;
            this._mode = 'scroll';
            this._baseline = center;
            this._sink.scroll(dx, dy, starting ? 'begin' : 'update');
            return;
        }

        if (point !== this._primary)
            return;
        if (this._mode === 'tap' || this._mode === 'remaining') {
            // Buffer jitter until intent is clear, then deliver the full motion.
            dx = x - point.startX;
            dy = y - point.startY;
            if (!moved(dx, dy))
                return;
            this._stopHold();
            if (this._mode === 'tap' && this._second)
                this._startDrag();
            else
                this._mode = 'move';
        }
        this._sink.move(dx, dy);
    }

    _end(id, point) {
        this._stopHold();
        this._contacts.delete(id);
        if (this._contacts.size) {
            if (this._mode === 'ignore')
                return;
            if (this._mode === 'drag') {
                if (point === this._primary)
                    this._primary = this._contacts.values().next().value;
                return;
            }
            if (this._mode === 'scroll') {
                this._sink.scroll(0, 0, 'end');
                this._rightTap = false;
            }
            // Never compare a single finger with the previous two-finger center.
            this._mode = this._rightTap ? 'remaining' : 'move';
            this._primary = this._contacts.values().next().value;
            return;
        }

        if (this._mode === 'drag') {
            this._sink.button('left', false);
        } else if (this._time - this._startTime <= Threshold.TAP_MS) {
            if (this._mode === 'tap') {
                this._click('left');
                if (!this._second)
                    this._lastTap = this._time;
            } else if (this._mode === 'remaining') {
                this._click('right');
            }
        }
        this._primary = null;
        this._mode = 'idle';
    }

    _click(button) {
        this._sink.button(button, true);
        this._sink.button(button, false);
    }

    cancelAll() {
        this._stopHold();
        this._contacts.clear();
        this._primary = null;
        this._lastTap = null;
        if (this._mode === 'scroll')
            this._sink.scroll(0, 0, 'cancel');
        this._mode = 'idle';
        this._sink.releaseAll();
    }
}
