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

import { globalShortcut } from "electron";
import type { IpcMainInvokeEvent, WebContents } from "electron";

let registeredAccelerator: string | undefined;
let renderer: WebContents | undefined;

export function setGlobalShortcut(event: IpcMainInvokeEvent, accelerator: string | null) {
    if (registeredAccelerator) globalShortcut.unregister(registeredAccelerator);
    registeredAccelerator = undefined;
    renderer = undefined;

    if (!accelerator) {
        return true;
    }

    const sender = event.sender;
    if (sender.isDestroyed()) return false;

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

        return registered;
    } catch (error) {
        console.error("[VoiceReconnect] Failed to register global shortcut", error);
        renderer = undefined;
        return false;
    }
}
