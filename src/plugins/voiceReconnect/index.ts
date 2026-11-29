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

import { SettingsStore } from "@api/Settings";
import { Devs } from "@utils/constants";
import { Logger } from "@utils/Logger";
import definePlugin, { PluginNative } from "@utils/types";
import { findByPropsLazy } from "@webpack";
import { RTCConnectionStore, SelectedChannelStore, showToast } from "@webpack/common";

import { settings, type Shortcut, SHORTCUT_RECORDING_EVENT } from "./settings";

const { selectVoiceChannel } = findByPropsLazy("selectVoiceChannel", "selectChannel");
const Native = () => VencordNative.pluginHelpers.VoiceReconnect as PluginNative<typeof import("./native")>;
const logger = new Logger("VoiceReconnect");
const shortcutPath = "plugins.VoiceReconnect.shortcut";
const supportsGlobalShortcut = (IS_DISCORD_DESKTOP || IS_VESKTOP) && !window.__OVERLAY__;

let reconnectChannelId: string | undefined;
let isStarted = false;
let isGlobalShortcutRegistered = false;
let isGlobalShortcutSuspended = false;
let hasLocalShortcutListener = false;

const electronKeyCodes: Record<string, string> = {
    Space: "Space",
    ArrowUp: "Up",
    ArrowDown: "Down",
    ArrowLeft: "Left",
    ArrowRight: "Right",
    Enter: "Return",
    Escape: "Esc",
    Backspace: "Backspace",
    Delete: "Delete",
    Insert: "Insert",
    Tab: "Tab",
    Home: "Home",
    End: "End",
    PageUp: "PageUp",
    PageDown: "PageDown",
    Backquote: "`",
    Minus: "-",
    Equal: "=",
    BracketLeft: "[",
    BracketRight: "]",
    Backslash: "\\",
    Semicolon: ";",
    Comma: ",",
    Period: ".",
    Slash: "/",
    NumpadAdd: "numadd",
    NumpadSubtract: "numsub",
    NumpadMultiply: "nummult",
    NumpadDivide: "numdiv",
    NumpadDecimal: "numdec",
    NumpadEnter: "Return",
    NumpadEqual: "=",
    NumpadComma: ",",
    CapsLock: "Capslock",
    NumLock: "Numlock",
    ScrollLock: "Scrolllock",
    PrintScreen: "PrintScreen",
    AudioVolumeUp: "VolumeUp",
    AudioVolumeDown: "VolumeDown",
    AudioVolumeMute: "VolumeMute",
    MediaTrackNext: "MediaNextTrack",
    MediaTrackPrevious: "MediaPreviousTrack",
    MediaStop: "MediaStop",
    MediaPlayPause: "MediaPlayPause"
};

