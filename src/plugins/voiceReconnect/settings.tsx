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

import { definePluginSettings } from "@api/Settings";
import { Button } from "@components/Button";
import { Flex } from "@components/Flex";
import { Paragraph } from "@components/Paragraph";
import { OptionType, type PluginSettingComponentProps } from "@utils/types";
import { useEffect, useState } from "@webpack/common";

export interface Shortcut {
    code: string;
    ctrlKey: boolean;
    altKey: boolean;
    shiftKey: boolean;
    metaKey: boolean;
}

export const SHORTCUT_RECORDING_EVENT = "vencord:voice-reconnect-shortcut-recording";

const defaultShortcut: Shortcut = {
    code: "F8",
    ctrlKey: false,
    altKey: false,
    shiftKey: false,
    metaKey: false
};

function formatShortcut(shortcut: Shortcut) {
    const modifiers = [
        shortcut.ctrlKey && "Ctrl",
        shortcut.altKey && "Alt",
        shortcut.shiftKey && "Shift",
        shortcut.metaKey && "Meta"
    ].filter(Boolean);

    const key = shortcut.code.startsWith("Key")
        ? shortcut.code.slice(3)
        : shortcut.code.startsWith("Digit")
            ? shortcut.code.slice(5)
            : shortcut.code;

    return [...modifiers, key].join(" + ");
}

function ShortcutSetting({ setValue }: PluginSettingComponentProps) {
    const [recording, setRecording] = useState(false);
    const { shortcut } = settings.use(["shortcut"]);

    useEffect(() => {
        if (!recording) return;

        window.dispatchEvent(new CustomEvent(SHORTCUT_RECORDING_EVENT, { detail: true }));

        function onKeydown(e: KeyboardEvent) {
            if (["Control", "Alt", "Shift", "Meta"].includes(e.key)) return;

            e.preventDefault();
            e.stopPropagation();

            if (e.key === "Escape") {
                setRecording(false);
                return;
            }

            if (!e.code) return;

            const nextShortcut = {
                code: e.code,
                ctrlKey: e.ctrlKey,
                altKey: e.altKey,
                shiftKey: e.shiftKey,
                metaKey: e.metaKey
            };
            setValue(nextShortcut);
            setRecording(false);
        }

        document.addEventListener("keydown", onKeydown, true);
        return () => {
            document.removeEventListener("keydown", onKeydown, true);
            window.dispatchEvent(new CustomEvent(SHORTCUT_RECORDING_EVENT, { detail: false }));
        };
    }, [recording, setValue]);

    return (
        <Flex flexDirection="column" gap="0.5em">
            <Paragraph>Shortcut to disconnect and reconnect to your current voice channel. It also works while Discord is unfocused on desktop.</Paragraph>
            <Flex gap="0.5em">
                <Button
                    variant="secondary"
                    data-voice-reconnect-shortcut
                    onClick={() => setRecording(true)}
                >
                    {recording ? "Press a shortcut..." : formatShortcut(shortcut)}
                </Button>
                <Button
                    variant="secondary"
                    onClick={() => {
                        setValue(defaultShortcut);
                        setRecording(false);
                    }}
                >
                    Reset
                </Button>
            </Flex>
        </Flex>
    );
}

export const settings = definePluginSettings({
    shortcut: {
        type: OptionType.COMPONENT,
        default: defaultShortcut,
        component: ShortcutSetting
    }
});
