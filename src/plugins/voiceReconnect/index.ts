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

import { settings, SHORTCUT_RECORDING_EVENT } from "./settings";

const { selectVoiceChannel } = findByPropsLazy("selectVoiceChannel", "selectChannel");
const Native = () => VencordNative.pluginHelpers.VoiceReconnect as PluginNative<typeof import("./native")>;
const logger = new Logger("VoiceReconnect");
const enabledPath = "plugins.VoiceReconnect.enableShortcut";
const shortcutPath = "plugins.VoiceReconnect.shortcut";
const supportsGlobalShortcut = (IS_DISCORD_DESKTOP || IS_VESKTOP) && !window.__OVERLAY__;
const RECONNECT_DELAY = 150;

let reconnectChannelId: string | undefined;
let reconnectTimeout: ReturnType<typeof setTimeout> | undefined;
let isStarted = false;
let isGlobalShortcutRegistered = false;
let isGlobalShortcutSuspended = false;
let hasLocalShortcutListener = false;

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
    const { enableShortcut, shortcut } = settings.store;
    const hasShortcut = enableShortcut && !!shortcut;
    const shortcutData = hasShortcut && shortcut
        ? {
            code: shortcut.code,
            ctrlKey: shortcut.ctrlKey,
            altKey: shortcut.altKey,
            shiftKey: shortcut.shiftKey,
            metaKey: shortcut.metaKey
        }
        : null;

    try {
        const { accelerator, registered } = await Native().setGlobalShortcut(shortcutData);
        if (!isStarted) return;

        isGlobalShortcutRegistered = !!accelerator && registered;
        setLocalShortcutListener(hasShortcut && !isGlobalShortcutRegistered);

        if (hasShortcut && !accelerator) {
            showToast({ text: "This key cannot be registered as a global shortcut.", variant: "critical" });
        } else if (accelerator && !registered)
            showToast({ text: `Could not register ${accelerator} globally; it may already be in use.`, variant: "critical" });
    } catch (error) {
        logger.error("Failed to register global shortcut", error);
        if (!isStarted) return;

        isGlobalShortcutRegistered = false;
        setLocalShortcutListener(hasShortcut);
        showToast({ text: "Failed to register the global shortcut. See the console for details.", variant: "critical" });
    }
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
        return;
    }

    if (!isGlobalShortcutSuspended) return;
    isGlobalShortcutSuspended = false;
    void updateGlobalShortcut();
}

function cancelReconnect() {
    if (reconnectTimeout) clearTimeout(reconnectTimeout);
    reconnectTimeout = undefined;
    reconnectChannelId = undefined;
}

function reconnectAfterDisconnect() {
    const channelId = reconnectChannelId;
    if (!channelId) return;

    const currentChannelId = SelectedChannelStore.getVoiceChannelId();
    if (currentChannelId && currentChannelId !== channelId) {
        cancelReconnect();
        return;
    }

    if (!RTCConnectionStore.isDisconnected() || reconnectTimeout) return;

    reconnectTimeout = setTimeout(() => {
        reconnectTimeout = undefined;
        if (reconnectChannelId !== channelId) return;

        const currentChannelId = SelectedChannelStore.getVoiceChannelId();
        reconnectChannelId = undefined;
        if (!RTCConnectionStore.isDisconnected() || (currentChannelId && currentChannelId !== channelId)) return;

        selectVoiceChannel(channelId);
    }, RECONNECT_DELAY);
}

function reconnectCurrentChannel() {
    if (!settings.store.enableShortcut || !settings.store.shortcut) return false;

    const channelId = SelectedChannelStore.getVoiceChannelId();
    if (!channelId || reconnectChannelId) return false;

    reconnectChannelId = channelId;
    selectVoiceChannel(null);
    return true;
}

function onKeydown(e: KeyboardEvent) {
    if (isGlobalShortcutRegistered) return;

    const { enableShortcut, shortcut } = settings.store;
    if (!enableShortcut || !shortcut) return;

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

    if (!reconnectCurrentChannel()) return;
    e.preventDefault();
    e.stopPropagation();
}

export default definePlugin({
    name: "VoiceReconnect",
    description: "Disconnect and reconnect to your current voice channel with a keybind, works when unfocused on desktop",
    tags: ["Shortcuts", "Voice"],
    authors: [Devs.Ezzud],
    settings,

    start() {
        isStarted = true;

        if (supportsGlobalShortcut) {
            SettingsStore.addChangeListener(enabledPath, updateGlobalShortcut);
            SettingsStore.addChangeListener(shortcutPath, updateGlobalShortcut);
            window.addEventListener(SHORTCUT_RECORDING_EVENT, onShortcutRecordingChange);
            void updateGlobalShortcut();
        } else setLocalShortcutListener(true);
    },

    stop() {
        isStarted = false;
        setLocalShortcutListener(false);
        cancelReconnect();

        if (supportsGlobalShortcut) {
            SettingsStore.removeChangeListener(enabledPath, updateGlobalShortcut);
            SettingsStore.removeChangeListener(shortcutPath, updateGlobalShortcut);
            window.removeEventListener(SHORTCUT_RECORDING_EVENT, onShortcutRecordingChange);
            isGlobalShortcutSuspended = false;
            isGlobalShortcutRegistered = false;
            void Native().setGlobalShortcut(null).catch(error => logger.error("Failed to unregister global shortcut", error));
        }
    },

    onGlobalShortcut() {
        if (!isStarted) return;

        if (!settings.store.enableShortcut || !settings.store.shortcut) return;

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
