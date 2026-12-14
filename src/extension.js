import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import {Bridge} from './lib/bridge.js';
import {DesktopDeck} from './lib/deck/desktopDeck.js';

export default class TouchBoard extends Extension {
    _bridge = null;
    _deck = null;

    enable() {
        this._bridge = new Bridge(this.getSettings());
        this._bridge.activate();
        try {
            this._deck = new DesktopDeck(this.getSettings(), this._bridge);
            this._deck.activate();
        } catch (error) {
            logError(error);
            try {
                this._deck?.deactivate();
            } catch (cleanup) {
                logError(cleanup);
            }
            this._deck = null;
        }
    }

    disable() {
        // The `unlock-dialog` session mode keeps the keyboard alive on the lock screen:
        // without it a touch-only device cannot type the password to unlock.
        try {
            this._deck?.deactivate();
        } catch (error) {
            logError(error);
        }
        this._deck = null;
        this._bridge?.deactivate();
        this._bridge = null;
    }
}
