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

import { Devs } from "@utils/constants";
import definePlugin from "@utils/types";
import { findByPropsLazy } from "@webpack";
import { SelectedChannelStore, UserStore } from "@webpack/common";

import { settings } from "./settings";

const { selectVoiceChannel } = findByPropsLazy("selectVoiceChannel", "selectChannel");

let reconnectChannelId: string | undefined;

interface VoiceStateChangeEvent {
    userId: string;
    channelId?: string | null;
    oldChannelId?: string;
}

function onKeydown(e: KeyboardEvent) {
    const shortcut = settings.store.shortcut;
    if (
        e.code !== shortcut.code
        || e.repeat
        || e.ctrlKey !== shortcut.ctrlKey
        || e.altKey !== shortcut.altKey
        || e.shiftKey !== shortcut.shiftKey
        || e.metaKey !== shortcut.metaKey
    ) return;

    const target = e.target;
    if (target instanceof HTMLElement && (target.isContentEditable || target.matches("input, textarea, select"))) return;

    const channelId = SelectedChannelStore.getVoiceChannelId();
    if (!channelId || reconnectChannelId) return;

    e.preventDefault();
    e.stopPropagation();
    reconnectChannelId = channelId;
    selectVoiceChannel(null);
}

export default definePlugin({
    name: "VoiceReconnect",
    description: "Disconnect and reconnect to your current voice channel with a keybind",
    tags: ["Shortcuts", "Voice"],
    authors: [Devs.Ezzud],
    settings,

    start() {
        document.addEventListener("keydown", onKeydown);
    },

    stop() {
        document.removeEventListener("keydown", onKeydown);
        reconnectChannelId = undefined;
    },

    flux: {
        VOICE_STATE_UPDATES({ voiceStates }: { voiceStates: VoiceStateChangeEvent[]; }) {
            if (!reconnectChannelId) return;

            const userId = UserStore.getCurrentUser().id;
            const disconnectedFromTarget = voiceStates.some(state =>
                state.userId === userId
                && state.channelId == null
                && state.oldChannelId === reconnectChannelId
            );
            if (!disconnectedFromTarget) return;

            const channelId = reconnectChannelId;
            reconnectChannelId = undefined;
            selectVoiceChannel(channelId);
        }
    }
});
