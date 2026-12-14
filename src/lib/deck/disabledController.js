export class DisabledTouchpadController {
    constructor(error) {
        this.error = error ?? null;
        this.alive = true;
    }

    handleTouch() {}

    setSensitivity() {}

    cancelAll() {}

    destroy() {
        this.alive = false;
    }
}
