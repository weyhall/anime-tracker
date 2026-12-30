package com.weyhall.animetracker.tv;

import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.widget.ImageView;
import android.widget.TextView;

import androidx.annotation.NonNull;
import androidx.recyclerview.widget.RecyclerView;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

public class IptvAdapter extends RecyclerView.Adapter<IptvAdapter.ChannelVH> {
    public interface OnChannelActionListener {
        void onChannelClick(IptvModels.IptvChannel channel, int position);
        void onChannelLongClick(IptvModels.IptvChannel channel, int position);
    }

    private final List<IptvModels.IptvChannel> items = new ArrayList<>();
    private final Set<String> favorites = new HashSet<>();
    private java.util.Map<String, List<IptvModels.EpgProgram>> epgMap = null;
    private float fontScale = 1.0f;
    private final ImageLoader imageLoader;
    private final OnChannelActionListener listener;

    public IptvAdapter(ImageLoader imageLoader, OnChannelActionListener listener) {
        this.imageLoader = imageLoader;
        this.listener = listener;
    }

    public void setFontScale(float scale) {
        this.fontScale = Math.max(0.85f, Math.min(1.45f, scale));
        notifyDataSetChanged();
    }

    public void setEpgMap(java.util.Map<String, List<IptvModels.EpgProgram>> epgMap) {
        this.epgMap = epgMap;
        notifyDataSetChanged();
    }

    public void submitList(List<IptvModels.IptvChannel> channels, Set<String> favKeys) {
        items.clear();
        if (channels != null) items.addAll(channels);
        favorites.clear();
        if (favKeys != null) favorites.addAll(favKeys);
        notifyDataSetChanged();
    }

    public void setFavorites(Set<String> favKeys) {
        favorites.clear();
        if (favKeys != null) favorites.addAll(favKeys);
        notifyDataSetChanged();
    }

    public ArrayList<IptvModels.IptvChannel> getSnapshot() {
        return new ArrayList<>(items);
    }

    @NonNull
    @Override
    public ChannelVH onCreateViewHolder(@NonNull ViewGroup parent, int viewType) {
        View v = LayoutInflater.from(parent.getContext()).inflate(R.layout.item_iptv_channel, parent, false);
        return new ChannelVH(v);
    }

    @Override
    public void onBindViewHolder(@NonNull final ChannelVH h, int position) {
        final IptvModels.IptvChannel ch = items.get(position);
        h.name.setText(String.format(java.util.Locale.US, "%03d  %s", position + 1, ch.name));
        h.name.setTextSize(15f * fontScale);
        h.meta.setTextSize(12f * fontScale);
        int lineCount = ch.urls != null ? ch.urls.size() : 0;
        IptvModels.EpgNowNext epg = IptvModels.lookupEpg(epgMap, ch);
        String cuTag = ch.supportsCatchup() ? " · 回看" : "";
        if (epg != null && epg.current != null && epg.current.title != null && !epg.current.title.isEmpty()) {
            h.meta.setText("正在播：" + epg.current.title + cuTag);
        } else {
            h.meta.setText(ch.group + " · " + lineCount + " 条线路" + cuTag);
        }
        String mono = ch.name != null && !ch.name.isEmpty() ? ch.name.substring(0, Math.min(2, ch.name.length())) : "TV";
        h.mono.setText(mono);
        if (ch.logo != null && !ch.logo.isEmpty()) {
            h.logo.setVisibility(View.VISIBLE);
            imageLoader.load(h.logo, ch.logo, 96);
        } else {
            h.logo.setTag("");
            h.logo.setImageBitmap(null);
            h.logo.setVisibility(View.GONE);
        }
        h.fav.setVisibility(favorites.contains(ch.favKey()) ? View.VISIBLE : View.GONE);

        h.itemView.setOnFocusChangeListener(new View.OnFocusChangeListener() {
            @Override
            public void onFocusChange(View v, boolean hasFocus) {
                float s = hasFocus ? 1.04f : 1.0f;
                v.setScaleX(s);
                v.setScaleY(s);
            }
        });

        h.itemView.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                int pos = h.getBindingAdapterPosition();
                if (pos >= 0 && pos < items.size() && listener != null) {
                    listener.onChannelClick(items.get(pos), pos);
                }
            }
        });

        h.itemView.setOnLongClickListener(new View.OnLongClickListener() {
            @Override
            public boolean onLongClick(View v) {
                int pos = h.getBindingAdapterPosition();
                if (pos >= 0 && pos < items.size() && listener != null) {
                    listener.onChannelLongClick(items.get(pos), pos);
                    return true;
                }
                return false;
            }
        });
    }

    @Override
    public int getItemCount() {
        return items.size();
    }

    static final class ChannelVH extends RecyclerView.ViewHolder {
        final TextView mono;
        final ImageView logo;
        final TextView name;
        final TextView meta;
        final TextView fav;

        ChannelVH(@NonNull View v) {
            super(v);
            mono = v.findViewById(R.id.tvChannelMono);
            logo = v.findViewById(R.id.ivChannelLogo);
            name = v.findViewById(R.id.tvChannelName);
            meta = v.findViewById(R.id.tvChannelMeta);
            fav = v.findViewById(R.id.tvChannelFav);
        }
    }
}
