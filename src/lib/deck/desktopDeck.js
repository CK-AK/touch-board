import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

import {Key, Layout, Look} from '../settings.js';
import {loadTouchpadController} from './controllerLoader.js';
import {Ack, DeckKey, Op, Runtime} from './keys.js';
import {fullscreenBands, normalTouchpadHeight} from './layoutMath.js';
import {formatAck, formatRequest, isNewRequest, nextRequestSerial, parseRequest} from './request.js';
import {TouchpadView} from './touchpadView.js';

const Style = Object.freeze({
    DECK: 'touch-board-deck',
    BAR: 'touch-board-deck-bar',
    EXIT: 'touch-board-deck-exit',
    TITLE: 'touch-board-deck-title',
    PALM: 'touch-board-deck-palm',
    LIGHT: 'touch-board-light',
    CLASSIC: 'touch-board-classic',
});

const Signal = Object.freeze({
    CHANGED: 'changed::',
    MONITORS: 'monitors-changed',
    LOCKED: 'locked-changed',
    ACTIVE: 'active-changed',
    SCHEME: 'notify::color-scheme',
    HEIGHT: 'notify::height',
    CLICKED: 'clicked',
    ACTIVATE: 'activate',
});

const Chrome = Object.freeze({
    AFFECTS_STRUTS: false,
    TRACK_FULLSCREEN: false,
});

const Text = Object.freeze({
    LOCK: 'Desktop Deck closed because the screen locked',
    MONITOR: 'Desktop Deck exited because the target monitor disappeared',
    NEED_TOUCHPAD: 'Enable the touchpad before starting Desktop Deck',
    NEED_DECK: 'Enable Desktop Deck before starting it',
    NO_MONITOR: 'The selected monitor is not available',
    LOCK_BLOCK: 'Desktop Deck cannot cover the lock screen',
    UNAVAILABLE: 'Pointer controller is not installed',
    MOCK: 'Explicit mock controller',
    ROOM: 'Not enough room below the keyboard for the touchpad',
    START: 'Start Desktop Deck',
    EXIT: 'Exit Desktop Deck',
});

export class DesktopDeck {
    constructor(settings, bridge) {
        this._settings = settings;
        this._bridge = bridge;
        this._connections = [];
        this._controller = null;
        this._backend = null;
        this._touchpad = null;
        this._actor = null;
        this._bar = null;
        this._title = null;
        this._keyboardSlot = null;
        this._palm = null;
        this._menu = null;
        this._startItem = null;
        this._exitItem = null;
        this._seenSerial = 0;
        this._generation = 0;
        this._active = false;
        this._destroyed = false;
        this._roomNote = '';
        this._lastStatus = '';
        this._applying = false;
    }

    activate() {
        const pending = parseRequest(this._settings.get_string(DeckKey.REQUEST));
        this._seenSerial = pending ? pending.serial : 0;
        this._settings.set_string(DeckKey.RUNTIME, Runtime.INACTIVE);
        this._settings.set_string(DeckKey.MESSAGE, '');
        const session = (GLib.get_monotonic_time() & 0xffffffff) >>> 0;
        this._settings.set_uint(DeckKey.SESSION, session === 0 ? 1 : session);
        this._bind();
        this._buildMenu();
        this._loadInput();
        this._applyTouchpad();
    }

    deactivate() {
        if (this._destroyed)
            return;
        this._exitDeck();
        this._dropController();
        this._bridge.setTouchpad(null);
        if (this._touchpad) {
            this._touchpad.destroy();
            this._touchpad = null;
        }
        this._menu?.close();
        this._bridge.panel?.setSecondaryAction(null);
        this._disconnect();
        this._settings.set_string(DeckKey.RUNTIME, Runtime.INACTIVE);
        this._settings.set_string(DeckKey.MESSAGE, '');
        this._settings.set_uint(DeckKey.SESSION, 0);
        this._destroyed = true;
    }

