import Adw from 'gi://Adw';
import Gtk from 'gi://Gtk';
import Gdk from 'gi://Gdk';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Pango from 'gi://Pango';

import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {Key, Default, Look, Case, Corner, Layout, Mode, Click, Slots, Functions} from './lib/settings.js';
import {hex} from './lib/palette.js';
import {DeckKey, Op, Runtime} from './lib/deck/keys.js';
import {formatRequest, nextRequestSerial} from './lib/deck/request.js';

const Label = Object.freeze({
    PAGE: 'Touch Board',
    APPEARANCE: 'Appearance',
    LAYOUT_ROW: 'Layout',
    LAYOUT_SUBTITLE: 'Which key block to show',
    SPLIT_ROW: 'Split keyboard',
    SPLIT_SUBTITLE: 'Hold Hide on the keyboard to switch',
    LOOK_ROW: 'Style',
    LOOK_SUBTITLE: 'Overall look of the keyboard',
    FONT_ROW: 'Key font',
    FONT_SUBTITLE: 'Typeface for the key glyphs',
    FONT_RESET: 'Use the default font',
    ACCENT_ROW: 'System accent colour',
    ACCENT_SUBTITLE: 'Engaged modifiers use the GNOME accent',
    COLOR_ROW: 'Engaged colour',
    COLOR_SUBTITLE: 'Custom colour of an engaged modifier',
    CASE_ROW: 'Label case',
    CASE_SUBTITLE: 'Letter case of the key labels',
    CORNER_ROW: 'Key corners',
    CORNER_SUBTITLE: 'Roundness of the key corners',
    ROUNDED_ROW: 'Keyboard corners',
    ROUNDED_SUBTITLE: 'Round the keyboard’s top corners',
    HEIGHT_ROW: 'Height',
    HEIGHT_SUBTITLE: 'Percent of the shorter screen edge',
    SPACING_ROW: 'Key spacing',
    SPACING_SUBTITLE: 'Gap between keys, percent of default',
    GLYPH_ROW: 'Font size',
    GLYPH_SUBTITLE: 'Key glyph font size, percent of default',
    BEHAVIOUR: 'Behaviour',
    MODE_ROW: 'Modifier keys',
    MODE_SUBTITLE: 'How the modifier keys and Fn respond to a tap',
    ACCENTS_ROW: 'Accent popup',
    ACCENTS_SUBTITLE: 'Long-press a letter for accented variants',
    SOUND: 'Sound',
    CLICK_ROW: 'Key click',
    CLICK_SUBTITLE: 'Play a sound on each key tap',
    VARIANT_ROW: 'Click sound',
    VARIANT_SUBTITLE: 'Which click to play',
    VOLUME_ROW: 'Click volume',
    VOLUME_SUBTITLE: 'Loudness, percent of full scale',
    FUNCTION_GROUP: 'Function row',
    FUNCTION_HINT: 'Reassign F1-F12 to standard functions',
    OVERRIDES_ROW: 'Overrides',
    DEFAULT: 'Default',
});

const Looks = Object.freeze([
    {id: Look.MODERN, name: 'Modern'},
    {id: Look.CLASSIC, name: 'Classic'},
]);

const Cases = Object.freeze([
    {id: Case.LOWER, name: 'lowercase'},
    {id: Case.TITLE, name: 'Titlecase'},
    {id: Case.UPPER, name: 'UPPERCASE'},
]);

const Corners = Object.freeze([
    {id: Corner.SHARP, name: 'Sharp'},
    {id: Corner.SOFT, name: 'Soft'},
    {id: Corner.ROUND, name: 'Round'},
]);

const Layouts = Object.freeze([
    {id: Layout.COMPACT, name: '60% compact'},
    {id: Layout.STANDARD, name: '75% standard'},
    {id: Layout.FULL, name: '100% full'},
]);

const Modes = Object.freeze([
    {id: Mode.HOLD, name: 'Hold'},
    {id: Mode.LATCH, name: 'Latch'},
    {id: Mode.TOGGLE, name: 'Toggle'},
]);

const Clicks = Object.freeze([
    {id: Click.THOCK, name: 'Thock'},
    {id: Click.CLICK, name: 'Click'},
    {id: Click.TAP, name: 'Tap'},
]);

const Icon = Object.freeze({PAGE: 'preferences-desktop-keyboard-symbolic', RESET: 'edit-clear-symbolic'});

const Accent = Object.freeze({SINCE: 6});

