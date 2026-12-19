import React, { useEffect, useMemo, useState } from "react";
import {
  CATEGORY_LABEL_MAP,
  ChineseLessonsCatalog,
  FILE_TYPE_META,
  LESSON_CATEGORIES,
  LessonCategoryId,
  LessonCourse,
  LessonFileItem,
  LessonFileType,
  getDriveDownloadUrl,
  getDriveFolderUrl,
  getDrivePreviewUrl,
  getDriveViewUrl,
  getFileExtBadge,
  normalizeSearchText,
  stripFileExt
} from "../data/chineseLessonsTypes";
import { useOnlineStatus } from "../hooks/usePWAInstall";

const STORAGE_DONE_KEY = "hc_lessons_done_v1";
const STORAGE_SAVED_KEY = "hc_lessons_saved_v1";
const STORAGE_LAST_KEY = "hc_lessons_last_v1";

interface LastLessonState {
  courseId: string;
  fileId: string;
  fileName: string;
  courseTitle: string;
  updatedAt: number;
}

interface ChineseLessonsProps {
  onOpenTranslator: () => void;
  onNotify: (msg: string) => void;
}

function loadStringArray(key: string): string[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function saveStringArray(key: string, items: string[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(items));
  } catch {
    // Ignore quota errors
  }
}