    _connect(source, signal, callback) {
        const id = source.connect(signal, callback);
        this._connections.push({source, id});
        return id;
    }

    _disconnect() {
        for (const {source, id} of this._connections)
            source.disconnect(id);
        this._connections = [];
    }

    _bind() {
        const watch = key => this._connect(this._settings, `${Signal.CHANGED}${key}`, () => this._onDeckSetting(key));
        watch(DeckKey.TOUCHPAD);
        watch(DeckKey.DECK);
        watch(DeckKey.SENSITIVITY);
        watch(DeckKey.MONITOR);
        watch(DeckKey.REQUEST);
        for (const key of [Key.LAYOUT, Key.SPLIT, Key.HEIGHT, Key.LOOK])
            this._connect(this._settings, `${Signal.CHANGED}${key}`, () => this._onKeyboardChanged());
        this._connect(Main.layoutManager, Signal.MONITORS, () => this._onMonitors());
        this._connect(this._bridge.keyboard, Signal.HEIGHT, () => {
            if (!this._active)
                this._applyTouchpad();
        });
        if (Main.screenShield) {
            this._connect(Main.screenShield, Signal.LOCKED, () => this._onShield());
            this._connect(Main.screenShield, Signal.ACTIVE, () => this._onShield());
        }
        this._connect(St.Settings.get(), Signal.SCHEME, () => this._applyLook());
    }

    _buildMenu() {
        const panel = this._bridge.panel;
        if (!panel)
            return;
        this._menu = new PopupMenu.PopupMenu(panel, 0.0, St.Side.TOP);
        panel.setMenu(this._menu);
        this._startItem = new PopupMenu.PopupMenuItem(Text.START);
        this._exitItem = new PopupMenu.PopupMenuItem(Text.EXIT);
        this._startItem.connect(Signal.ACTIVATE, () => this._submit(Op.START));
        this._exitItem.connect(Signal.ACTIVATE, () => this._submit(Op.EXIT));
        this._menu.addMenuItem(this._startItem);
        this._menu.addMenuItem(this._exitItem);
        panel.setSecondaryAction(() => this._menu.toggle());
        this._refreshMenu();
    }

    _refreshMenu() {
        if (!this._startItem)
            return;
        const touchpad = this._settings.get_boolean(DeckKey.TOUCHPAD);
        const deck = this._settings.get_boolean(DeckKey.DECK);
        this._startItem.setSensitive(touchpad && deck && !this._active);
        this._exitItem.setSensitive(this._active);
        if (!touchpad)
            this._startItem.label.text = `${Text.START} (enable touchpad)`;
        else if (!deck)
            this._startItem.label.text = `${Text.START} (enable the switch)`;
        else
            this._startItem.label.text = Text.START;
    }

    _submit(op) {
        const serial = nextRequestSerial(
            this._settings.get_string(DeckKey.REQUEST),
            this._settings.get_string(DeckKey.ACK));
        this._settings.set_string(DeckKey.REQUEST, formatRequest(serial, op));
    }

    _loadInput() {
        this._generation += 1;
        const generation = this._generation;
        loadTouchpadController().then(result => {
            if (generation !== this._generation || this._destroyed) {
                result.controller.destroy();
                return;
            }
            this._dropController();
            this._controller = result.controller;
            this._backend = result.backend;
            this._controller.setSensitivity(this._settings.get_double(DeckKey.SENSITIVITY));
            this._publishStatus();
            if (this._active && !this._layout())
                this._leave(Runtime.FAILED, Text.MONITOR);
        }).catch(logError);
    }

    _dropController() {
        const controller = this._controller;
        this._controller = null;
        this._backend = null;
        if (!controller)
            return;
        try {
            controller.destroy();
        } catch (error) {
            logError(error);
        }
    }

    _forward(event) {
        if (!this._controller)
            return;
        try {
            this._controller.handleTouch(event);
        } catch (error) {
            logError(error);
        }
    }