const Property = Object.freeze({
    ACTIVE: 'active',
    VALUE: 'value',
    SENSITIVE: 'sensitive',
});

const Signal = Object.freeze({
    CHANGED: 'changed::',
    CLOSE: 'close-request',
    SELECTED: 'notify::selected',
    FONT: 'notify::font-desc',
    RGBA: 'notify::rgba',
    ACTIVE: 'notify::active',
    CLICKED: 'clicked',
});

const DeckLabel = Object.freeze({
    GROUP: 'Touchpad / Desktop Deck',
    GROUP_HINT: 'Height still sizes only the key block. The touchpad is added below it and is included in window lift. Full layout with Split keeps the upstream Standard key set. Desktop Deck starts only from the button below.',
    TOUCHPAD: 'Enable touchpad',
    TOUCHPAD_HINT: 'Add a touchpad under the current layout',
    DECK: 'Enable Desktop Deck',
    DECK_HINT: 'Allow a manual full-screen deck. This does not enter it',
    SENSITIVITY: 'Touchpad sensitivity',
    SENSITIVITY_HINT: 'Scales pointer movement, from 0.5 to 2.0',
    MONITOR: 'Desktop Deck monitor',
    MONITOR_HINT: 'Does not follow a newly connected display',
    KEYBOARD_MONITOR: 'Keyboard monitor',
    STATUS: 'Desktop Deck',
    START: 'Start',
    EXIT: 'Exit',
    NEED_TOUCHPAD: 'Enable the touchpad first',
    NEED_DECK: 'Enable Desktop Deck first',
    NOT_RUNNING: 'Touch Board is not running',
    NO_REPLY: 'Touch Board did not respond. Enable the extension and log in again.',
    NEED_TOUCHPAD_HINT: 'Enable the touchpad before starting',
    NEED_DECK_HINT: 'Turn on Enable Desktop Deck before starting',
    SESSION_HINT: 'Enable the Touch Board extension, then log in again if this stays idle',
});

const Wait = Object.freeze({ACK_MS: 1500});

export default class TouchBoardPreferences extends ExtensionPreferences {
    _ackSource = 0;

    async fillPreferencesWindow(window) {
        const settings = this.getSettings();
        const ids = [];
        const watch = (key, sync) => {
            ids.push(settings.connect(`${Signal.CHANGED}${key}`, sync));
            sync();
        };
        window.connect(Signal.CLOSE, () => {
            ids.forEach(id => settings.disconnect(id));
            if (this._ackSource) {
                GLib.source_remove(this._ackSource);
                this._ackSource = 0;
            }
        });

        const page = new Adw.PreferencesPage({title: Label.PAGE, icon_name: Icon.PAGE});
        page.add(this._appearance(settings, watch));
        page.add(this._behaviour(settings, watch));
        page.add(this._deck(settings, watch, window));
        page.add(this._sound(settings, watch));
        page.add(this._functionRow(settings, watch));
        window.add(page);
    }

    _appearance(settings, watch) {
        const group = new Adw.PreferencesGroup({title: Label.APPEARANCE});
        group.add(this._combo(settings, watch, Key.LAYOUT, Label.LAYOUT_ROW, Label.LAYOUT_SUBTITLE, Layouts));
        group.add(this._switch(settings, Key.SPLIT, Label.SPLIT_ROW, Label.SPLIT_SUBTITLE));
        group.add(this._combo(settings, watch, Key.LOOK, Label.LOOK_ROW, Label.LOOK_SUBTITLE, Looks));
        group.add(this._spin(settings, Key.HEIGHT, Label.HEIGHT_ROW, Label.HEIGHT_SUBTITLE, 1, 5));
        group.add(this._spin(settings, Key.SPACING, Label.SPACING_ROW, Label.SPACING_SUBTITLE, 1, 5));
        group.add(this._spin(settings, Key.GLYPH_SIZE, Label.GLYPH_ROW, Label.GLYPH_SUBTITLE, 1, 5));
        group.add(this._font(settings, watch));
        group.add(this._combo(settings, watch, Key.CASE, Label.CASE_ROW, Label.CASE_SUBTITLE, Cases));
        group.add(this._combo(settings, watch, Key.CORNER, Label.CORNER_ROW, Label.CORNER_SUBTITLE, Corners));
        group.add(this._switch(settings, Key.ROUNDED, Label.ROUNDED_ROW, Label.ROUNDED_SUBTITLE));
        this._color(settings, watch).forEach(row => group.add(row));
        return group;
    }