function loadLastLesson(): LastLessonState | null {
  try {
    const raw = localStorage.getItem(STORAGE_LAST_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LastLessonState>;
    if (parsed.courseId && parsed.fileId && parsed.fileName && parsed.courseTitle) {
      return {
        courseId: parsed.courseId,
        fileId: parsed.fileId,
        fileName: parsed.fileName,
        courseTitle: parsed.courseTitle,
        updatedAt: typeof parsed.updatedAt === "number" ? parsed.updatedAt : Date.now()
      };
    }
  } catch {
    // Ignore
  }
  return null;
}

function saveLastLesson(state: LastLessonState): void {
  try {
    localStorage.setItem(STORAGE_LAST_KEY, JSON.stringify(state));
  } catch {
    // Ignore
  }
}

const FILE_TYPE_ORDER: LessonFileType[] = [
  "video",
  "audio",
  "pdf",
  "slide",
  "doc",
  "image",
  "archive",
  "other"
];

export const ChineseLessons: React.FC<ChineseLessonsProps> = ({
  onOpenTranslator,
  onNotify
}) => {
  const isOnline = useOnlineStatus();
  const [catalog, setCatalog] = useState<ChineseLessonsCatalog | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [category, setCategory] = useState<LessonCategoryId | "all" | "saved">("all");
  const [hskFilter, setHskFilter] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>("");

  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);
  const [selectedFileId, setSelectedFileId] = useState<string | null>(null);
  const [courseSearch, setCourseSearch] = useState<string>("");
  const [courseTypeFilter, setCourseTypeFilter] = useState<LessonFileType | "all">("all");
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());
  const [iframeLoading, setIframeLoading] = useState<boolean>(true);
  const [visibleCourseLimit, setVisibleCourseLimit] = useState<number>(30);

  const [doneIds, setDoneIds] = useState<Set<string>>(() => new Set(loadStringArray(STORAGE_DONE_KEY)));
  const [savedCourseIds, setSavedCourseIds] = useState<Set<string>>(
    () => new Set(loadStringArray(STORAGE_SAVED_KEY))
  );
  const [lastLesson, setLastLesson] = useState<LastLessonState | null>(() => loadLastLesson());

  useEffect(() => {
    let active = true;
    import("../data/chinese-lessons-catalog.json")
      .then((mod) => {
        if (!active) return;
        setCatalog(mod.default as ChineseLessonsCatalog);
      })
      .catch(() => {
        if (!active) return;
        setLoadError("Không thể tải danh mục bài giảng. Vui lòng thử lại.");
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    setVisibleCourseLimit(30);
  }, [category, hskFilter, searchQuery]);

  const selectedCourse: LessonCourse | null = useMemo(() => {
    if (!catalog || !selectedCourseId) return null;
    return catalog.courses.find((c) => c.id === selectedCourseId) || null;
  }, [catalog, selectedCourseId]);

  const selectedFileIndex = useMemo(() => {
    if (!selectedCourse || !selectedFileId) return -1;
    return selectedCourse.files.findIndex((f) => f.id === selectedFileId);
  }, [selectedCourse, selectedFileId]);

  const selectedFile: LessonFileItem | null =
    selectedCourse && selectedFileIndex >= 0 ? selectedCourse.files[selectedFileIndex] : null;

  useEffect(() => {
    if (selectedFile) {
      setIframeLoading(true);
    }
  }, [selectedFile?.id]);

  const toggleDone = (fileId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setDoneIds((prev) => {
      const next = new Set(prev);
      const isNowDone = !next.has(fileId);
      if (isNowDone) next.add(fileId);
      else next.delete(fileId);
      saveStringArray(STORAGE_DONE_KEY, Array.from(next));
      onNotify(isNowDone ? "Đã đánh dấu hoàn thành bài học" : "Đã bỏ đánh dấu hoàn thành");
      return next;
    });
  };

  const toggleSavedCourse = (courseId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setSavedCourseIds((prev) => {
      const next = new Set(prev);
      const isNowSaved = !next.has(courseId);
      if (isNowSaved) next.add(courseId);
      else next.delete(courseId);
      saveStringArray(STORAGE_SAVED_KEY, Array.from(next));
      onNotify(isNowSaved ? "Đã lưu khóa học yêu thích" : "Đã bỏ lưu khóa học");
      return next;
    });
  };

  const openCourse = (courseId: string) => {
    setSelectedCourseId(courseId);
    setSelectedFileId(null);
    setCourseSearch("");
    setCourseTypeFilter("all");
    setCollapsedGroups(new Set());
  };

  const openLesson = (course: LessonCourse, file: LessonFileItem) => {
    setSelectedCourseId(course.id);
    setSelectedFileId(file.id);
    setIframeLoading(true);
    const nextLast: LastLessonState = {
      courseId: course.id,
      fileId: file.id,
      fileName: file.n,
      courseTitle: course.title,
      updatedAt: Date.now()
    };
    setLastLesson(nextLast);
    saveLastLesson(nextLast);
  };

  const normalizedQuery = useMemo(() => normalizeSearchText(searchQuery), [searchQuery]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: 0, saved: 0 };
    if (!catalog) return counts;
    counts.all = catalog.courses.length;
    counts.saved = catalog.courses.filter((c) => savedCourseIds.has(c.id)).length;
    for (const c of catalog.courses) {
      counts[c.cat] = (counts[c.cat] || 0) + 1;
    }
    return counts;
  }, [catalog, savedCourseIds]);

  const filteredCourses = useMemo(() => {
    if (!catalog) return [];
    return catalog.courses.filter((c) => {
      if (category === "saved" && !savedCourseIds.has(c.id)) return false;
      if (category !== "all" && category !== "saved" && c.cat !== category) return false;
      if (hskFilter !== null && (!c.hsk || !c.hsk.includes(hskFilter))) return false;
      if (normalizedQuery) {
        const titleNorm = normalizeSearchText(`${c.num}. ${c.title}`);
        const hasTitleMatch = titleNorm.includes(normalizedQuery);
        const hasFileMatch = c.files.some((f) =>
          normalizeSearchText(f.n).includes(normalizedQuery)
        );
        if (!hasTitleMatch && !hasFileMatch) return false;
      }
      return true;
    });
  }, [catalog, category, hskFilter, normalizedQuery, savedCourseIds]);

  const matchingDirectLessons = useMemo(() => {
    if (!catalog || !normalizedQuery || normalizedQuery.length < 2) return [];
    const hits: Array<{ course: LessonCourse; file: LessonFileItem }> = [];
    for (const c of filteredCourses) {
      for (const f of c.files) {
        if (normalizeSearchText(f.n).includes(normalizedQuery)) {
          hits.push({ course: c, file: f });
          if (hits.length >= 20) return hits;
        }
      }
    }
    return hits;
  }, [catalog, filteredCourses, normalizedQuery]);

  const filteredCourseFiles = useMemo(() => {
    if (!selectedCourse) return [];
    const q = normalizeSearchText(courseSearch);
    return selectedCourse.files.filter((f) => {
      if (courseTypeFilter !== "all" && f.t !== courseTypeFilter) return false;
      if (q) {
        const hay = normalizeSearchText(`${f.g || ""} ${f.n}`);
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [selectedCourse, courseSearch, courseTypeFilter]);

  const groupedCourseFiles = useMemo(() => {
    const groups: Array<{ key: string; label: string; items: LessonFileItem[] }> = [];
    const map = new Map<string, LessonFileItem[]>();
    for (const f of filteredCourseFiles) {
      const k = f.g || "__root__";
      let arr = map.get(k);
      if (!arr) {
        arr = [];
        map.set(k, arr);
        groups.push({ key: k, label: f.g || "Tài liệu bài giảng", items: arr });
      }
      arr.push(f);
    }
    return groups;
  }, [filteredCourseFiles]);

  const toggleGroup = (key: string) => {
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  if (loadError) {
    return (
      <main className="lessons-stage">
        <div className="lessons-empty-card">
          <p>{loadError}</p>
          <button
            type="button"
            className="lessons-primary-btn"
            onClick={() => window.location.reload()}
          >
            Tải lại trang
          </button>
        </div>
      </main>
    );
  }

  if (!catalog) {
    return (
      <main className="lessons-stage">
        <div className="lessons-loading">
          <span className="lessons-spinner" aria-hidden="true" />
          <p>Đang tải kho bài giảng tiếng Trung...</p>
        </div>
      </main>
    );
  }

  // =========================================================================
  // VIEW 3: EMBEDDED LESSON PLAYER / VIEWER
  // =========================================================================
  if (selectedCourse && selectedFile) {
    const prevFile = selectedFileIndex > 0 ? selectedCourse.files[selectedFileIndex - 1] : null;
    const nextFile =
      selectedFileIndex < selectedCourse.files.length - 1
        ? selectedCourse.files[selectedFileIndex + 1]
        : null;
    const isDone = doneIds.has(selectedFile.id);
    const meta = FILE_TYPE_META[selectedFile.t];
    const displayName = stripFileExt(selectedFile.n);
    const extBadge = getFileExtBadge(selectedFile.n, selectedFile.t);

    return (
      <main className="lessons-stage lessons-player-stage">
        <div className="lessons-subnav">
          <button
            type="button"
            className="lessons-back-btn"
            onClick={() => setSelectedFileId(null)}
          >
            ← {selectedCourse.title}
          </button>
          <button
            type="button"
            className={`lessons-done-pill${isDone ? " is-done" : ""}`}
            onClick={() => toggleDone(selectedFile.id)}
          >
            {isDone ? "✓ Đã học" : "○ Đánh dấu học"}
          </button>
        </div>

        <div className="lessons-player-titlebar">
          <span className="lessons-file-icon" aria-hidden="true">
            {meta.icon}
          </span>
          <div className="lessons-player-titletext">
            <h2>{displayName}</h2>
            <p>
              {extBadge} · Bài {selectedFileIndex + 1}/{selectedCourse.files.length}
              {selectedFile.g ? ` · ${selectedFile.g}` : ""}
            </p>
          </div>
        </div>

        <div className="lessons-player-frame-wrap">
          {!isOnline ? (
            <div className="lessons-empty-card lessons-frame-fallback">
              <p className="lessons-fallback-icon">📡</p>
              <strong>Bạn đang ngoại tuyến</strong>
              <p>Cần kết nối mạng để phát video, audio hoặc xem tài liệu PDF từ Google Drive.</p>
              <button
                type="button"
                className="lessons-primary-btn"
                onClick={onOpenTranslator}
              >
                Về Dịch ngoại tuyến ⇄
              </button>
            </div>
          ) : !meta.previewable ? (
            <div className="lessons-empty-card lessons-frame-fallback">
              <p className="lessons-fallback-icon">{meta.icon}</p>
              <strong>Tệp nén ({extBadge}) không xem trực tiếp</strong>
              <p>Hãy tải xuống hoặc mở trên Google Drive để giải nén và xem đầy đủ tài liệu.</p>
              <div className="lessons-fallback-actions">
                <a
                  className="lessons-primary-btn"
                  href={getDriveDownloadUrl(selectedFile.id)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  ↓ Tải xuống
                </a>
                <a
                  className="lessons-secondary-btn"
                  href={getDriveViewUrl(selectedFile.id)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Mở trên Drive ↗
                </a>
              </div>
            </div>
          ) : (
            <>
              {iframeLoading && (
                <div className="lessons-iframe-loader">
                  <span className="lessons-spinner" aria-hidden="true" />
                  <span>Đang tải bài giảng từ Google Drive...</span>
                </div>
              )}
              <iframe
                key={selectedFile.id}
                src={getDrivePreviewUrl(selectedFile.id)}
                title={displayName}
                className="lessons-iframe"
                allow="autoplay; fullscreen"
                allowFullScreen
                onLoad={() => setIframeLoading(false)}
              />
            </>
          )}
        </div>

        <div className="lessons-player-toolbar">
          <button
            type="button"
            className="lessons-nav-btn"
            disabled={!prevFile}
            onClick={() => prevFile && openLesson(selectedCourse, prevFile)}
          >
            ← Bài trước
          </button>
          <button
            type="button"
            className="lessons-nav-btn lessons-nav-practice"
            onClick={onOpenTranslator}
          >
            🎙️ Luyện nói
          </button>
          <button
            type="button"
            className="lessons-nav-btn"
            disabled={!nextFile}
            onClick={() => nextFile && openLesson(selectedCourse, nextFile)}
          >
            Bài tiếp →
          </button>
        </div>

        <div className="lessons-player-extlinks">
          <a
            href={getDriveViewUrl(selectedFile.id)}
            target="_blank"
            rel="noopener noreferrer"
            className="lessons-ext-link"
          >
            Mở toàn màn hình trên Drive ↗
          </a>
          <a
            href={getDriveDownloadUrl(selectedFile.id)}
            target="_blank"
            rel="noopener noreferrer"
            className="lessons-ext-link"
          >
            ↓ Tải tệp về máy
          </a>
        </div>
      </main>
    );
  }

  // =========================================================================
  // VIEW 2: COURSE DETAIL (LIST OF LESSONS)
  // =========================================================================
  if (selectedCourse) {
    const courseDoneCount = selectedCourse.files.filter((f) => doneIds.has(f.id)).length;
    const progressPct =
      selectedCourse.files.length > 0
        ? Math.round((courseDoneCount / selectedCourse.files.length) * 100)
        : 0;
    const isSaved = savedCourseIds.has(selectedCourse.id);
    const availableTypes = FILE_TYPE_ORDER.filter((t) => (selectedCourse.mc[t] || 0) > 0);
    const catMeta = CATEGORY_LABEL_MAP[selectedCourse.cat];

    return (
      <main className="lessons-stage">
        <div className="lessons-subnav">
          <button
            type="button"
            className="lessons-back-btn"
            onClick={() => {
              setSelectedCourseId(null);
              setSelectedFileId(null);
            }}
          >
            ← Danh sách khóa học
          </button>
          <button
            type="button"
            className={`lessons-star-btn${isSaved ? " is-saved" : ""}`}
            aria-label={isSaved ? "Bỏ lưu khóa học" : "Lưu khóa học"}
            onClick={(e) => toggleSavedCourse(selectedCourse.id, e)}
          >
            {isSaved ? "★ Đã lưu" : "☆ Lưu"}
          </button>
        </div>

        <div className="lessons-course-hero">
          <div className="lessons-hero-badges">
            <span className="lessons-chip-muted">
              {catMeta.icon} {catMeta.label}
            </span>
            {selectedCourse.hsk?.length ? (
              <span className="lessons-chip-hsk">
                {selectedCourse.hsk.length > 1
                  ? `HSK ${selectedCourse.hsk[0]}–${selectedCourse.hsk[selectedCourse.hsk.length - 1]}`
                  : `HSK ${selectedCourse.hsk[0]}`}
              </span>
            ) : null}
          </div>
          <h2 className="lessons-course-hero-title">{selectedCourse.title}</h2>
          <div className="lessons-hero-meta">
            <span>
              {selectedCourse.cnt} tài liệu · Đã học {courseDoneCount}/{selectedCourse.cnt} ({progressPct}%)
            </span>
            <a
              href={getDriveFolderUrl(selectedCourse.id)}
              target="_blank"
              rel="noopener noreferrer"
              className="lessons-ext-link"
            >
              Thư mục Drive ↗
            </a>
          </div>
          <div className="lessons-progress-track">
            <div className="lessons-progress-fill" style={{ width: `${progressPct}%` }} />
          </div>
        </div>

        <div className="lessons-search-row">
          <input
            type="search"
            className="lessons-search-input"
            value={courseSearch}
            onChange={(e) => setCourseSearch(e.target.value)}
            placeholder="Tìm bài học trong khóa này..."
            aria-label="Tìm bài học trong khóa này"
          />
        </div>

        {availableTypes.length > 1 && (
          <div className="lessons-chip-strip">
            <button
              type="button"
              className={`lessons-filter-chip${courseTypeFilter === "all" ? " is-active" : ""}`}
              onClick={() => setCourseTypeFilter("all")}
            >
              Tất cả ({selectedCourse.cnt})
            </button>
            {availableTypes.map((t) => (
              <button
                key={t}
                type="button"
                className={`lessons-filter-chip${courseTypeFilter === t ? " is-active" : ""}`}
                onClick={() => setCourseTypeFilter(t)}
              >
                {FILE_TYPE_META[t].icon} {FILE_TYPE_META[t].label} ({selectedCourse.mc[t]})
              </button>
            ))}
          </div>
        )}

        <div className="lessons-scroll-list">
          {filteredCourseFiles.length === 0 ? (
            <div className="lessons-empty-card">
              <p>Không tìm thấy bài học phù hợp.</p>
            </div>
          ) : (
            groupedCourseFiles.map((grp) => {
              const showGroupHeader = groupedCourseFiles.length > 1 || grp.key !== "__root__";
              const isCollapsed = collapsedGroups.has(grp.key);
              return (
                <section key={grp.key} className="lessons-group-card">
                  {showGroupHeader && (
                    <button
                      type="button"
                      className="lessons-group-header"
                      onClick={() => toggleGroup(grp.key)}
                    >
                      <span className="lessons-group-title">
                        📁 {grp.label}
                      </span>
                      <span className="lessons-group-meta">
                        {grp.items.length} bài {isCollapsed ? "▸" : "▾"}
                      </span>
                    </button>
                  )}
                  {!isCollapsed && (
                    <div className="lessons-file-list">
                      {grp.items.map((file) => {
                        const meta = FILE_TYPE_META[file.t];
                        const isDone = doneIds.has(file.id);
                        return (
                          <div
                            key={file.id}
                            className={`lessons-file-row${isDone ? " is-done" : ""}`}
                            role="button"
                            tabIndex={0}
                            onClick={() => openLesson(selectedCourse, file)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                openLesson(selectedCourse, file);
                              }
                            }}
                          >
                            <span className="lessons-file-icon" aria-hidden="true">
                              {meta.icon}
                            </span>
                            <div className="lessons-file-info">
                              <span className="lessons-file-name">{stripFileExt(file.n)}</span>
                              <span className="lessons-file-ext">
                                {getFileExtBadge(file.n, file.t)}
                              </span>
                            </div>
                            <button
                              type="button"
                              className={`lessons-check-btn${isDone ? " is-done" : ""}`}
                              title={isDone ? "Bỏ đánh dấu đã học" : "Đánh dấu đã học"}
                              aria-label={isDone ? "Bỏ đánh dấu đã học" : "Đánh dấu đã học"}
                              onClick={(e) => toggleDone(file.id, e)}
                            >
                              {isDone ? "✓" : ""}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              );
            })
          )}

          {selectedCourse.trunc && (
            <div className="lessons-trunc-note">
              <span>Khóa này có thêm tài liệu trên Google Drive.</span>
              <a
                href={getDriveFolderUrl(selectedCourse.id)}
                target="_blank"
                rel="noopener noreferrer"
                className="lessons-ext-link"
              >
                Mở toàn bộ trên Drive ↗
              </a>
            </div>
          )}
        </div>
      </main>
    );
  }

  // =========================================================================
  // VIEW 1: COURSE CATALOG HOME
  // =========================================================================
  const totalDoneCount = doneIds.size;
  const displayedCourses = filteredCourses.slice(0, visibleCourseLimit);

  return (
    <main className="lessons-stage">
      <div className="lessons-summary-bar">
        <div>
          <h2 className="lessons-main-title">Bài giảng tiếng Trung</h2>
          <p className="lessons-main-sub">
            {catalog.totalCourses} khóa học · {catalog.totalFiles.toLocaleString("vi-VN")} bài giảng
            {totalDoneCount > 0 ? ` · ✓ ${totalDoneCount} đã học` : ""}
          </p>
        </div>
        <a
          href={catalog.rootUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="lessons-drive-badge"
          title="Mở thư mục gốc trên Google Drive"
        >
          Drive ↗
        </a>
      </div>

      {lastLesson && !searchQuery && category === "all" && hskFilter === null && (
        <button
          type="button"
          className="lessons-resume-card"
          onClick={() => {
            const c = catalog.courses.find((x) => x.id === lastLesson.courseId);
            const f = c?.files.find((x) => x.id === lastLesson.fileId);
            if (c && f) openLesson(c, f);
            else if (c) openCourse(c.id);
          }}
        >
          <span className="lessons-resume-icon" aria-hidden="true">
            ▶
          </span>
          <span className="lessons-resume-text">
            <strong>Tiếp tục học</strong>
            <span>
              {stripFileExt(lastLesson.fileName)} · {lastLesson.courseTitle}
            </span>
          </span>
        </button>
      )}

      <div className="lessons-search-row">
        <input
          id="lessons-search-input"
          type="search"
          className="lessons-search-input"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Tìm khóa học, HSK, giao tiếp, từ vựng, bộ thủ..."
          aria-label="Tìm kiếm bài giảng tiếng Trung"
        />
      </div>

      <div className="lessons-chip-strip" role="tablist" aria-label="Danh mục bài giảng">
        {LESSON_CATEGORIES.map((cat) => {
          const count = categoryCounts[cat.id] || 0;
          if (cat.id === "saved" && count === 0 && category !== "saved") return null;
          return (
            <button
              key={cat.id}
              type="button"
              role="tab"
              aria-selected={category === cat.id}
              className={`lessons-filter-chip${category === cat.id ? " is-active" : ""}`}
              onClick={() => setCategory(cat.id)}
            >
              {cat.icon} {cat.shortLabel} ({count})
            </button>
          );
        })}
      </div>

      <div className="lessons-hsk-strip" aria-label="Lọc theo cấp độ HSK">
        <button
          type="button"
          className={`lessons-hsk-pill${hskFilter === null ? " is-active" : ""}`}
          onClick={() => setHskFilter(null)}
        >
          Mọi cấp độ
        </button>
        {[1, 2, 3, 4, 5, 6].map((lvl) => (
          <button
            key={lvl}
            type="button"
            className={`lessons-hsk-pill${hskFilter === lvl ? " is-active" : ""}`}
            onClick={() => setHskFilter(hskFilter === lvl ? null : lvl)}
          >
            HSK {lvl}
          </button>
        ))}
      </div>

      <div className="lessons-scroll-list">
        {matchingDirectLessons.length > 0 && (
          <section className="lessons-group-card">
            <div className="lessons-group-header lessons-group-static">
              <span className="lessons-group-title">
                🔎 Bài học khớp trực tiếp ({matchingDirectLessons.length})
              </span>
            </div>
            <div className="lessons-file-list">
              {matchingDirectLessons.map(({ course, file }) => (
                <button
                  key={`${course.id}-${file.id}`}
                  type="button"
                  className="lessons-file-row"
                  onClick={() => openLesson(course, file)}
                >
                  <span className="lessons-file-icon" aria-hidden="true">
                    {FILE_TYPE_META[file.t].icon}
                  </span>
                  <span className="lessons-file-info">
                    <span className="lessons-file-name">{stripFileExt(file.n)}</span>
                    <span className="lessons-file-sub">{course.title}</span>
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}

        {displayedCourses.length === 0 ? (
          <div className="lessons-empty-card">
            <p>
              {category === "saved"
                ? "Bạn chưa lưu khóa học nào. Chạm ☆ trên khóa học để lưu lại."
                : "Không tìm thấy khóa học phù hợp với từ khóa."}
            </p>
            {(searchQuery || hskFilter !== null || category !== "all") && (
              <button
                type="button"
                className="lessons-primary-btn"
                onClick={() => {
                  setSearchQuery("");
                  setHskFilter(null);
                  setCategory("all");
                }}
              >
                Xem tất cả khóa học
              </button>
            )}
          </div>
        ) : (
          <div className="lessons-course-grid">
            {displayedCourses.map((course) => {
              const catMeta = CATEGORY_LABEL_MAP[course.cat];
              const isSaved = savedCourseIds.has(course.id);
              const doneCnt = course.files.filter((f) => doneIds.has(f.id)).length;
              const pct = course.cnt > 0 ? Math.round((doneCnt / course.cnt) * 100) : 0;

              return (
                <article
                  key={course.id}
                  className="lessons-course-card"
                  role="button"
                  tabIndex={0}
                  onClick={() => openCourse(course.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      openCourse(course.id);
                    }
                  }}
                >
                  <div className="lessons-card-top">
                    <div className="lessons-card-badges">
                      <span className="lessons-num-badge">#{course.num}</span>
                      <span className="lessons-chip-muted">
                        {catMeta.icon} {catMeta.label}
                      </span>
                      {course.hsk?.length ? (
                        <span className="lessons-chip-hsk">
                          {course.hsk.length > 1
                            ? `HSK ${course.hsk[0]}–${course.hsk[course.hsk.length - 1]}`
                            : `HSK ${course.hsk[0]}`}
                        </span>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      className={`lessons-card-star${isSaved ? " is-saved" : ""}`}
                      aria-label={isSaved ? "Bỏ lưu khóa học" : "Lưu khóa học"}
                      onClick={(e) => toggleSavedCourse(course.id, e)}
                    >
                      {isSaved ? "★" : "☆"}
                    </button>
                  </div>

                  <h3 className="lessons-card-title">{course.title}</h3>

                  <div className="lessons-card-media">
                    {(["video", "audio", "pdf", "slide", "doc", "image", "archive"] as LessonFileType[]).map(
                      (t) =>
                        course.mc[t] ? (
                          <span key={t} className="lessons-media-pill">
                            {FILE_TYPE_META[t].icon} {course.mc[t]} {FILE_TYPE_META[t].label}
                          </span>
                        ) : null
                    )}
                  </div>

                  {doneCnt > 0 && (
                    <div className="lessons-card-progress">
                      <div className="lessons-progress-track">
                        <div className="lessons-progress-fill" style={{ width: `${pct}%` }} />
                      </div>
                      <span>
                        {doneCnt}/{course.cnt}
                      </span>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}

        {filteredCourses.length > visibleCourseLimit && (
          <button
            type="button"
            className="lessons-load-more-btn"
            onClick={() => setVisibleCourseLimit((n) => n + 30)}
          >
            Xem thêm ({filteredCourses.length - visibleCourseLimit} khóa học còn lại)
          </button>
        )}
      </div>
    </main>
  );
};

export default ChineseLessons;