    _cancelInput() {
        try {
            this._controller?.cancelAll();
        } catch (error) {
            logError(error);
        }
    }

    _ensureTouchpad() {
        if (this._touchpad)
            return;
        this._touchpad = new TouchpadView(event => this._forward(event));
    }

    _onDeckSetting(key) {
        if (key === DeckKey.REQUEST) {
            this._onRequest();
            return;
        }
        if (key === DeckKey.SENSITIVITY) {
            this._controller?.setSensitivity(this._settings.get_double(DeckKey.SENSITIVITY));
            return;
        }
        if (key === DeckKey.TOUCHPAD) {
            this._cancelInput();
            if (this._active && !this._settings.get_boolean(DeckKey.TOUCHPAD))
                this._leave(Runtime.INACTIVE, '');
            else
                this._applyTouchpad();
            this._refreshMenu();
            return;
        }
        if (key === DeckKey.DECK) {
            if (this._active && !this._settings.get_boolean(DeckKey.DECK))
                this._leave(Runtime.INACTIVE, '');
            this._refreshMenu();
            return;
        }
        if (key === DeckKey.MONITOR)
            this._onMonitorKey();
    }

    _onKeyboardChanged() {
        this._cancelInput();
        this._applyLook();
        if (this._active) {
            if (!this._layout())
                this._leave(Runtime.FAILED, Text.MONITOR);
        } else {
            this._applyTouchpad();
        }
    }

    _onRequest() {
        const request = parseRequest(this._settings.get_string(DeckKey.REQUEST));
        if (!isNewRequest(request, this._seenSerial))
            return;
        this._seenSerial = request.serial;
        if (request.op === Op.EXIT) {
            this._exitDeck();
            this._ack(request.serial, Ack.OK, '');
            return;
        }
        const reason = this._startBlocked();
        if (reason) {
            this._ack(request.serial, Ack.REJECTED, reason);
            return;
        }
        if (this._active) {
            this._ack(request.serial, Ack.OK, this._inputNote());
            return;
        }
        try {
            this._enter();
            if (this._active)
                this._ack(request.serial, Ack.OK, this._inputNote());
        } catch (error) {
            this._exitDeck();
            this._ack(request.serial, Ack.FAILED, `${error?.message ?? error}`);
        }
    }

    _startBlocked() {
        const shield = Main.screenShield;
        if ((shield && (shield.locked || shield.active)) || Main.sessionMode.currentMode === 'unlock-dialog')
            return Text.LOCK_BLOCK;
        if (!this._settings.get_boolean(DeckKey.TOUCHPAD))
            return Text.NEED_TOUCHPAD;
        if (!this._settings.get_boolean(DeckKey.DECK))
            return Text.NEED_DECK;
        if (!this._monitor())
            return Text.NO_MONITOR;
        return null;
    }

    _ack(serial, result, message) {
        let runtime = Runtime.INACTIVE;
        if (this._active)
            runtime = Runtime.ACTIVE;
        else if (result === Ack.FAILED)
            runtime = Runtime.FAILED;
        this._settings.set_string(DeckKey.MESSAGE, message ?? '');
        this._settings.set_string(DeckKey.RUNTIME, runtime);
        this._settings.set_string(DeckKey.ACK, formatAck(serial, result));
        this._refreshMenu();
    }

    _enter() {
        const placed = this._monitor();
        if (!placed)
            throw new Error(Text.NO_MONITOR);
        this._cancelInput();
        this._active = true;
        this._buildChrome(placed.monitor);
        if (!this._layout())
            throw new Error(Text.NO_MONITOR);
        this._applyLook();
    }

    _leave(runtime, message) {
        this._exitDeck();
        this._settings.set_string(DeckKey.RUNTIME, runtime);
        this._settings.set_string(DeckKey.MESSAGE, message);
        this._refreshMenu();
    }

