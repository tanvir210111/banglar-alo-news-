import { VideoItem } from "@/types/news";
import { api } from "@/services/apiClient";
import { formatToBengaliDate } from "@/services/newsService";

const STORAGE_KEY = "banglar_alo_videos";

// No hardcoded demo videos - purely dynamic from backend or admin panel
export const INITIAL_VIDEOS: VideoItem[] = [];

function notifyVideoUpdate() {
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem("banglar_alo_videos_updated", String(Date.now()));
      if ("BroadcastChannel" in window) {
        const ch = new BroadcastChannel("banglar_alo_news_channel");
        ch.postMessage({ type: "VIDEOS_UPDATED" });
      }
    } catch {}
  }
}

export function detectVideoPlatform(url: string): "facebook" | "youtube" | undefined {
  const lower = (url || "").toLowerCase();
  if (lower.includes("facebook.com") || lower.includes("fb.watch") || lower.includes("fb.com")) {
    return "facebook";
  }
  if (lower.includes("youtube.com") || lower.includes("youtu.be")) {
    return "youtube";
  }
  return undefined;
}

export async function getAllVideoItems(): Promise<VideoItem[]> {
  // 1. Try backend API first (/videos or /news/videos)
  try {
    const res = await api.get<any[]>("/videos?limit=50&sortBy=createdAt&sortOrder=desc");
    if (res?.success && Array.isArray(res.data)) {
      const valid = res.data.filter((v) => {
        const url = v.videoUrl || v.youtubeLink || v.facebookLink || "";
        return url && !url.includes("ABCDE") && url.trim().length > 5;
      });

      const mapped: VideoItem[] = valid.map((v) => {
        const videoUrl = v.videoUrl || v.facebookLink || v.youtubeLink || "";
        return {
          id: String(v.id || v._id),
          title: v.title,
          slug: v.slug || `video-${v.id || v._id}`,
          videoUrl,
          platform: v.platform || detectVideoPlatform(videoUrl),
          thumbnail:
            typeof v.featuredImage === "string"
              ? v.featuredImage
              : v.featuredImage?.url || v.thumbnail || "",
          duration: v.duration || "",
          category: v.category?.name || v.category || "ভিডিও সংবাদ",
          views: v.viewsCount ?? v.views ?? 0,
          date: v.createdAt ? formatToBengaliDate(v.createdAt) : (v.publishedDate ? formatToBengaliDate(v.publishedDate) : ""),
          summary: v.summary || v.title,
        };
      });

      // Keep localStorage cache in sync with latest backend data (including empty list)
      if (typeof window !== "undefined") {
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(mapped));
        } catch {}
      }

      return mapped;
    }
  } catch (err) {
    console.warn("Failed to fetch videos from backend:", err);
  }

  // 2. Client-side localStorage fallback
  if (typeof window !== "undefined") {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch {}
  }

  return INITIAL_VIDEOS;
}

export async function saveVideoItems(videos: VideoItem[]): Promise<boolean> {
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(videos));
      notifyVideoUpdate();
    } catch {}
  }

  // Also attempt sync with backend
  try {
    await api.post("/videos/sync", { videos });
  } catch {}

  return true;
}

export async function createVideoNews(video: {
  title: string;
  videoUrl: string;
  platform?: string;
  thumbnail?: string;
  category?: string;
  duration?: string;
  summary?: string;
  views?: number;
  isFeatured?: boolean;
}): Promise<any> {
  try {
    const cleanUrl = video.videoUrl.trim();
    const detectedPlatform = video.platform || detectVideoPlatform(cleanUrl);
    const payload: Record<string, any> = {
      title: video.title.trim(),
      videoUrl: cleanUrl,
      category: video.category || "ভিডিও সংবাদ",
      summary: video.summary?.trim() || "",
      isFeatured: video.isFeatured ?? false,
    };
    if (detectedPlatform) payload.platform = detectedPlatform;
    if (video.thumbnail?.trim()) payload.thumbnail = video.thumbnail.trim();
    if (video.duration?.trim()) payload.duration = video.duration.trim();
    if (typeof video.views === "number" && video.views > 0) payload.viewsCount = video.views;

    const res = await api.post("/videos", payload);
    if (res?.success) {
      notifyVideoUpdate();
      return res.data;
    }
  } catch (err) {
    console.warn("Failed to create video news:", err);
  }
  return null;
}

export async function updateVideoNews(id: string, updates: Partial<VideoItem>): Promise<boolean> {
  try {
    const payload: any = {};
    if (updates.title !== undefined) payload.title = updates.title;
    if (updates.videoUrl !== undefined) {
      payload.videoUrl = updates.videoUrl;
      const detectedPlatform = updates.platform || detectVideoPlatform(updates.videoUrl);
      if (detectedPlatform) payload.platform = detectedPlatform;
    }
    if (updates.thumbnail !== undefined && updates.thumbnail.trim()) payload.thumbnail = updates.thumbnail;
    if (updates.category !== undefined) payload.category = updates.category;
    if (updates.duration !== undefined && updates.duration.trim()) payload.duration = updates.duration;
    if (updates.summary !== undefined) payload.summary = updates.summary;
    if (updates.views !== undefined && updates.views > 0) payload.viewsCount = updates.views;

    const res = await api.put(`/videos/${id}`, payload);
    if (res?.success) {
      notifyVideoUpdate();
      return true;
    }
  } catch (err) {
    console.warn("Failed to update video news:", err);
  }
  return false;
}

export async function deleteVideoNews(id: string): Promise<{ success: boolean; message?: string }> {
  try {
    const res = await api.delete(`/videos/${id}`);
    if (res?.success) {
      if (typeof window !== "undefined") {
        try {
          const stored = localStorage.getItem(STORAGE_KEY);
          if (stored) {
            const parsed = JSON.parse(stored);
            if (Array.isArray(parsed)) {
              const updated = parsed.filter((v: any) => v.id !== id);
              localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
            }
          }
        } catch {}
      }
      notifyVideoUpdate();
      return { success: true, message: res.message };
    }
    return {
      success: false,
      message: res?.message || "ভিডিওটি মুছে ফেলা সম্ভব হয়নি।",
    };
  } catch (err: any) {
    console.warn("Failed to delete video news:", err);
    return {
      success: false,
      message: err?.message || "ভিডিওটি মুছে ফেলা সম্ভব হয়নি।",
    };
  }
}

export async function fetchVideoMeta(url: string): Promise<{
  title?: string;
  thumbnail?: string;
  duration?: string;
  viewsCount?: number;
  summary?: string;
  platform?: string;
} | null> {
  try {
    const res = await api.get<any>(`/videos/fetch-meta?url=${encodeURIComponent(url)}`);
    if (res?.success && res.data) {
      return res.data;
    }
  } catch (err) {
    console.warn("Failed to fetch video meta:", err);
  }
  return null;
}
