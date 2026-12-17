package com.weyhall.animetracker.mobile;

import org.json.JSONObject;

public final class BridgeMessage {
    public final String type;
    public final String value;
    public final String style;
    public final boolean open;
    public final boolean playing;

    private BridgeMessage(String type, String value, String style, boolean open, boolean playing) {
        this.type = type;
        this.value = value;
        this.style = style;
        this.open = open;
        this.playing = playing;
    }

    public static BridgeMessage parse(String rawJson) {
        if (rawJson == null || rawJson.trim().isEmpty()) return null;
        try {
            JSONObject obj = new JSONObject(rawJson);
            String type = obj.optString("type", "").trim();
            if (type.isEmpty()) return null;
            return new BridgeMessage(
                    type,
                    obj.optString("value", ""),
                    obj.optString("style", "selection"),
                    obj.optBoolean("open", false),
                    obj.optBoolean("playing", false)
            );
        } catch (Exception e) {
            return null;
        }
    }
}