    _exitDeck() {
        const claimed = this._active || this._bridge.deckClaimed;
        this._cancelInput();
        this._destroyChrome();
        if (claimed)
            this._bridge.releaseFromDeck();
        this._active = false;
        this._applyTouchpad();
    }

    _buildChrome(monitor) {
        this._actor = new St.Widget({
            style_class: Style.DECK,
            reactive: true,
            can_focus: false,
            x: monitor.x,
            y: monitor.y,
            width: monitor.width,
            height: monitor.height,
            layout_manager: new Clutter.BoxLayout({orientation: Clutter.Orientation.VERTICAL}),
        });
        this._bar = new St.BoxLayout({
            style_class: Style.BAR,
            can_focus: false,
            x_expand: true,
        });
        this._title = new St.Label({
            style_class: Style.TITLE,
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
        });
        const exit = new St.Button({
            label: 'Exit',
            style_class: Style.EXIT,
            can_focus: false,
            y_align: Clutter.ActorAlign.CENTER,
        });
        exit.connect(Signal.CLICKED, () => this._leave(Runtime.INACTIVE, ''));
        this._bar.add_child(this._title);
        this._bar.add_child(exit);
        this._keyboardSlot = new St.Widget({
            can_focus: false,
            x_expand: true,
            layout_manager: new Clutter.BinLayout(),
        });
        this._palm = new St.Widget({
            style_class: Style.PALM,
            can_focus: false,
            x_expand: true,
            y_expand: true,
            layout_manager: new Clutter.BinLayout(),
        });
        this._actor.add_child(this._bar);
        this._actor.add_child(this._keyboardSlot);
        this._actor.add_child(this._palm);
        this._actor.connect('button-press-event', () => Clutter.EVENT_STOP);
        this._actor.connect('button-release-event', () => Clutter.EVENT_STOP);
        this._actor.connect('touch-event', () => Clutter.EVENT_STOP);
        Main.layoutManager.addTopChrome(this._actor, {
            affectsStruts: Chrome.AFFECTS_STRUTS,
            trackFullscreen: Chrome.TRACK_FULLSCREEN,
        });
        const keyboard = this._bridge.claimForDeck().keyboard;
        keyboard.can_focus = false;
        this._keyboardSlot.add_child(keyboard);
        this._ensureTouchpad();
        this._palm.add_child(this._touchpad);
    }

    _destroyChrome() {
        if (!this._actor)
            return;
        const keyboard = this._bridge.keyboard;
        if (keyboard?.get_parent())
            keyboard.get_parent().remove_child(keyboard);
        if (this._touchpad?.get_parent())
            this._touchpad.get_parent().remove_child(this._touchpad);
        Main.layoutManager.removeChrome(this._actor);
        this._actor.destroy();
        this._actor = null;
        this._bar = null;
        this._title = null;
        this._keyboardSlot = null;
        this._palm = null;
    }

    _layout() {
        const placed = this._monitor();
        if (!placed || !this._actor || !this._touchpad)
            return false;
        const {monitor} = placed;
        const bands = fullscreenBands(monitor.width, monitor.height);
        this._actor.set_position(monitor.x, monitor.y);
        this._actor.set_size(monitor.width, monitor.height);
        this._bar.height = bands.bar;
        this._keyboardSlot.height = bands.keyboard;
        this._bridge.keyboard.setDeckBounds({
            width: monitor.width,
            height: monitor.height,
            maxHeight: bands.keyboard,
        });
        this._touchpad.x_expand = false;
        this._touchpad.x_align = Clutter.ActorAlign.CENTER;
        this._touchpad.y_align = Clutter.ActorAlign.CENTER;
        this._touchpad.set_size(bands.padWidth, bands.padHeight);
        this._title.text = this._titleText();
        return true;
    }

    _applyTouchpad() {
        if (this._active || this._destroyed || this._applying)
            return;
        this._applying = true;
        try {
            this._placeTouchpad();
        } finally {
            this._applying = false;
        }
    }

