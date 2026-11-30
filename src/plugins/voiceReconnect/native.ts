/*
 * Vencord, a modification for Discord's desktop app
 * Copyright (c) 2026 Vendicated and contributors
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program.  If not, see <https://www.gnu.org/licenses/>.
*/

import { globalShortcut, type IpcMainInvokeEvent, type WebContents } from "electron";

import type { Shortcut } from "./settings";

let registeredAccelerator: string | undefined;
let renderer: WebContents | undefined;

const electronKeyCodes: Record<string, string> = {
    Space: "Space", ArrowUp: "Up", ArrowDown: "Down", ArrowLeft: "Left", ArrowRight: "Right",
    Enter: "Return", Escape: "Esc", Backspace: "Backspace", Delete: "Delete", Insert: "Insert", Tab: "Tab",
    Home: "Home", End: "End", PageUp: "PageUp", PageDown: "PageDown", PrintScreen: "PrintScreen",
    Backquote: "`", Minus: "-", Equal: "=", BracketLeft: "[", BracketRight: "]", Backslash: "\\",
    Semicolon: ";", Comma: ",", Period: ".", Slash: "/",
    NumpadAdd: "numadd", NumpadSubtract: "numsub", NumpadMultiply: "nummult", NumpadDivide: "numdiv",
    NumpadDecimal: "numdec", NumpadEnter: "Return", NumpadEqual: "=", NumpadComma: ",",
    CapsLock: "Capslock", NumLock: "Numlock", ScrollLock: "Scrolllock",
    AudioVolumeUp: "VolumeUp", AudioVolumeDown: "VolumeDown", AudioVolumeMute: "VolumeMute",
    MediaTrackNext: "MediaNextTrack", MediaTrackPrevious: "MediaPreviousTrack",
    MediaStop: "MediaStop", MediaPlayPause: "MediaPlayPause"
};

function getElectronAccelerator(shortcut: Shortcut) {
    let key = electronKeyCodes[shortcut.code];

    if (!key && /^Key[A-Z]$/.test(shortcut.code))
        key = shortcut.code.slice(3);
    else if (!key && /^Digit[0-9]$/.test(shortcut.code))
        key = shortcut.code.slice(5);
    else if (!key && /^Numpad[0-9]$/.test(shortcut.code))
        key = `num${shortcut.code.slice(6)}`;
    else if (!key && /^F([1-9]|1[0-9]|2[0-4])$/.test(shortcut.code))
        key = shortcut.code;

    if (!key) return null;

    const modifiers = [
        shortcut.ctrlKey && "Control",
        shortcut.altKey && "Alt",
        shortcut.shiftKey && "Shift",
        shortcut.metaKey && "Super"
    ].filter(Boolean);

    return [...modifiers, key === "+" ? "Plus" : key].join("+");
}

export function setGlobalShortcut(event: IpcMainInvokeEvent, shortcut: Shortcut | null) {
    if (registeredAccelerator) globalShortcut.unregister(registeredAccelerator);
    registeredAccelerator = undefined;
    renderer = undefined;

    if (!shortcut) return { accelerator: null, registered: true };

    const accelerator = getElectronAccelerator(shortcut);
    if (!accelerator) return { accelerator: null, registered: false };

    const { sender } = event;
    if (sender.isDestroyed()) return { accelerator, registered: false };

    try {
        const registered = globalShortcut.register(accelerator, () => {
            if (!renderer || renderer.isDestroyed()) return;

            void renderer.executeJavaScript("Vencord.Plugins.plugins.VoiceReconnect.onGlobalShortcut()")
                .catch(error => console.error("[VoiceReconnect] Failed to trigger global shortcut", error));
        });

        if (registered) {
            registeredAccelerator = accelerator;
            renderer = sender;
        }

        return { accelerator, registered };
    } catch (error) {
        console.error("[VoiceReconnect] Failed to register global shortcut", error);
        renderer = undefined;
        return { accelerator, registered: false };
    }
}
