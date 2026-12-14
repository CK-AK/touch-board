import GLib from 'gi://GLib';

import {DisabledTouchpadController} from './disabledController.js';
import {MockTouchpadController} from './mockController.js';

const Mock = Object.freeze({ENV: 'TOUCH_BOARD_DECK_MOCK', ON: '1'});

export async function loadTouchpadController() {
    try {
        const module = await import('./input/controller.js');
        const Controller = module.TouchpadController;
        if (typeof Controller !== 'function')
            throw new Error('TouchpadController is not exported');
        return {controller: new Controller(), backend: 'controller', error: null};
    } catch (error) {
        if (GLib.getenv(Mock.ENV) === Mock.ON)
            return {controller: new MockTouchpadController(), backend: 'mock', error: null};
        return {controller: new DisabledTouchpadController(error), backend: 'unavailable', error};
    }
}
