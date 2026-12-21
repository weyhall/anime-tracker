package com.weyhall.animetracker.tv;

import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.widget.ImageView;
import android.widget.TextView;

import androidx.annotation.NonNull;
import androidx.recyclerview.widget.RecyclerView;

import java.util.ArrayList;
import java.util.List;

public class PosterAdapter extends RecyclerView.Adapter<PosterAdapter.CardVH> {
    public interface OnItemClickListener {
        void onItemClick(Models.MediaItem item);
    }

    public interface OnItemLongClickListener {
        void onItemLongClick(Models.MediaItem item);
    }

    private final List<Models.MediaItem> items = new ArrayList<>();
    private final ImageLoader imageLoader;
    private final OnItemClickListener listener;
    private OnItemLongClickListener longClickListener = null;

    public PosterAdapter(ImageLoader imageLoader, OnItemClickListener listener) {
        this.imageLoader = imageLoader;
        this.listener = listener;
    }

    public void setOnItemLongClickListener(OnItemLongClickListener listener) {
        this.longClickListener = listener;
    }

    public void submitList(List<Models.MediaItem> next) {
        items.clear();
        if (next != null) items.addAll(next);
        notifyDataSetChanged();
    }

    public int appendList(List<Models.MediaItem> more) {
        if (more == null || more.isEmpty()) return 0;
        java.util.HashSet<String> seen = new java.util.HashSet<>();
        for (Models.MediaItem m : items) {
            String k = m.discoverKey();
            if (k != null && !k.isEmpty()) seen.add(k);
            if (m.title != null && !m.title.isEmpty()) seen.add("t:" + m.title);
        }
        int startPos = items.size();
        int added = 0;
        for (Models.MediaItem m : more) {
            String k = m.discoverKey();
            String tk = (m.title != null && !m.title.isEmpty()) ? "t:" + m.title : "";
            if ((k != null && !k.isEmpty() && seen.contains(k)) || (!tk.isEmpty() && seen.contains(tk))) {
                continue;
            }
            if (k != null && !k.isEmpty()) seen.add(k);
            if (!tk.isEmpty()) seen.add(tk);
            items.add(m);
            added++;
        }
        if (added > 0) {
            notifyItemRangeInserted(startPos, added);
        }
        return added;
    }

    @NonNull
    @Override
    public CardVH onCreateViewHolder(@NonNull ViewGroup parent, int viewType) {
        View v = LayoutInflater.from(parent.getContext()).inflate(R.layout.item_poster_card, parent, false);
        return new CardVH(v);
    }

    @Override
    public void onBindViewHolder(@NonNull CardVH h, int position) {
        final Models.MediaItem item = items.get(position);
        h.title.setText(item.title == null || item.title.isEmpty() ? "未命名作品" : item.title);

        if (item.isSaved) {
            String prog = item.total > 0 ? (item.watched + "/" + item.total) : (item.watched + "集");
            String meta = item.status + ("movie".equals(item.mediaType) ? "" : " · " + prog);
            h.meta.setText(meta);
            h.badgeMine.setVisibility(View.VISIBLE);
            h.badgeMine.setText(item.status);
        } else if (item.inMyList) {
            h.meta.setText(item.scheduleText != null && !item.scheduleText.isEmpty() ? item.scheduleText : item.airDate);
            h.badgeMine.setVisibility(View.VISIBLE);
            h.badgeMine.setText(item.myStatus != null && !item.myStatus.isEmpty() ? item.myStatus : "在库");
        } else {
            String sub = item.scheduleText != null && !item.scheduleText.isEmpty() ? item.scheduleText : item.airDate;
            if (sub == null || sub.isEmpty()) sub = "movie".equals(item.mediaType) ? "电影" : "tv".equals(item.mediaType) ? "剧集" : "番剧";
            h.meta.setText(sub);
            h.badgeMine.setVisibility(View.GONE);
        }

        Double sc = item.rating != null ? item.rating : item.score;
        if (sc != null && sc > 0) {
            h.badgeScore.setVisibility(View.VISIBLE);
            h.badgeScore.setText("★ " + sc);
        } else {
            h.badgeScore.setVisibility(View.GONE);
        }

        imageLoader.load(h.poster, item.cover, 280);

        h.itemView.setOnFocusChangeListener(new View.OnFocusChangeListener() {
            @Override
            public void onFocusChange(View v, boolean hasFocus) {
                float s = hasFocus ? 1.05f : 1.0f;
                v.setScaleX(s);
                v.setScaleY(s);
            }
        });

        h.itemView.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                if (listener != null) listener.onItemClick(item);
            }
        });

        h.itemView.setOnLongClickListener(new View.OnLongClickListener() {
            @Override
            public boolean onLongClick(View v) {
                if (longClickListener != null) {
                    longClickListener.onItemLongClick(item);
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

    static final class CardVH extends RecyclerView.ViewHolder {
        final ImageView poster;
        final TextView badgeMine;
        final TextView badgeScore;
        final TextView title;
        final TextView meta;

        CardVH(@NonNull View v) {
            super(v);
            poster = v.findViewById(R.id.cardPoster);
            badgeMine = v.findViewById(R.id.cardBadgeMine);
            badgeScore = v.findViewById(R.id.cardBadgeScore);
            title = v.findViewById(R.id.cardTitle);
            meta = v.findViewById(R.id.cardMeta);
        }
    }
}