function getElectronAccelerator(shortcut: Shortcut) {
    let key = electronKeyCodes[shortcut.code];

    if (!key && /^Key[A-Z]$/.test(shortcut.code))
        key = shortcut.code.slice(3);
    else if (!key && /^Digit[0-9]$/.test(shortcut.code))
        key = shortcut.code.slice(5);
    else if (!key && /^Numpad[0-9]$/.test(shortcut.code))
        key = shortcut.code.slice(6).replace(/^/, "num");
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

function setLocalShortcutListener(enabled: boolean) {
    if (enabled === hasLocalShortcutListener) return;
    hasLocalShortcutListener = enabled;

    if (enabled)
        document.addEventListener("keydown", onKeydown);
    else
        document.removeEventListener("keydown", onKeydown);
}

async function updateGlobalShortcut() {
    isGlobalShortcutSuspended = false;
    const accelerator = getElectronAccelerator(settings.store.shortcut);

    try {
        const registered = await Native().setGlobalShortcut(accelerator);
        if (!isStarted) return;

        isGlobalShortcutRegistered = !!accelerator && registered;
        setLocalShortcutListener(!isGlobalShortcutRegistered);

        if (!accelerator) {
            showToast({ text: "This key cannot be registered as a global shortcut.", variant: "critical" });
        } else if (!registered) {
            showToast({ text: `Could not register ${accelerator} globally; it may already be in use.`, variant: "critical" });
        }
    } catch (error) {
        logger.error("Failed to register global shortcut", error);
        if (!isStarted) return;

        isGlobalShortcutRegistered = false;
        setLocalShortcutListener(true);
        showToast({ text: "Failed to register the global shortcut. See the console for details.", variant: "critical" });
    }
}

function onShortcutSettingChanged() {
    void updateGlobalShortcut();
}

function onShortcutRecordingChange(event: Event) {
    const { detail: isRecording } = event as CustomEvent<boolean>;
    if (isRecording) {
        if (!isGlobalShortcutRegistered) return;

        isGlobalShortcutSuspended = true;
        isGlobalShortcutRegistered = false;
        setLocalShortcutListener(false);
        void Native().setGlobalShortcut(null).catch(error => {
            logger.error("Failed to pause global shortcut for recording", error);
            isGlobalShortcutSuspended = false;
            void updateGlobalShortcut();
        });
    } else if (isGlobalShortcutSuspended) {
        isGlobalShortcutSuspended = false;
        void updateGlobalShortcut();
    }
}

function reconnectAfterDisconnect() {
    const channelId = reconnectChannelId;
    if (!channelId) return;
    console.log("[VoiceReconnect] Reconnecting voice channel...");

    const currentChannelId = SelectedChannelStore.getVoiceChannelId();
    if (currentChannelId && currentChannelId !== channelId) {
        reconnectChannelId = undefined;
        return;
    }

    if (!RTCConnectionStore.isDisconnected()) return;

    reconnectChannelId = undefined;
    selectVoiceChannel(channelId);
}

function reconnectCurrentChannel() {
    const channelId = SelectedChannelStore.getVoiceChannelId();
    if (!channelId || reconnectChannelId) return;

    console.log("[VoiceReconnect] Key pressed, trying to disconnect from voice channel");
    reconnectChannelId = channelId;
    selectVoiceChannel(null);
}

function onKeydown(e: KeyboardEvent) {
    if (isGlobalShortcutRegistered) return;

    const { shortcut } = settings.store;
    if (
        e.code !== shortcut.code
        || e.repeat
        || e.ctrlKey !== shortcut.ctrlKey
        || e.altKey !== shortcut.altKey
        || e.shiftKey !== shortcut.shiftKey
        || e.metaKey !== shortcut.metaKey
    ) return;

    const { target } = e;
    if (target instanceof HTMLElement && (target.isContentEditable || target.matches("input, textarea, select"))) return;

    const channelId = SelectedChannelStore.getVoiceChannelId();
    if (!channelId || reconnectChannelId) return;

    e.preventDefault();
    e.stopPropagation();
    reconnectCurrentChannel();
}

export default definePlugin({
    name: "VoiceReconnect",
    description: "Disconnect and reconnect to your current voice channel with a keybind, global on desktop",
    tags: ["Shortcuts", "Voice"],
    authors: [Devs.Ezzud],
    settings,

    start() {
        isStarted = true;

        if (supportsGlobalShortcut) {
            SettingsStore.addChangeListener(shortcutPath, onShortcutSettingChanged);
            window.addEventListener(SHORTCUT_RECORDING_EVENT, onShortcutRecordingChange);
            void updateGlobalShortcut();
        } else {
            setLocalShortcutListener(true);
        }
    },

    stop() {
        isStarted = false;
        setLocalShortcutListener(false);
        reconnectChannelId = undefined;

        if (supportsGlobalShortcut) {
            SettingsStore.removeChangeListener(shortcutPath, onShortcutSettingChanged);
            window.removeEventListener(SHORTCUT_RECORDING_EVENT, onShortcutRecordingChange);
            isGlobalShortcutSuspended = false;
            void Native().setGlobalShortcut(null).catch(error => logger.error("Failed to unregister global shortcut", error));
        }
    },

    onGlobalShortcut() {
        if (!isStarted) return;

        const { activeElement } = document;
        if (document.hasFocus() && activeElement instanceof HTMLElement) {
            if (
                activeElement.isContentEditable
                || activeElement.matches("input, textarea, select")
                || activeElement.closest("[data-voice-reconnect-shortcut]")
            ) return;
        }

        reconnectCurrentChannel();
    },

    flux: {
        VOICE_CHANNEL_SELECT() {
            queueMicrotask(reconnectAfterDisconnect);
        },

        RTC_CONNECTION_STATE() {
            queueMicrotask(reconnectAfterDisconnect);
        }
    }
});
