export class MockTouchpadController {
    constructor() {
        this.events = [];
        this.sensitivity = 1;
        this.alive = true;
    }

    handleTouch(event) {
        if (!this.alive)
            return;
        this.events.push({...event});
    }

    setSensitivity(value) {
        this.sensitivity = value;
    }

    cancelAll() {
        if (!this.alive)
            return;
        this.events.push({type: 'cancel-all'});
    }

    destroy() {
        if (!this.alive)
            return;
        this.cancelAll();
        this.alive = false;
    }
}