    _font(settings, watch) {
        const button = new Gtk.FontDialogButton({
            dialog: new Gtk.FontDialog(),
            level: Gtk.FontLevel.FAMILY,
            valign: Gtk.Align.CENTER,
        });

        const reset = new Gtk.Button({
            icon_name: Icon.RESET,
            tooltip_text: Label.FONT_RESET,
            valign: Gtk.Align.CENTER,
            css_classes: ['flat'],
        });
        const fallback = button.get_pango_context().get_font_map().get_family(Default.FAMILY)
            ? Default.FAMILY
            : Pango.FontDescription.from_string(Gtk.Settings.get_default().gtk_font_name).get_family();
        let shown = '';

        watch(Key.FONT, () => {
            const family = settings.get_string(Key.FONT);
            reset.sensitive = family !== '';
            shown = family || fallback;
            const desc = new Pango.FontDescription();
            desc.set_family(shown);
            button.set_font_desc(desc);
        });
        button.connect(Signal.FONT, () => {
            const family = button.get_font_desc().get_family();
            if (family !== shown)
                settings.set_string(Key.FONT, family);
        });
        reset.connect(Signal.CLICKED, () => settings.set_string(Key.FONT, ''));

        const row = new Adw.ActionRow({title: Label.FONT_ROW, subtitle: Label.FONT_SUBTITLE});
        row.add_suffix(reset);
        row.add_suffix(button);
        row.activatable_widget = button;
        return row;
    }

    _behaviour(settings, watch) {
        const group = new Adw.PreferencesGroup({title: Label.BEHAVIOUR});
        group.add(this._combo(settings, watch, Key.MODE, Label.MODE_ROW, Label.MODE_SUBTITLE, Modes));
        group.add(this._switch(settings, Key.ACCENTS, Label.ACCENTS_ROW, Label.ACCENTS_SUBTITLE));
        return group;
    }

    _sound(settings, watch) {
        const group = new Adw.PreferencesGroup({title: Label.SOUND});
        const variant = this._combo(settings, watch, Key.SOUND, Label.VARIANT_ROW, Label.VARIANT_SUBTITLE, Clicks);
        const volume = this._spin(settings, Key.VOLUME, Label.VOLUME_ROW, Label.VOLUME_SUBTITLE, 5, 10);
        settings.bind(Key.CLICK, variant, Property.SENSITIVE, Gio.SettingsBindFlags.GET);
        settings.bind(Key.CLICK, volume, Property.SENSITIVE, Gio.SettingsBindFlags.GET);

        group.add(this._switch(settings, Key.CLICK, Label.CLICK_ROW, Label.CLICK_SUBTITLE));
        group.add(variant);
        group.add(volume);
        return group;
    }

    _combo(settings, watch, key, title, subtitle, entries) {
        const row = new Adw.ComboRow({
            title,
            subtitle,
            model: Gtk.StringList.new(entries.map(entry => entry.name)),
        });
        watch(key, () => {
            const current = settings.get_string(key);
            row.set_selected(entries.findIndex(entry => entry.id === current));
        });
        row.connect(Signal.SELECTED, () => settings.set_string(key, entries[row.get_selected()].id));
        return row;
    }

    _spin(settings, key, title, subtitle, step, page) {
        const [, [lower, upper]] = settings.settings_schema.get_key(key).get_range().recursiveUnpack();
        const row = new Adw.SpinRow({
            title,
            subtitle,
            adjustment: new Gtk.Adjustment({lower, upper, step_increment: step, page_increment: page}),
        });
        settings.bind(key, row, Property.VALUE, Gio.SettingsBindFlags.DEFAULT);
        return row;
    }

    _switch(settings, key, title, subtitle) {
        const row = new Adw.SwitchRow({title, subtitle});
        settings.bind(key, row, Property.ACTIVE, Gio.SettingsBindFlags.DEFAULT);
        return row;
    }

