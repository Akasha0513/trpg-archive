"use client";

import {
  CheckCircle2,
  ExternalLink,
  FolderPlus,
  Image as ImageIcon,
  Layers,
  Loader2,
  Pencil,
  Plus,
  Scissors,
  Trash2,
  Upload,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import type {
  AccessEntry,
  CampaignRecord,
  CampaignVisibility,
  EpisodeRecord,
  EpisodeVisibility,
  LogSourceFormat,
} from "@/lib/types";
import { FormatBadge } from "./FormatBadge";
import { VisibilityBadge } from "./VisibilityBadge";

interface KnownUser {
  discordId: string;
  username: string;
  globalName: string | null;
  avatar: string | null;
  lastLoginAt: string;
}

interface AdminDashboardProps {
  initialCampaigns: CampaignRecord[];
  episodesByCampaign: Record<string, EpisodeRecord[]>;
  knownUsers: KnownUser[];
  initialCampaignId?: string;
  initialEpisodeId?: string;
}

function AllowlistEditor({
  entries,
  onChange,
  knownUsers,
}: {
  entries: AccessEntry[];
  onChange: (next: AccessEntry[]) => void;
  knownUsers: KnownUser[];
}) {
  const [discordId, setDiscordId] = useState("");
  const [note, setNote] = useState("");

  function addEntry(id: string, label?: string) {
    const clean = id.trim();
    if (!clean) return;
    if (entries.some((e) => e.discordId === clean)) return;
    onChange([...entries, { discordId: clean, note: label?.trim() || null }]);
    setDiscordId("");
    setNote("");
  }

  return (
    <div className="rounded-xl border border-amber-500/30 bg-amber-500/[0.05] p-3.5 space-y-3">
      <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
        <UserCheck className="h-3.5 w-3.5" />
        열람 허용 Discord 계정 목록
      </div>

      <div className="flex flex-col sm:flex-row gap-2">
        <input
          type="text"
          value={discordId}
          onChange={(e) => setDiscordId(e.target.value)}
          placeholder="Discord User ID (예: 123456789012345678)"
          className="flex-1 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 py-1.5 text-xs"
        />
        <input
          type="text"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="메모 (예: PL 닉네임)"
          className="sm:w-40 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 py-1.5 text-xs"
        />
        <button
          type="button"
          onClick={() => addEntry(discordId, note)}
          className="inline-flex items-center justify-center gap-1 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-500"
        >
          <Plus className="h-3.5 w-3.5" /> 추가
        </button>
      </div>

      {knownUsers.length > 0 && (
        <div className="space-y-1">
          <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
            최근 로그인한 Discord 계정에서 빠르게 추가:
          </div>
          <div className="flex flex-wrap gap-1.5">
            {knownUsers
              .filter((u) => u.discordId !== "dev-admin")
              .slice(0, 12)
              .map((u) => (
                <button
                  key={u.discordId}
                  type="button"
                  onClick={() =>
                    addEntry(u.discordId, u.globalName || u.username)
                  }
                  className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2 py-0.5 text-[11px] text-zinc-700 dark:text-zinc-300 hover:border-amber-500"
                >
                  + {u.globalName || u.username} ({u.discordId})
                </button>
              ))}
          </div>
        </div>
      )}

      {entries.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {entries.map((entry) => (
            <span
              key={entry.discordId}
              className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-white dark:bg-zinc-900 px-2.5 py-1 text-xs"
            >
              <span className="font-mono text-[11px]">{entry.discordId}</span>
              {entry.note && (
                <span className="text-zinc-500 dark:text-zinc-400">
                  ({entry.note})
                </span>
              )}
              <button
                type="button"
                onClick={() =>
                  onChange(entries.filter((e) => e.discordId !== entry.discordId))
                }
                className="text-zinc-400 hover:text-rose-500"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      ) : (
        <p className="text-[11px] text-zinc-500">
          아직 지정된 계정이 없습니다. 계정을 추가하지 않으면 관리자만 볼 수 있습니다.
        </p>
      )}
    </div>
  );
}

export function AdminDashboard({
  initialCampaigns,
  episodesByCampaign,
  knownUsers,
  initialCampaignId,
  initialEpisodeId,
}: AdminDashboardProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<"campaigns" | "upload" | "episodes">(
    initialEpisodeId ? "episodes" : "campaigns"
  );

  const [selectedCampaignId, setSelectedCampaignId] = useState<string>(
    initialCampaignId || initialCampaigns[0]?.id || ""
  );

  const [toast, setToast] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  function showToast(kind: "ok" | "err", text: string) {
    setToast({ kind, text });
    setTimeout(() => setToast(null), 5000);
  }

  // ===== Campaign Form State =====
  const [editingCampaignId, setEditingCampaignId] = useState<string | null>(null);
  const [cmpTitle, setCmpTitle] = useState("");
  const [cmpSystem, setCmpSystem] = useState("");
  const [cmpPeriod, setCmpPeriod] = useState("");
  const [cmpPlayedChar, setCmpPlayedChar] = useState("");
  const [cmpDesc, setCmpDesc] = useState("");
  const [cmpCover, setCmpCover] = useState("");
  const [cmpTags, setCmpTags] = useState("");
  const [cmpVisibility, setCmpVisibility] = useState<CampaignVisibility>("private");
  const [cmpAllowed, setCmpAllowed] = useState<AccessEntry[]>([]);
  const [cmpBusy, setCmpBusy] = useState(false);

  function loadCampaignIntoForm(c: CampaignRecord) {
    setEditingCampaignId(c.id);
    setCmpTitle(c.title);
    setCmpSystem(c.system || "");
    setCmpPeriod(c.period || "");
    setCmpPlayedChar(c.playedCharacter || "");
    setCmpDesc(c.description || "");
    setCmpCover(c.coverImage || "");
    setCmpTags(c.tags.join(", "));
    setCmpVisibility(c.visibility);
    setCmpAllowed(c.allowedUsers || []);
  }

  function resetCampaignForm() {
    setEditingCampaignId(null);
    setCmpTitle("");
    setCmpSystem("");
    setCmpPeriod("");
    setCmpPlayedChar("");
    setCmpDesc("");
    setCmpCover("");
    setCmpTags("");
    setCmpVisibility("private");
    setCmpAllowed([]);
  }

  async function handleSaveCampaign(e: React.FormEvent) {
    e.preventDefault();
    if (!cmpTitle.trim()) return;
    setCmpBusy(true);
    try {
      const payload = {
        title: cmpTitle.trim(),
        system: cmpSystem.trim() || null,
        period: cmpPeriod.trim() || null,
        playedCharacter: cmpPlayedChar.trim() || null,
        description: cmpDesc.trim() || null,
        coverImage: cmpCover.trim() || null,
        tags: cmpTags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
        visibility: cmpVisibility,
        allowedUsers: cmpAllowed,
      };
      const url = editingCampaignId
        ? `/api/campaigns/${encodeURIComponent(editingCampaignId)}`
        : "/api/campaigns";
      const method = editingCampaignId ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast("err", data.error || "저장 실패");
        return;
      }
      showToast(
        "ok",
        editingCampaignId ? "캠페인을 수정했습니다." : "새 캠페인을 생성했습니다."
      );
      if (!editingCampaignId && data.campaign?.id) {
        setSelectedCampaignId(data.campaign.id);
      }
      resetCampaignForm();
      router.refresh();
    } finally {
      setCmpBusy(false);
    }
  }

  async function handleDeleteCampaign(id: string, title: string) {
    if (!confirm(`"${title}" 캠페인과 하위 에피소드 로그를 전부 삭제할까요?`)) return;
    const res = await fetch(`/api/campaigns/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      showToast("ok", "캠페인을 삭제했습니다.");
      if (editingCampaignId === id) resetCampaignForm();
      router.refresh();
    } else {
      showToast("err", "캠페인 삭제에 실패했습니다.");
    }
  }

  async function handleCoverUpload(file: File) {
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch("/api/assets/upload", { method: "POST", body: fd });
    const data = await res.json();
    if (res.ok && data.url) {
      setCmpCover(data.url);
      showToast("ok", "커버 이미지를 로컬에 저장했습니다.");
    } else {
      showToast("err", data.error || "이미지 업로드 실패");
    }
  }

  // ===== Upload HTML Form State =====
  const [uploadCampaignId, setUploadCampaignId] = useState<string>(
    initialCampaignId || initialCampaigns[0]?.id || ""
  );
  const [uploadItems, setUploadItems] = useState<{ file: File; title: string }[]>([]);
  const [uploadTitleMode, setUploadTitleMode] = useState<
    "campaign_ep" | "ep_only" | "clean_filename"
  >("campaign_ep");
  const [uploadFormat, setUploadFormat] = useState<"" | LogSourceFormat>("");
  const [uploadVisibility, setUploadVisibility] = useState<EpisodeVisibility>("inherit");
  const [uploadAllowed, setUploadAllowed] = useState<AccessEntry[]>([]);
  const [cacheImages, setCacheImages] = useState<boolean>(true);
  const [uploading, setUploading] = useState(false);
  const [uploadLogs, setUploadLogs] = useState<
    {
      filename: string;
      status: "pending" | "ok" | "err";
      detail: string;
      failedUrls?: string[];
    }[]
  >([]);

  const selectedUploadCampaign = useMemo(
    () => initialCampaigns.find((c) => c.id === uploadCampaignId) || null,
    [initialCampaigns, uploadCampaignId]
  );

  function computeEpisodeTitle(
    filename: string,
    index: number,
    campaignTitle: string,
    mode: "campaign_ep" | "ep_only" | "clean_filename"
  ): string {
    const cleaned = filename
      .replace(/\.html?$/i, "")
      .replace(/\s*\[[^\]]*(?:로그|메인|main|all|잡담)[^\]]*\]\s*/gi, " ")
      .replace(/\s{2,}/g, " ")
      .trim();

    if (mode === "clean_filename") {
      return cleaned || `${campaignTitle} ${index + 1}화`;
    }

    // If filename has explicit "N일차, 부제목" pattern, keep it clean with campaign title prefix or as-is
    const dayMatch = /^(\d+\s*일차.*)$/.exec(cleaned);
    if (dayMatch) {
      return mode === "campaign_ep" && campaignTitle
        ? `${campaignTitle} - ${dayMatch[1]}`
        : dayMatch[1];
    }

    // Extract trailing or embedded episode number (e.g. "게헨나의 긴긴밤12", "동아리전 대축제!7")
    const numMatch = /(\d+)\s*(?:화|회|부)?$/.exec(cleaned) || /(\d+)/.exec(cleaned);
    const epNum = numMatch ? Number(numMatch[1]) : index + 1;

    if (mode === "ep_only") {
      return `${epNum}화`;
    }
    return campaignTitle ? `${campaignTitle} ${epNum}화` : `${epNum}화`;
  }

  function applyTitleModeToItems(
    items: { file: File; title: string }[],
    campaignTitle: string,
    mode: "campaign_ep" | "ep_only" | "clean_filename"
  ) {
    return items.map((item, idx) => ({
      file: item.file,
      title: computeEpisodeTitle(item.file.name, idx, campaignTitle, mode),
    }));
  }

  useEffect(() => {
    if (!uploadCampaignId && initialCampaigns[0]?.id) {
      setUploadCampaignId(initialCampaigns[0].id);
    }
  }, [initialCampaigns, uploadCampaignId]);

  // Re-compute suggested titles whenever campaign or naming mode changes
  useEffect(() => {
    if (uploadItems.length === 0) return;
    const cmpTitle = selectedUploadCampaign?.title || "";
    setUploadItems((prev) => applyTitleModeToItems(prev, cmpTitle, uploadTitleMode));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uploadCampaignId, uploadTitleMode]);

  async function handleUploadAll(e: React.FormEvent) {
    e.preventDefault();
    if (!uploadCampaignId || uploadItems.length === 0) return;

    setUploading(true);
    const initialStatus = uploadItems.map((item) => ({
      filename: `${item.title} (${item.file.name})`,
      status: "pending" as const,
      detail: "파싱 및 이미지 로컬 저장 중...",
    }));
    setUploadLogs(initialStatus);

    for (let i = 0; i < uploadItems.length; i++) {
      const { file, title } = uploadItems[i];
      const fd = new FormData();
      fd.append("campaignId", uploadCampaignId);
      fd.append("file", file);
      if (title.trim()) fd.append("title", title.trim());
      fd.append("cacheImages", String(cacheImages));
      fd.append("visibility", uploadVisibility);
      if (uploadFormat) fd.append("format", uploadFormat);
      if (uploadVisibility === "restricted" && uploadAllowed.length > 0) {
        fd.append("allowedUsers", JSON.stringify(uploadAllowed));
      }

      try {
        const res = await fetch("/api/episodes", { method: "POST", body: fd });
        const data = await res.json();
        if (!res.ok) {
          setUploadLogs((prev) =>
            prev.map((item, idx) =>
              idx === i
                ? { ...item, status: "err", detail: data.error || "업로드 실패" }
                : item
            )
          );
        } else {
          const imgInfo = data.imageStats
            ? ` · 이미지 ${data.imageStats.cachedCount}/${data.imageStats.totalUnique} 로컬 저장` +
              (data.imageStats.failedCount > 0
                ? ` (실패 ${data.imageStats.failedCount}건)`
                : "")
            : "";
          setUploadLogs((prev) =>
            prev.map((item, idx) =>
              idx === i
                ? {
                    ...item,
                    status: "ok",
                    detail: `[${data.detectedFormat}] ${Number(data.messageCount).toLocaleString()}줄 저장 완료${imgInfo}`,
                    failedUrls: data.imageStats?.failedUrls,
                  }
                : item
            )
          );
        }
      } catch (err) {
        setUploadLogs((prev) =>
          prev.map((item, idx) =>
            idx === i
              ? {
                  ...item,
                  status: "err",
                  detail: err instanceof Error ? err.message : "네트워크 오류",
                }
              : item
          )
        );
      }
    }

    setUploading(false);
    setUploadItems([]);
    router.refresh();
  }

  // ===== Episodes & Tools State =====
  const currentEpisodes = useMemo(
    () => episodesByCampaign[selectedCampaignId] || [],
    [episodesByCampaign, selectedCampaignId]
  );

  const [selectedEpisodeId, setSelectedEpisodeId] = useState<string>(
    initialEpisodeId || ""
  );

  const selectedEpisode = useMemo(
    () => currentEpisodes.find((e) => e.id === selectedEpisodeId) || null,
    [currentEpisodes, selectedEpisodeId]
  );

  const [epToolTab, setEpToolTab] = useState<"meta" | "speakers" | "split">("meta");

  // Episode edit state
  const [epTitle, setEpTitle] = useState("");
  const [epSlug, setEpSlug] = useState("");
  const [epSubtitle, setEpSubtitle] = useState("");
  const [epOrder, setEpOrder] = useState(0);
  const [epPlayedAt, setEpPlayedAt] = useState("");
  const [epVis, setEpVis] = useState<EpisodeVisibility>("inherit");
  const [epAllowed, setEpAllowed] = useState<AccessEntry[]>([]);
  const [epSaving, setEpSaving] = useState(false);
  const [epReparsing, setEpReparsing] = useState(false);
  const [syncingSlugs, setSyncingSlugs] = useState(false);

  // Speaker avatar fixer state
  const [speakerUrlInputs, setSpeakerUrlInputs] = useState<Record<string, string>>({});
  const [speakerColorInputs, setSpeakerColorInputs] = useState<Record<string, string>>({});
  const [applySpeakerToCampaign, setApplySpeakerToCampaign] = useState<boolean>(true);
  const [speakerBusy, setSpeakerBusy] = useState<string | null>(null);

  // Episode splitter state
  const [splitSegments, setSplitSegments] = useState<
    { title: string; startSeq: number; endSeq: number }[]
  >([]);
  const [deleteOriginalOnSplit, setDeleteOriginalOnSplit] = useState<boolean>(false);
  const [autoFixDividers, setAutoFixDividers] = useState<boolean>(true);
  const [splitting, setSplitting] = useState(false);
  const [splitSearchQ, setSplitSearchQ] = useState("");
  const [splitSearchHits, setSplitSearchHits] = useState<
    { seq: number; speaker: string; contentText: string }[]
  >([]);
  const [splitSearching, setSplitSearching] = useState(false);

  function insertSplitPointAt(seq: number, label: string) {
    if (!selectedEpisode) return;
    const maxSeq = Math.max(0, selectedEpisode.messageCount - 1);
    if (seq <= 0 || seq > maxSeq) return;

    setSplitSegments((prev) => {
      // Collect existing start points + new seq, sort & deduplicate
      const startMap = new Map<number, string>();
      if (prev.length > 0) {
        for (const s of prev) startMap.set(s.startSeq, s.title);
      } else {
        startMap.set(0, `${selectedEpisode.title} - 파트 1`);
      }
      startMap.set(seq, label.slice(0, 60));

      const sortedStarts = Array.from(startMap.entries()).sort((a, b) => a[0] - b[0]);
      if (sortedStarts[0][0] > 0) {
        sortedStarts.unshift([0, `${selectedEpisode.title} - 도입`]);
      }

      return sortedStarts.map(([start, title], idx) => ({
        title,
        startSeq: start,
        endSeq: idx + 1 < sortedStarts.length ? sortedStarts[idx + 1][0] - 1 : maxSeq,
      }));
    });
  }

  function applyEqualSplit(parts: number) {
    if (!selectedEpisode || parts < 2) return;
    const total = selectedEpisode.messageCount;
    const chunk = Math.ceil(total / parts);
    const next: { title: string; startSeq: number; endSeq: number }[] = [];
    for (let i = 0; i < parts; i++) {
      const start = i * chunk;
      if (start >= total) break;
      const end = Math.min(total - 1, (i + 1) * chunk - 1);
      next.push({
        title: `${selectedEpisode.title} (${i + 1}/${parts})`,
        startSeq: start,
        endSeq: end,
      });
    }
    setSplitSegments(next);
  }

  async function handleSplitSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedEpisode || !splitSearchQ.trim()) return;
    setSplitSearching(true);
    try {
      const params = new URLSearchParams({
        q: splitSearchQ.trim(),
        limit: "30",
        offset: "0",
      });
      const res = await fetch(
        `/api/episodes/${encodeURIComponent(selectedEpisode.id)}/messages?${params.toString()}`
      );
      if (res.ok) {
        const data = (await res.json()) as {
          messages: { seq: number; speaker: string; contentText: string }[];
        };
        setSplitSearchHits(data.messages);
      }
    } finally {
      setSplitSearching(false);
    }
  }

  useEffect(() => {
    if (!selectedEpisode) return;
    setEpTitle(selectedEpisode.title);
    setEpSlug(selectedEpisode.slug);
    setEpSubtitle(selectedEpisode.subtitle || "");
    setEpOrder(selectedEpisode.episodeOrder);
    setEpPlayedAt(selectedEpisode.playedAt || "");
    setEpVis(selectedEpisode.visibility);
    setEpAllowed(selectedEpisode.allowedUsers || []);

    const urls: Record<string, string> = {};
    const colors: Record<string, string> = {};
    for (const s of selectedEpisode.speakers) {
      urls[s.name] = s.avatarUrl || "";
      colors[s.name] = s.color || "";
    }
    setSpeakerUrlInputs(urls);
    setSpeakerColorInputs(colors);

    // Build initial split suggestion from bookmarks if available
    const total = selectedEpisode.messageCount;
    if (total > 0) {
      const dayMarks = selectedEpisode.bookmarks.filter((b) =>
        /\d+\s*일차/.test(b.label)
      );
      if (dayMarks.length > 0) {
        // Group by day number (first occurrence of each N일차)
        const firstByDay = new Map<number, { seq: number; label: string }>();
        for (const bm of dayMarks) {
          const m = /(\d+)\s*일차/.exec(bm.label);
          if (m) {
            const d = Number(m[1]);
            if (!firstByDay.has(d)) {
              firstByDay.set(d, { seq: bm.seq, label: `${d}일차` });
            }
          }
        }
        const sortedDays = Array.from(firstByDay.entries()).sort((a, b) => a[0] - b[0]);
        const segs: { title: string; startSeq: number; endSeq: number }[] = [];
        if (sortedDays.length > 0 && sortedDays[0][1].seq > 0) {
          segs.push({
            title: "0일차 (인트로~프롤로그)",
            startSeq: 0,
            endSeq: sortedDays[0][1].seq - 1,
          });
        }
        for (let i = 0; i < sortedDays.length; i++) {
          const start = sortedDays[i][1].seq;
          const end =
            i + 1 < sortedDays.length ? sortedDays[i + 1][1].seq - 1 : total - 1;
          segs.push({
            title: `${sortedDays[i][0]}일차`,
            startSeq: start,
            endSeq: end,
          });
        }
        setSplitSegments(segs);
      } else {
        const mid = Math.floor(total / 2);
        setSplitSegments([
          { title: `${selectedEpisode.title} - 파트 1`, startSeq: 0, endSeq: Math.max(0, mid - 1) },
          { title: `${selectedEpisode.title} - 파트 2`, startSeq: mid, endSeq: total - 1 },
        ]);
      }
    }
  }, [selectedEpisode]);

  async function handleSaveEpisodeMeta(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedEpisode) return;
    setEpSaving(true);
    try {
      const res = await fetch(
        `/api/episodes/${encodeURIComponent(selectedEpisode.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: epTitle,
            slug: epSlug.trim() || undefined,
            subtitle: epSubtitle || null,
            episodeOrder: epOrder,
            playedAt: epPlayedAt || null,
            visibility: epVis,
            allowedUsers: epAllowed,
          }),
        }
      );
      if (res.ok) {
        showToast("ok", "에피소드 설정을 저장했습니다.");
        router.refresh();
      } else {
        const d = await res.json();
        showToast("err", d.error || "저장 실패");
      }
    } finally {
      setEpSaving(false);
    }
  }

  async function handleReparseEpisode() {
    if (!selectedEpisode) return;
    if (
      !confirm(
        `"${selectedEpisode.title}" 에피소드를 저장된 원본 HTML로 다시 파싱할까요? (제목·일자·공개 범위는 유지됩니다)`
      )
    ) {
      return;
    }
    setEpReparsing(true);
    try {
      const res = await fetch(
        `/api/episodes/${encodeURIComponent(selectedEpisode.id)}/reparse`,
        { method: "POST" }
      );
      const data = await res.json();
      if (res.ok) {
        showToast(
          "ok",
          `재파싱 완료! (총 ${Number(data.messageCount).toLocaleString()}줄)`
        );
        router.refresh();
      } else {
        showToast("err", data.error || "재파싱 실패");
      }
    } finally {
      setEpReparsing(false);
    }
  }

  async function handleSyncCampaignSlugs() {
    if (!selectedCampaignId) return;
    if (
      !confirm(
        "이 캠페인의 모든 에피소드 웹 주소(URL)와 원본 파일명을 현재 제목 기준으로 일괄 정리할까요?"
      )
    ) {
      return;
    }
    setSyncingSlugs(true);
    try {
      const res = await fetch(
        `/api/campaigns/${encodeURIComponent(selectedCampaignId)}/sync-slugs`,
        { method: "POST" }
      );
      const data = await res.json();
      if (res.ok) {
        showToast(
          "ok",
          `URL·파일명 정리 완료! (에피소드 ${data.updatedCount}건 갱신, 원본 파일 ${data.renamedFiles}개 이름 변경)`
        );
        router.refresh();
      } else {
        showToast("err", data.error || "정리 실패");
      }
    } finally {
      setSyncingSlugs(false);
    }
  }

  async function handleDeleteEpisode(ep: EpisodeRecord) {
    if (!confirm(`"${ep.title}" 에피소드를 삭제할까요?`)) return;
    const res = await fetch(`/api/episodes/${encodeURIComponent(ep.id)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      showToast("ok", "에피소드를 삭제했습니다.");
      if (selectedEpisodeId === ep.id) setSelectedEpisodeId("");
      router.refresh();
    }
  }

  async function handleUpdateSpeaker(speakerName: string, overrideUrl?: string) {
    if (!selectedEpisode) return;
    setSpeakerBusy(speakerName);
    try {
      const avatarUrl =
        overrideUrl !== undefined ? overrideUrl : speakerUrlInputs[speakerName] ?? "";
      const speakerColor = speakerColorInputs[speakerName]?.trim() || null;

      const res = await fetch(
        `/api/episodes/${encodeURIComponent(selectedEpisode.id)}/speakers`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            speaker: speakerName,
            avatarUrl: avatarUrl.trim() || null,
            speakerColor,
            applyToCampaign: applySpeakerToCampaign,
          }),
        }
      );
      const data = await res.json();
      if (res.ok) {
        if (data.avatarUrl) {
          setSpeakerUrlInputs((prev) => ({ ...prev, [speakerName]: data.avatarUrl }));
        }
        showToast(
          "ok",
          `"${speakerName}" 반영 완료 (${data.updatedMessages}줄 업데이트${data.cachedLocal ? ", 이미지 로컬 저장됨" : ""})`
        );
        router.refresh();
      } else {
        showToast("err", data.error || "화자 업데이트 실패");
      }
    } finally {
      setSpeakerBusy(null);
    }
  }

  async function handleSpeakerFileUpload(speakerName: string, file: File) {
    setSpeakerBusy(speakerName);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/assets/upload", { method: "POST", body: fd });
      const data = await res.json();
      if (res.ok && data.url) {
        setSpeakerUrlInputs((prev) => ({ ...prev, [speakerName]: data.url }));
        await handleUpdateSpeaker(speakerName, data.url);
      } else {
        showToast("err", data.error || "이미지 업로드 실패");
      }
    } finally {
      setSpeakerBusy(null);
    }
  }

  async function handleRunSplit() {
    if (!selectedEpisode || splitSegments.length < 2) return;
    if (
      !confirm(
        `이 에피소드를 ${splitSegments.length}개로 분할할까요?` +
          (deleteOriginalOnSplit ? " (원본 에피소드는 삭제됩니다)" : " (원본은 유지됩니다)")
      )
    ) {
      return;
    }
    setSplitting(true);
    try {
      const res = await fetch(
        `/api/episodes/${encodeURIComponent(selectedEpisode.id)}/split`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            segments: splitSegments,
            deleteOriginal: deleteOriginalOnSplit,
            autoFixDividers,
          }),
        }
      );
      const data = await res.json();
      if (res.ok) {
        showToast("ok", `${data.episodes.length}개 에피소드로 분할 완료했습니다!`);
        if (deleteOriginalOnSplit) setSelectedEpisodeId("");
        router.refresh();
      } else {
        showToast("err", data.error || "분할 실패");
      }
    } finally {
      setSplitting(false);
    }
  }

  const activeCampaign = initialCampaigns.find((c) => c.id === selectedCampaignId);

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
            아카이브 관리 스튜디오
          </h1>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            캠페인 생성, Discord 공개 범위 설정, HTML 로그 업로드, 화자 아바타 교체 및 대용량 분할을 관리합니다.
          </p>
        </div>

        {toast && (
          <div
            className={`rounded-xl border px-4 py-2 text-xs font-medium shadow-sm ${
              toast.kind === "ok"
                ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                : "border-rose-500/40 bg-rose-500/15 text-rose-700 dark:text-rose-300"
            }`}
          >
            {toast.text}
          </div>
        )}
      </div>

      {/* Tabs */}
      <div className="mb-6 flex flex-wrap gap-2 border-b border-zinc-200 dark:border-zinc-800 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab("campaigns")}
          className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
            activeTab === "campaigns"
              ? "bg-indigo-600 text-white"
              : "bg-zinc-100 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-800"
          }`}
        >
          <FolderPlus className="h-4 w-4" />
          1. 캠페인 & 공개 범위 ({initialCampaigns.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("upload")}
          className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
            activeTab === "upload"
              ? "bg-indigo-600 text-white"
              : "bg-zinc-100 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-800"
          }`}
        >
          <Upload className="h-4 w-4" />
          2. HTML 로그 업로드
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("episodes")}
          className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
            activeTab === "episodes"
              ? "bg-indigo-600 text-white"
              : "bg-zinc-100 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-800"
          }`}
        >
          <Layers className="h-4 w-4" />
          3. 에피소드 · 아바타 · 분할
        </button>
      </div>

      {/* ================= TAB 1: CAMPAIGNS ================= */}
      {activeTab === "campaigns" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Form */}
          <form
            onSubmit={handleSaveCampaign}
            className="lg:col-span-5 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#14171f] p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
                {editingCampaignId ? "캠페인 수정" : "새 캠페인 만들기"}
              </h2>
              {editingCampaignId && (
                <button
                  type="button"
                  onClick={resetCampaignForm}
                  className="text-xs text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
                >
                  신규 작성으로 전환
                </button>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                캠페인 제목 *
              </label>
              <input
                type="text"
                required
                value={cmpTitle}
                onChange={(e) => setCmpTitle(e.target.value)}
                placeholder="예: War of Mons, Éirinn go Brách"
                className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-3 py-2 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                  시스템 / 룰북
                </label>
                <input
                  type="text"
                  value={cmpSystem}
                  onChange={(e) => setCmpSystem(e.target.value)}
                  placeholder="예: 성배전쟁, CoC 7th"
                  className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                  기본 공개 범위
                </label>
                <select
                  value={cmpVisibility}
                  onChange={(e) => setCmpVisibility(e.target.value as CampaignVisibility)}
                  className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-3 py-2 text-sm"
                >
                  <option value="private">비공개 (관리자만)</option>
                  <option value="restricted">지정 Discord 계정만</option>
                  <option value="unlisted">링크 아는 사람만</option>
                  <option value="public">전체 공개</option>
                </select>
              </div>
            </div>

            {cmpVisibility === "restricted" && (
              <AllowlistEditor
                entries={cmpAllowed}
                onChange={setCmpAllowed}
                knownUsers={knownUsers}
              />
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                  진행 시기
                </label>
                <input
                  type="text"
                  value={cmpPeriod}
                  onChange={(e) => setCmpPeriod(e.target.value)}
                  placeholder="예: 2025 상반기~하반기, 2026-10-08"
                  className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                  플레이 캐릭터 / 역할
                </label>
                <input
                  type="text"
                  value={cmpPlayedChar}
                  onChange={(e) => setCmpPlayedChar(e.target.value)}
                  placeholder="예: 『우행귀족』, 마스터(GM)"
                  className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                설명
              </label>
              <textarea
                rows={3}
                value={cmpDesc}
                onChange={(e) => setCmpDesc(e.target.value)}
                placeholder="캠페인 소개나 플레이 기록 메모..."
                className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                태그 (쉼표로 구분)
              </label>
              <input
                type="text"
                value={cmpTags}
                onChange={(e) => setCmpTags(e.target.value)}
                placeholder="예: 캠페인, 장기탁, 블루아카이브"
                className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                커버 이미지 (URL 입력 시 로컬 자동 저장 / 파일 업로드 가능)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={cmpCover}
                  onChange={(e) => setCmpCover(e.target.value)}
                  placeholder="https://... 또는 업로드"
                  className="flex-1 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-3 py-2 text-xs"
                />
                <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-zinc-300 dark:border-zinc-700 px-3 py-2 text-xs font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800">
                  <ImageIcon className="h-3.5 w-3.5" />
                  파일
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleCoverUpload(f);
                    }}
                  />
                </label>
              </div>
            </div>

            <button
              type="submit"
              disabled={cmpBusy || !cmpTitle.trim()}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              {cmpBusy && <Loader2 className="h-4 w-4 animate-spin" />}
              {editingCampaignId ? "캠페인 변경사항 저장" : "캠페인 생성"}
            </button>
          </form>

          {/* List */}
          <div className="lg:col-span-7 space-y-3">
            {initialCampaigns.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-zinc-300 dark:border-zinc-800 p-10 text-center text-sm text-zinc-500">
                왼쪽 폼에서 첫 캠페인을 만들어 보세요.
              </div>
            ) : (
              initialCampaigns.map((c) => (
                <div
                  key={c.id}
                  className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#14171f] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-bold text-zinc-900 dark:text-zinc-100 truncate">
                        {c.title}
                      </h3>
                      <VisibilityBadge visibility={c.visibility} />
                      {c.system && (
                        <span className="text-xs text-zinc-500">· {c.system}</span>
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-zinc-500 dark:text-zinc-400">
                      <span>에피소드 {c.episodeCount ?? 0}개</span>
                      <span>총 {(c.totalMessages ?? 0).toLocaleString()}줄</span>
                      {c.visibility === "restricted" && (
                        <span className="text-amber-600 dark:text-amber-400">
                          허용 계정 {(c.allowedUsers || []).length}명
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <Link
                      href={`/campaigns/${encodeURIComponent(c.slug)}`}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-zinc-200 dark:border-zinc-800 px-2.5 text-xs hover:bg-zinc-100 dark:hover:bg-zinc-800"
                    >
                      <ExternalLink className="h-3.5 w-3.5" /> 보기
                    </Link>
                    <button
                      type="button"
                      onClick={() => loadCampaignIntoForm(c)}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-zinc-200 dark:border-zinc-800 px-2.5 text-xs hover:bg-zinc-100 dark:hover:bg-zinc-800"
                    >
                      <Pencil className="h-3.5 w-3.5" /> 수정
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedCampaignId(c.id);
                        setUploadCampaignId(c.id);
                        setActiveTab("upload");
                      }}
                      className="inline-flex h-8 items-center gap-1 rounded-lg bg-indigo-600/15 px-2.5 text-xs font-medium text-indigo-700 dark:text-indigo-300 hover:bg-indigo-600/25"
                    >
                      <Upload className="h-3.5 w-3.5" /> 로그 추가
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteCampaign(c.id, c.title)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:text-rose-500 hover:border-rose-500/40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ================= TAB 2: UPLOAD HTML ================= */}
      {activeTab === "upload" && (
        <div className="max-w-3xl space-y-6">
          <form
            onSubmit={handleUploadAll}
            className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#14171f] p-6 space-y-5"
          >
            <div>
              <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
                HTML 세션 로그 업로드
              </h2>
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                Roll20, Foundry VTT, 코코포리아(원본/후가공) HTML 파일을 자동으로 판별하여 파싱합니다. 여러 파일을 한 번에 선택할 수 있습니다.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                  대상 캠페인 *
                </label>
                <select
                  required
                  value={uploadCampaignId}
                  onChange={(e) => setUploadCampaignId(e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-3 py-2 text-sm"
                >
                  <option value="">캠페인을 선택하세요</option>
                  {initialCampaigns.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                  파서 형식
                </label>
                <select
                  value={uploadFormat}
                  onChange={(e) => setUploadFormat(e.target.value as "" | LogSourceFormat)}
                  className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-3 py-2 text-sm"
                >
                  <option value="">자동 판별 (권장)</option>
                  <option value="roll20">Roll20 HTML</option>
                  <option value="foundry">Foundry VTT HTML</option>
                  <option value="ccfolia_raw">코코포리아 원본 HTML</option>
                  <option value="ccfolia_post">코코포리아 후가공 HTML</option>
                  <option value="generic">일반 HTML</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                  에피소드 제목 자동 규칙
                </label>
                <select
                  value={uploadTitleMode}
                  onChange={(e) =>
                    setUploadTitleMode(
                      e.target.value as "campaign_ep" | "ep_only" | "clean_filename"
                    )
                  }
                  className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-3 py-2 text-sm"
                >
                  <option value="campaign_ep">캠페인 제목 + 회차 (권장)</option>
                  <option value="ep_only">회차만 (1화, 2화…)</option>
                  <option value="clean_filename">파일명 정리 ([로그만] 제거)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                  에피소드 공개 범위
                </label>
                <select
                  value={uploadVisibility}
                  onChange={(e) =>
                    setUploadVisibility(e.target.value as EpisodeVisibility)
                  }
                  className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-3 py-2 text-sm"
                >
                  <option value="inherit">캠페인 설정 따름 (권장)</option>
                  <option value="private">비공개 (관리자만)</option>
                  <option value="restricted">지정 Discord 계정만</option>
                  <option value="unlisted">링크 아는 사람만</option>
                  <option value="public">전체 공개</option>
                </select>
              </div>

              <div className="flex items-end pb-1">
                <label className="flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={cacheImages}
                    onChange={(e) => setCacheImages(e.target.checked)}
                    className="h-4 w-4 rounded border-zinc-400 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>
                    외부 이미지 NAS 로컬에 영구 저장
                  </span>
                </label>
              </div>
            </div>

            {uploadVisibility === "restricted" && (
              <AllowlistEditor
                entries={uploadAllowed}
                onChange={setUploadAllowed}
                knownUsers={knownUsers}
              />
            )}

            <div>
              <label className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900/50 p-8 cursor-pointer hover:border-indigo-500 transition-colors">
                <Upload className="h-8 w-8 text-zinc-400 mb-2" />
                <span className="text-sm font-medium text-zinc-700 dark:text-zinc-200">
                  클릭하여 HTML 로그 파일 선택 (.html / .htm, 다중 선택 가능)
                </span>
                <span className="mt-1 text-xs text-zinc-500">
                  대용량 Roll20 로그(30MB+)도 지원합니다. PDF는 제외됩니다.
                </span>
                <input
                  type="file"
                  multiple
                  accept=".html,.htm,text/html"
                  className="hidden"
                  onChange={(e) => {
                    const files = Array.from(e.target.files || [])
                      .filter((f) => /\.html?$/i.test(f.name))
                      .sort((a, b) =>
                        a.name.localeCompare(b.name, "ko", { numeric: true })
                      );
                    const cmpTitle = selectedUploadCampaign?.title || "";
                    setUploadItems(
                      files.map((file, idx) => ({
                        file,
                        title: computeEpisodeTitle(
                          file.name,
                          idx,
                          cmpTitle,
                          uploadTitleMode
                        ),
                      }))
                    );
                  }}
                />
              </label>

              {uploadItems.length > 0 && (
                <div className="mt-3 space-y-1.5">
                  <div className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                    등록될 에피소드 제목 미리보기 ({uploadItems.length}개 · 직접 수정 가능):
                  </div>
                  <div className="max-h-60 overflow-y-auto rounded-lg border border-zinc-200 dark:border-zinc-800 divide-y divide-zinc-100 dark:divide-zinc-800/80 text-xs">
                    {uploadItems.map((item, idx) => (
                      <div
                        key={`${item.file.name}-${idx}`}
                        className="flex flex-col sm:flex-row sm:items-center gap-1.5 px-3 py-2"
                      >
                        <input
                          type="text"
                          value={item.title}
                          onChange={(e) =>
                            setUploadItems((prev) =>
                              prev.map((it, i) =>
                                i === idx ? { ...it, title: e.target.value } : it
                              )
                            )
                          }
                          className="flex-1 rounded border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-2 py-1 text-xs font-medium"
                        />
                        <span className="text-[11px] text-zinc-400 truncate sm:max-w-[220px]">
                          {item.file.name} ({(item.file.size / 1024 / 1024).toFixed(2)} MB)
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={uploading || !uploadCampaignId || uploadItems.length === 0}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              {uploading && <Loader2 className="h-4 w-4 animate-spin" />}
              {uploading ? "업로드 및 이미지 저장 중..." : `${uploadItems.length || 0}개 파일 업로드 시작`}
            </button>
          </form>

          {uploadLogs.length > 0 && (
            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#14171f] p-5 space-y-2.5">
              <h3 className="text-sm font-bold">업로드 결과</h3>
              {uploadLogs.map((item, idx) => (
                <div
                  key={`${item.filename}-${idx}`}
                  className="rounded-lg border border-zinc-200 dark:border-zinc-800 p-3 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold truncate">{item.filename}</span>
                    {item.status === "pending" && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-500 shrink-0" />
                    )}
                    {item.status === "ok" && (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                    )}
                    {item.status === "err" && (
                      <span className="text-rose-500 font-semibold shrink-0">실패</span>
                    )}
                  </div>
                  <p
                    className={
                      item.status === "err"
                        ? "text-rose-500"
                        : "text-zinc-500 dark:text-zinc-400"
                    }
                  >
                    {item.detail}
                  </p>
                  {item.failedUrls && item.failedUrls.length > 0 && (
                    <details className="pt-1 text-[11px] text-amber-600 dark:text-amber-400">
                      <summary className="cursor-pointer">
                        캐시 실패한 외부 이미지 URL ({item.failedUrls.length}건) — 에피소드 관리에서 화자 아바타 교체 가능
                      </summary>
                      <ul className="mt-1 list-disc pl-4 space-y-0.5 break-all text-zinc-500">
                        {item.failedUrls.map((u) => (
                          <li key={u}>{u}</li>
                        ))}
                      </ul>
                    </details>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ================= TAB 3: EPISODES, SPEAKERS & SPLITTER ================= */}
      {activeTab === "episodes" && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-3">
            <label className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">
              캠페인 선택:
            </label>
            <select
              value={selectedCampaignId}
              onChange={(e) => {
                setSelectedCampaignId(e.target.value);
                setSelectedEpisodeId("");
              }}
              className="rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-sm min-w-[240px]"
            >
              {initialCampaigns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title} ({episodesByCampaign[c.id]?.length || 0}개)
                </option>
              ))}
            </select>

            {selectedCampaignId && (
              <button
                type="button"
                disabled={syncingSlugs}
                onClick={handleSyncCampaignSlugs}
                className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-500/40 bg-indigo-500/10 px-3 py-2 text-xs font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-500/20 disabled:opacity-50"
              >
                {syncingSlugs && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                제목에 맞춰 URL·파일명 일괄 정리
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Episode sidebar list */}
            <div className="lg:col-span-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#14171f] overflow-hidden">
              <div className="border-b border-zinc-200 dark:border-zinc-800 px-4 py-3 text-xs font-bold text-zinc-600 dark:text-zinc-400">
                에피소드 목록 ({currentEpisodes.length})
              </div>
              {currentEpisodes.length === 0 ? (
                <p className="p-6 text-center text-xs text-zinc-500">
                  등록된 에피소드가 없습니다.
                </p>
              ) : (
                <div className="divide-y divide-zinc-100 dark:divide-zinc-800/80 max-h-[65vh] overflow-y-auto">
                  {currentEpisodes.map((ep) => {
                    const active = ep.id === selectedEpisodeId;
                    return (
                      <div
                        key={ep.id}
                        className={`flex items-center justify-between gap-2 px-3 py-2.5 cursor-pointer transition-colors ${
                          active
                            ? "bg-indigo-500/15"
                            : "hover:bg-zinc-50 dark:hover:bg-zinc-900/60"
                        }`}
                        onClick={() => setSelectedEpisodeId(ep.id)}
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                            {ep.title}
                          </div>
                          <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-zinc-500">
                            <FormatBadge format={ep.sourceFormat} />
                            <span>{ep.messageCount.toLocaleString()}줄</span>
                            {ep.visibility !== "inherit" && (
                              <VisibilityBadge visibility={ep.visibility} compact />
                            )}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteEpisode(ep);
                          }}
                          className="p-1.5 text-zinc-400 hover:text-rose-500 shrink-0"
                          title="삭제"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Episode detail tools */}
            <div className="lg:col-span-8 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#14171f] p-5">
              {!selectedEpisode ? (
                <div className="py-16 text-center text-sm text-zinc-500">
                  왼쪽에서 관리할 에피소드를 선택하세요.
                </div>
              ) : (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 dark:border-zinc-800 pb-3">
                    <div>
                      <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
                        {selectedEpisode.title}
                      </h3>
                      <p className="text-xs text-zinc-500">
                        총 {selectedEpisode.messageCount.toLocaleString()}줄 · 화자{" "}
                        {selectedEpisode.speakers.length}명 · 감지된 마커{" "}
                        {selectedEpisode.bookmarks.length}개
                      </p>
                    </div>
                    {activeCampaign && (
                      <Link
                        href={`/campaigns/${encodeURIComponent(activeCampaign.slug)}/${encodeURIComponent(selectedEpisode.slug)}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 dark:border-zinc-700 px-3 py-1.5 text-xs font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800"
                      >
                        <ExternalLink className="h-3.5 w-3.5" /> 뷰어에서 열기
                      </Link>
                    )}
                  </div>

                  {/* Sub-tabs */}
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setEpToolTab("meta")}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                        epToolTab === "meta"
                          ? "bg-indigo-600 text-white"
                          : "bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300"
                      }`}
                    >
                      <Pencil className="h-3.5 w-3.5" /> 기본 정보 · 공개 범위
                    </button>
                    <button
                      type="button"
                      onClick={() => setEpToolTab("speakers")}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                        epToolTab === "speakers"
                          ? "bg-indigo-600 text-white"
                          : "bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300"
                      }`}
                    >
                      <Users className="h-3.5 w-3.5" /> 화자 아바타 · 색상 교체 (
                      {selectedEpisode.speakers.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setEpToolTab("split")}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                        epToolTab === "split"
                          ? "bg-indigo-600 text-white"
                          : "bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300"
                      }`}
                    >
                      <Scissors className="h-3.5 w-3.5" /> 에피소드 분할
                    </button>
                  </div>

                  {/* Sub-tab: Meta */}
                  {epToolTab === "meta" && (
                    <form onSubmit={handleSaveEpisodeMeta} className="space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-medium text-zinc-500 mb-1">
                            에피소드 제목
                          </label>
                          <input
                            type="text"
                            value={epTitle}
                            onChange={(e) => setEpTitle(e.target.value)}
                            className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-3 py-2 text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-zinc-500 mb-1">
                            웹 주소 (URL slug)
                          </label>
                          <input
                            type="text"
                            value={epSlug}
                            onChange={(e) => setEpSlug(e.target.value)}
                            placeholder="예: 0일차-프롤로그"
                            className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-3 py-2 text-sm font-mono"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-zinc-500 mb-1">
                          부제목 / 메모
                        </label>
                        <input
                          type="text"
                          value={epSubtitle}
                          onChange={(e) => setEpSubtitle(e.target.value)}
                          className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-3 py-2 text-sm"
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-xs font-medium text-zinc-500 mb-1">
                            정렬 순서
                          </label>
                          <input
                            type="number"
                            value={epOrder}
                            onChange={(e) => setEpOrder(Number(e.target.value))}
                            className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-3 py-2 text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-zinc-500 mb-1">
                            진행 시기 / 일자
                          </label>
                          <input
                            type="text"
                            value={epPlayedAt}
                            onChange={(e) => setEpPlayedAt(e.target.value)}
                            placeholder="예: 2026-10-08, 2025 상반기, 2024~2025"
                            className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-3 py-2 text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-zinc-500 mb-1">
                            공개 범위
                          </label>
                          <select
                            value={epVis}
                            onChange={(e) =>
                              setEpVis(e.target.value as EpisodeVisibility)
                            }
                            className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-3 py-2 text-sm"
                          >
                            <option value="inherit">캠페인 설정 따름</option>
                            <option value="private">비공개 (관리자만)</option>
                            <option value="restricted">지정 Discord 계정만</option>
                            <option value="unlisted">링크 아는 사람만</option>
                            <option value="public">전체 공개</option>
                          </select>
                        </div>
                      </div>

                      {epVis === "restricted" && (
                        <AllowlistEditor
                          entries={epAllowed}
                          onChange={setEpAllowed}
                          knownUsers={knownUsers}
                        />
                      )}

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="submit"
                          disabled={epSaving}
                          className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
                        >
                          {epSaving && <Loader2 className="h-4 w-4 animate-spin" />}
                          에피소드 저장
                        </button>
                        <button
                          type="button"
                          disabled={epReparsing}
                          onClick={handleReparseEpisode}
                          className="inline-flex items-center gap-2 rounded-lg border border-zinc-300 dark:border-zinc-700 px-3.5 py-2 text-xs font-semibold text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-50"
                        >
                          {epReparsing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                          원본 HTML 재파싱
                        </button>
                      </div>
                    </form>
                  )}

                  {/* Sub-tab: Speakers Avatar Fixer */}
                  {epToolTab === "speakers" && (
                    <div className="space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-zinc-100 dark:bg-zinc-900/80 p-3 text-xs">
                        <span className="text-zinc-600 dark:text-zinc-400">
                          깨진 화자 이미지를 새 URL(로컬 자동 저장)이나 파일로 바로 교체할 수 있습니다.
                        </span>
                        <label className="inline-flex items-center gap-1.5 font-medium cursor-pointer">
                          <input
                            type="checkbox"
                            checked={applySpeakerToCampaign}
                            onChange={(e) =>
                              setApplySpeakerToCampaign(e.target.checked)
                            }
                            className="h-3.5 w-3.5 rounded"
                          />
                          같은 캠페인 전체 에피소드에 적용
                        </label>
                      </div>

                      <div className="space-y-2.5 max-h-[55vh] overflow-y-auto pr-1">
                        {selectedEpisode.speakers.map((s) => (
                          <div
                            key={s.name}
                            className="flex flex-col sm:flex-row sm:items-center gap-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 p-3"
                          >
                            <div className="flex items-center gap-2.5 sm:w-44 shrink-0">
                              {s.avatarUrl ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={s.avatarUrl}
                                  alt={s.name}
                                  className="h-9 w-9 rounded-lg object-cover border border-zinc-200 dark:border-zinc-700 shrink-0"
                                />
                              ) : (
                                <div className="h-9 w-9 rounded-lg bg-zinc-200 dark:bg-zinc-800 flex items-center justify-center text-xs font-bold shrink-0">
                                  {s.name.slice(0, 1)}
                                </div>
                              )}
                              <div className="min-w-0">
                                <div className="text-xs font-bold truncate">
                                  {s.name}
                                </div>
                                <div className="text-[11px] text-zinc-500">
                                  {s.count.toLocaleString()}줄
                                </div>
                              </div>
                            </div>

                            <input
                              type="text"
                              value={speakerUrlInputs[s.name] ?? ""}
                              onChange={(e) =>
                                setSpeakerUrlInputs((prev) => ({
                                  ...prev,
                                  [s.name]: e.target.value,
                                }))
                              }
                              placeholder="이미지 URL (자동으로 NAS 로컬 저장)"
                              className="flex-1 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-2.5 py-1.5 text-xs"
                            />

                            <input
                              type="text"
                              value={speakerColorInputs[s.name] ?? ""}
                              onChange={(e) =>
                                setSpeakerColorInputs((prev) => ({
                                  ...prev,
                                  [s.name]: e.target.value,
                                }))
                              }
                              placeholder="#색상"
                              className="w-24 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-2 py-1.5 text-xs font-mono"
                            />

                            <div className="flex items-center gap-1.5 shrink-0">
                              <label className="inline-flex h-8 cursor-pointer items-center rounded-lg border border-zinc-300 dark:border-zinc-700 px-2 text-xs hover:bg-zinc-100 dark:hover:bg-zinc-800">
                                <ImageIcon className="h-3.5 w-3.5" />
                                <input
                                  type="file"
                                  accept="image/*"
                                  className="hidden"
                                  onChange={(e) => {
                                    const f = e.target.files?.[0];
                                    if (f) handleSpeakerFileUpload(s.name, f);
                                  }}
                                />
                              </label>
                              <button
                                type="button"
                                disabled={speakerBusy === s.name}
                                onClick={() => handleUpdateSpeaker(s.name)}
                                className="inline-flex h-8 items-center gap-1 rounded-lg bg-indigo-600 px-3 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
                              >
                                {speakerBusy === s.name && (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                )}
                                적용
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Sub-tab: Episode Splitter */}
                  {epToolTab === "split" && (
                    <div className="space-y-4">
                      <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                        긴 로그를 원하는 지점 기준으로 여러 에피소드로 나눌 수 있습니다. 아래에서 <strong>대사/구분선을 검색해 클릭으로 분할점을 추가</strong>하거나, 감지된 마커 클릭 / 균등 분할 / 직접 범위 입력을 사용할 수 있습니다. (전체 메시지 번호: 0 ~{" "}
                        {Math.max(0, selectedEpisode.messageCount - 1)})
                      </p>

                      {/* Quick split presets */}
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="text-zinc-500 mr-1">빠른 분할:</span>
                        {[2, 3, 4, 5].map((n) => (
                          <button
                            key={n}
                            type="button"
                            onClick={() => applyEqualSplit(n)}
                            className="rounded-md border border-zinc-300 dark:border-zinc-700 px-2 py-1 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                          >
                            {n}등분
                          </button>
                        ))}
                      </div>

                      {/* Search any line to add split point */}
                      <form onSubmit={handleSplitSearch} className="flex gap-2">
                        <input
                          type="text"
                          value={splitSearchQ}
                          onChange={(e) => setSplitSearchQ(e.target.value)}
                          placeholder="분할 지점이 될 대사·장면명·구분선 검색 (예: 2화, 막간, Scene, ---)"
                          className="flex-1 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-3 py-1.5 text-xs"
                        />
                        <button
                          type="submit"
                          disabled={splitSearching || !splitSearchQ.trim()}
                          className="rounded-lg bg-zinc-800 dark:bg-zinc-700 px-3 py-1.5 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50"
                        >
                          {splitSearching ? "검색 중..." : "지점 찾기"}
                        </button>
                      </form>

                      {splitSearchHits.length > 0 && (
                        <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 divide-y divide-zinc-100 dark:divide-zinc-800/80 max-h-44 overflow-y-auto text-xs">
                          {splitSearchHits.map((hit) => (
                            <div
                              key={hit.seq}
                              className="flex items-center justify-between gap-2 px-3 py-1.5 hover:bg-zinc-50 dark:hover:bg-zinc-900/60"
                            >
                              <div className="min-w-0 truncate">
                                <span className="font-mono text-zinc-400 mr-1.5">
                                  [{hit.seq}]
                                </span>
                                {hit.speaker && (
                                  <span className="font-semibold mr-1.5">
                                    {hit.speaker}
                                  </span>
                                )}
                                <span className="text-zinc-600 dark:text-zinc-300">
                                  {hit.contentText}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  insertSplitPointAt(hit.seq, hit.contentText)
                                }
                                className="shrink-0 rounded bg-indigo-600/15 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-600/25"
                              >
                                + 여기서 분할
                              </button>
                            </div>
                          ))}
                        </div>
                      )}

                      {selectedEpisode.bookmarks.length > 0 && (
                        <details className="rounded-lg border border-zinc-200 dark:border-zinc-800 p-3 text-xs">
                          <summary className="cursor-pointer font-semibold text-zinc-700 dark:text-zinc-300">
                            감지된 장면/챕터 마커 클릭해서 분할점 추가 ({selectedEpisode.bookmarks.length}개)
                          </summary>
                          <div className="mt-2 flex flex-wrap gap-1.5 max-h-36 overflow-y-auto">
                            {selectedEpisode.bookmarks.map((bm, i) => (
                              <button
                                key={`${bm.seq}-${i}`}
                                type="button"
                                onClick={() => insertSplitPointAt(bm.seq, bm.label)}
                                className="rounded bg-zinc-100 dark:bg-zinc-900 px-2 py-0.5 font-mono text-[11px] hover:bg-indigo-500/20 hover:text-indigo-600 dark:hover:text-indigo-300 transition-colors"
                              >
                                + [{bm.seq}] {bm.label}
                              </button>
                            ))}
                          </div>
                        </details>
                      )}

                      <div className="space-y-2">
                        {splitSegments.map((seg, i) => (
                          <div
                            key={i}
                            className="flex flex-wrap sm:flex-nowrap items-center gap-2 rounded-lg border border-zinc-200 dark:border-zinc-800 p-2.5 text-xs"
                          >
                            <input
                              type="text"
                              value={seg.title}
                              onChange={(e) =>
                                setSplitSegments((prev) =>
                                  prev.map((s, idx) =>
                                    idx === i ? { ...s, title: e.target.value } : s
                                  )
                                )
                              }
                              placeholder="분할 에피소드 제목"
                              className="flex-1 min-w-[140px] rounded border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-2.5 py-1.5"
                            />
                            <input
                              type="number"
                              value={seg.startSeq}
                              onChange={(e) =>
                                setSplitSegments((prev) =>
                                  prev.map((s, idx) =>
                                    idx === i
                                      ? { ...s, startSeq: Number(e.target.value) }
                                      : s
                                  )
                                )
                              }
                              className="w-24 rounded border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-2 py-1.5 font-mono"
                              title="시작 seq"
                            />
                            <span className="text-zinc-400">~</span>
                            <input
                              type="number"
                              value={seg.endSeq}
                              onChange={(e) =>
                                setSplitSegments((prev) =>
                                  prev.map((s, idx) =>
                                    idx === i
                                      ? { ...s, endSeq: Number(e.target.value) }
                                      : s
                                  )
                                )
                              }
                              className="w-24 rounded border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-2 py-1.5 font-mono"
                              title="종료 seq"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setSplitSegments((prev) =>
                                  prev.filter((_, idx) => idx !== i)
                                )
                              }
                              className="p-1 text-zinc-400 hover:text-rose-500"
                            >
                              <X className="h-4 w-4" />
                            </button>
                          </div>
                        ))}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => {
                            const lastEnd =
                              splitSegments[splitSegments.length - 1]?.endSeq ?? -1;
                            const maxSeq = Math.max(0, selectedEpisode.messageCount - 1);
                            setSplitSegments((prev) => [
                              ...prev,
                              {
                                title: `파트 ${prev.length + 1}`,
                                startSeq: Math.min(lastEnd + 1, maxSeq),
                                endSeq: maxSeq,
                              },
                            ]);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-zinc-300 dark:border-zinc-700 px-3 py-1.5 text-xs font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800"
                        >
                          <Plus className="h-3.5 w-3.5" /> 구간 추가
                        </button>

                        <div className="flex flex-wrap items-center gap-4">
                          <label className="inline-flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-400 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={autoFixDividers}
                              onChange={(e) => setAutoFixDividers(e.target.checked)}
                              className="h-4 w-4 rounded"
                            />
                            구분선(─────) 최상단·최하단 자동 보정
                          </label>

                          <label className="inline-flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-400 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={deleteOriginalOnSplit}
                              onChange={(e) =>
                                setDeleteOriginalOnSplit(e.target.checked)
                              }
                              className="h-4 w-4 rounded"
                            />
                            분할 후 원본 통합 에피소드 삭제
                          </label>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={splitting || splitSegments.length < 2}
                        onClick={handleRunSplit}
                        className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
                      >
                        {splitting ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Scissors className="h-4 w-4" />
                        )}
                        {splitSegments.length}개 에피소드로 분할 실행
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
