package com.weyhall.animetracker.tv;

import org.json.JSONObject;

import java.io.Serializable;
import java.util.ArrayList;
import java.util.List;

public final class IptvModels {
    private IptvModels() {
    }

    public static class IptvSource implements Serializable {
        public String id = "";
        public String name = "";
        public String url = "";

        public JSONObject toJson() {
            JSONObject o = new JSONObject();
            try {
                o.put("id", id);
                o.put("name", name);
                o.put("url", url);
            } catch (Exception ignored) {
            }
            return o;
        }

        public static IptvSource fromJson(JSONObject o) {
            if (o == null) return null;
            IptvSource s = new IptvSource();
            s.id = o.optString("id", "");
            s.name = o.optString("name", "");
            s.url = o.optString("url", "");
            return (s.id.isEmpty() || s.url.isEmpty()) ? null : s;
        }
    }

    public static class IptvChannel implements Serializable {
        public String name = "";
        public String group = "默认频道";
        public String logo = "";
        public List<String> urls = new ArrayList<>();
        public String userAgent = "";
        public String referer = "";

        public String favKey() {
            String g = group == null ? "" : group.trim();
            String n = name == null ? "" : name.trim().toLowerCase();
            return g + "|" + n;
        }
    }
}