    _color(settings, watch) {
        const button = new Gtk.ColorDialogButton({
            dialog: new Gtk.ColorDialog({with_alpha: false}),
            valign: Gtk.Align.CENTER,
        });

        const system = new Adw.SwitchRow({title: Label.ACCENT_ROW, subtitle: Label.ACCENT_SUBTITLE});
        const row = new Adw.ActionRow({title: Label.COLOR_ROW, subtitle: Label.COLOR_SUBTITLE});
        row.add_suffix(button);
        row.activatable_widget = button;

        button.set_rgba(this._accent());
        const picked = () => {
            const colour = button.get_rgba();
            return `#${[colour.red, colour.green, colour.blue]
                .map(channel => Math.round(channel * 255).toString(16).padStart(2, '0'))
                .join('')}`;
        };
        const store = value => {
            if (value !== (hex(settings.get_string(Key.COLOR)) ?? ''))
                settings.set_string(Key.COLOR, value);
        };

        watch(Key.COLOR, () => {
            const custom = hex(settings.get_string(Key.COLOR));
            if (custom) {
                const rgba = new Gdk.RGBA();
                rgba.parse(custom);
                button.set_rgba(rgba);
            }
            system.active = !custom;
            row.sensitive = Boolean(custom);
        });
        button.connect(Signal.RGBA, () => {
            if (!system.active)
                store(picked());
        });
        system.connect(Signal.ACTIVE, () => store(system.active ? '' : picked()));

        return [system, row];
    }

    _accent() {
        if (Adw.MINOR_VERSION >= Accent.SINCE)
            return Adw.StyleManager.get_default().get_accent_color_rgba();
        const rgba = new Gdk.RGBA();
        rgba.parse(Default.ACCENT);
        return rgba;
    }

    _functionRow(settings, watch) {
        const group = new Adw.PreferencesGroup({
            title: Label.FUNCTION_GROUP,
            description: Label.FUNCTION_HINT,
        });
        const expander = new Adw.ExpanderRow({title: Label.OVERRIDES_ROW});
        group.add(expander);

        const names = [Label.DEFAULT, ...Functions.map(entry => entry.name)];
        const rows = Slots.map(slot => {
            const row = new Adw.ComboRow({title: slot.label, model: Gtk.StringList.new(names)});
            expander.add_row(row);
            return row;
        });

        watch(Key.FKEYS, () => {
            const stored = settings.get_value(Key.FKEYS).deep_unpack();
            Slots.forEach((slot, i) => rows[i].set_selected(Functions.findIndex(entry => entry.id === stored[slot.id]) + 1));
        });

        Slots.forEach((slot, i) => rows[i].connect(Signal.SELECTED, () => {
            const stored = settings.get_value(Key.FKEYS).deep_unpack();
            const index = rows[i].get_selected();
            const id = index === 0 ? undefined : Functions[index - 1].id;
            if (stored[slot.id] === id)
                return;
            if (id)
                stored[slot.id] = id;
            else
                delete stored[slot.id];
            settings.set_value(Key.FKEYS, new GLib.Variant('a{ss}', stored));
        }));

        return group;
    }

    _deck(settings, watch, window) {
        const group = new Adw.PreferencesGroup({
            title: DeckLabel.GROUP,
            description: DeckLabel.GROUP_HINT,
        });
        group.add(this._switch(settings, DeckKey.TOUCHPAD, DeckLabel.TOUCHPAD, DeckLabel.TOUCHPAD_HINT));
        group.add(this._switch(settings, DeckKey.DECK, DeckLabel.DECK, DeckLabel.DECK_HINT));
        group.add(this._sensitivity(settings));
        group.add(this._monitors(settings, watch));
        group.add(this._deckActions(settings, watch, window));
        return group;
    }

    _sensitivity(settings) {
        const key = DeckKey.SENSITIVITY;
        const [, [lower, upper]] = settings.settings_schema.get_key(key).get_range().recursiveUnpack();
        const row = new Adw.SpinRow({
            title: DeckLabel.SENSITIVITY,
            subtitle: DeckLabel.SENSITIVITY_HINT,
            digits: 1,
            adjustment: new Gtk.Adjustment({
                lower,
                upper,
                step_increment: 0.1,
                page_increment: 0.5,
            }),
        });
        settings.bind(key, row, Property.VALUE, Gio.SettingsBindFlags.DEFAULT);
        settings.bind(DeckKey.TOUCHPAD, row, Property.SENSITIVE, Gio.SettingsBindFlags.GET);
        return row;
    }