    _placeTouchpad() {
        if (!this._settings.get_boolean(DeckKey.TOUCHPAD)) {
            this._roomNote = '';
            this._bridge.setTouchpad(null);
            this._publishStatus();
            return;
        }
        this._ensureTouchpad();
        const monitor = Main.layoutManager.keyboardMonitor;
        const keyboard = this._bridge.keyboard;
        if (!monitor || !keyboard) {
            this._bridge.setTouchpad(null);
            return;
        }
        const panel = Main.layoutManager.panelBox?.height ?? 0;
        const height = normalTouchpadHeight({
            monitorHeight: monitor.height,
            keyboardHeight: keyboard.height,
            availableHeight: monitor.height - panel,
        });
        if (height <= 0) {
            this._roomNote = Text.ROOM;
            this._bridge.setTouchpad(null);
            this._publishStatus();
            return;
        }
        this._roomNote = '';
        this._touchpad.x_expand = true;
        this._touchpad.x_align = Clutter.ActorAlign.FILL;
        this._touchpad.set_size(monitor.width, height);
        this._bridge.setTouchpad(this._touchpad);
        this._applyLook();
        this._publishStatus();
    }

    _publishStatus() {
        if (this._active)
            return;
        const current = this._settings.get_string(DeckKey.MESSAGE);
        const managed = current === '' || current === this._lastStatus;
        if (!managed)
            return;
        const next = this._roomNote || this._inputNote();
        this._lastStatus = next;
        if (current !== next)
            this._settings.set_string(DeckKey.MESSAGE, next);
    }

    _inputNote() {
        if (this._backend === 'unavailable')
            return Text.UNAVAILABLE;
        if (this._backend === 'mock')
            return Text.MOCK;
        return '';
    }

    _titleText() {
        const layout = this._settings.get_string(Key.LAYOUT);
        const split = this._settings.get_boolean(Key.SPLIT);
        let name = '75% standard';
        if (layout === Layout.COMPACT)
            name = '60% compact';
        else if (layout === Layout.FULL)
            name = '100% full';
        let note = '';
        if (split && layout === Layout.FULL)
            note = ' · split uses the Standard key set';
        else if (split)
            note = ' · split';
        const input = this._inputNote();
        return input ? `Desktop Deck · ${name}${note} · ${input}` : `Desktop Deck · ${name}${note}`;
    }

    _applyLook() {
        const classic = this._settings.get_string(Key.LOOK) === Look.CLASSIC;
        const light = !classic && St.Settings.get().color_scheme === St.SystemColorScheme.PREFER_LIGHT;
        for (const actor of [this._actor, this._touchpad]) {
            if (!actor)
                continue;
            this._setClass(actor, Style.CLASSIC, classic);
            this._setClass(actor, Style.LIGHT, light);
        }
    }

    _setClass(actor, name, enabled) {
        if (enabled)
            actor.add_style_class_name(name);
        else
            actor.remove_style_class_name(name);
    }

    _monitor() {
        const monitors = Main.layoutManager.monitors;
        if (!monitors)
            return null;
        const stored = this._settings.get_int(DeckKey.MONITOR);
        const index = stored < 0 ? Main.layoutManager.keyboardIndex : stored;
        if (index < 0 || index >= monitors.length || !monitors[index])
            return null;
        return {index, monitor: monitors[index]};
    }

    _onMonitorKey() {
        if (!this._active)
            return;
        this._cancelInput();
        if (!this._layout())
            this._leave(Runtime.FAILED, Text.MONITOR);
    }

    _onMonitors() {
        this._cancelInput();
        if (!this._active) {
            this._applyTouchpad();
            return;
        }
        if (!this._layout())
            this._leave(Runtime.FAILED, Text.MONITOR);
    }

    _onShield() {
        if (!this._active || !Main.screenShield)
            return;
        if (!Main.screenShield.locked && !Main.screenShield.active)
            return;
        this._leave(Runtime.INACTIVE, Text.LOCK);
    }
}