    _monitors(settings, watch) {
        const labels = [DeckLabel.KEYBOARD_MONITOR];
        const display = Gdk.Display.get_default();
        const monitors = display?.get_monitors() ?? null;
        const count = monitors ? monitors.get_n_items() : 0;
        for (let index = 0; index < count; index++)
            labels.push(this._monitorLabel(monitors.get_item(index), index));
        const row = new Adw.ComboRow({
            title: DeckLabel.MONITOR,
            subtitle: DeckLabel.MONITOR_HINT,
            model: Gtk.StringList.new(labels),
        });
        watch(DeckKey.MONITOR, () => {
            const stored = settings.get_int(DeckKey.MONITOR);
            const selected = stored < 0 ? 0 : stored + 1;
            row.set_selected(selected < labels.length ? selected : 0);
        });
        row.connect(Signal.SELECTED, () => {
            const selected = row.get_selected();
            const index = selected <= 0 ? -1 : selected - 1;
            if (settings.get_int(DeckKey.MONITOR) !== index)
                settings.set_int(DeckKey.MONITOR, index);
        });
        return row;
    }

    _monitorLabel(monitor, index) {
        const geometry = monitor.get_geometry();
        let name = `Monitor ${index}`;
        if (typeof monitor.get_connector === 'function' && monitor.get_connector())
            name = monitor.get_connector();
        const model = typeof monitor.get_model === 'function' ? monitor.get_model() : '';
        const detail = model ? `${name} ${model}` : name;
        return `${index}: ${detail} ${geometry.width}×${geometry.height}`;
    }

    _deckActions(settings, watch, window) {
        const row = new Adw.ActionRow({title: DeckLabel.STATUS, subtitle: Runtime.INACTIVE});
        const start = new Gtk.Button({label: DeckLabel.START, valign: Gtk.Align.CENTER});
        const exit = new Gtk.Button({label: DeckLabel.EXIT, valign: Gtk.Align.CENTER});
        row.add_suffix(start);
        row.add_suffix(exit);
        const refresh = () => {
            const touchpad = settings.get_boolean(DeckKey.TOUCHPAD);
            const enabled = settings.get_boolean(DeckKey.DECK);
            const runtime = settings.get_string(DeckKey.RUNTIME);
            const message = settings.get_string(DeckKey.MESSAGE);
            const session = settings.get_uint(DeckKey.SESSION);
            start.sensitive = touchpad && enabled;
            const state = runtime === Runtime.ACTIVE ? 'On screen' : runtime === Runtime.FAILED ? 'Failed' : 'Inactive';
            let hint = message;
            if (!touchpad)
                hint = DeckLabel.NEED_TOUCHPAD_HINT;
            else if (!enabled)
                hint = DeckLabel.NEED_DECK_HINT;
            else if (session === 0)
                hint = DeckLabel.SESSION_HINT;
            row.subtitle = hint ? `${state}. ${hint}` : state;
        };
        for (const key of [DeckKey.TOUCHPAD, DeckKey.DECK, DeckKey.RUNTIME, DeckKey.MESSAGE, DeckKey.SESSION])
            watch(key, refresh);
        const send = op => {
            if (settings.get_uint(DeckKey.SESSION) === 0) {
                window.add_toast(new Adw.Toast({title: DeckLabel.NOT_RUNNING, timeout: 3}));
                return;
            }
            if (op === Op.START && !settings.get_boolean(DeckKey.TOUCHPAD)) {
                window.add_toast(new Adw.Toast({title: DeckLabel.NEED_TOUCHPAD, timeout: 3}));
                return;
            }
            if (op === Op.START && !settings.get_boolean(DeckKey.DECK)) {
                window.add_toast(new Adw.Toast({title: DeckLabel.NEED_DECK, timeout: 3}));
                return;
            }
            const serial = nextRequestSerial(
                settings.get_string(DeckKey.REQUEST),
                settings.get_string(DeckKey.ACK));
            settings.set_string(DeckKey.REQUEST, formatRequest(serial, op));
            this._awaitAck(settings, window, serial);
        };
        start.connect(Signal.CLICKED, () => send(Op.START));
        exit.connect(Signal.CLICKED, () => send(Op.EXIT));
        return row;
    }

    _awaitAck(settings, window, serial) {
        if (this._ackSource)
            GLib.source_remove(this._ackSource);
        this._ackSource = GLib.timeout_add(GLib.PRIORITY_DEFAULT, Wait.ACK_MS, () => {
            this._ackSource = 0;
            const ack = settings.get_string(DeckKey.ACK);
            if (!ack.startsWith(`${serial}:`)) {
                window.add_toast(new Adw.Toast({title: DeckLabel.NO_REPLY, timeout: 4}));
            }
            return GLib.SOURCE_REMOVE;
        });
    }
}
