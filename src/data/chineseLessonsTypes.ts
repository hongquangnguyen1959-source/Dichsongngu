export type LessonCategoryId =
  | "roadmap"
  | "speaking"
  | "vocab"
  | "hanzi"
  | "exam"
  | "slides"
  | "career"
  | "media";

export type LessonFileType =
  | "video"
  | "audio"
  | "pdf"
  | "slide"
  | "doc"
  | "image"
  | "archive"
  | "other";

export interface LessonFileItem {
  id: string;
  n: string;
  t: LessonFileType;
  g?: string;
}

export interface LessonCourse {
  id: string;
  num: number;
  title: string;
  cat: LessonCategoryId;
  hsk?: number[];
  cnt: number;
  mc: Partial<Record<LessonFileType, number>>;
  trunc?: boolean;
  files: LessonFileItem[];
}

export interface ChineseLessonsCatalog {
  rootTitle: string;
  rootUrl: string;
  updatedAt: string;
  totalCourses: number;
  totalFiles: number;
  courses: LessonCourse[];
}

export interface LessonCategoryMeta {
  id: LessonCategoryId | "all" | "saved";
  label: string;
  shortLabel: string;
  icon: string;
}

export const LESSON_CATEGORIES: LessonCategoryMeta[] = [
  { id: "all", label: "Tất cả khóa học", shortLabel: "Tất cả", icon: "📚" },
  { id: "saved", label: "Đã lưu", shortLabel: "Đã lưu", icon: "⭐" },
  { id: "roadmap", label: "Lộ trình & Giáo trình", shortLabel: "Lộ trình", icon: "🧭" },
  { id: "speaking", label: "Giao tiếp & Đàm thoại", shortLabel: "Giao tiếp", icon: "💬" },
  { id: "vocab", label: "Từ vựng & Ngữ pháp", shortLabel: "Từ vựng", icon: "📝" },
  { id: "hanzi", label: "Phát âm & Chữ Hán", shortLabel: "Chữ Hán", icon: "漢" },
  { id: "exam", label: "Đề thi & Luyện tập", shortLabel: "Đề thi", icon: "🎯" },
  { id: "slides", label: "Slide PowerPoint", shortLabel: "Slide PPT", icon: "📊" },
  { id: "career", label: "Chuyên ngành", shortLabel: "Ngành nghề", icon: "💼" },
  { id: "media", label: "Truyện, Bài hát & Trẻ em", shortLabel: "Giải trí", icon: "🎵" }
];

export const CATEGORY_LABEL_MAP: Record<LessonCategoryId, { label: string; icon: string }> = {
  roadmap: { label: "Lộ trình", icon: "🧭" },
  speaking: { label: "Giao tiếp", icon: "💬" },
  vocab: { label: "Từ vựng", icon: "📝" },
  hanzi: { label: "Chữ Hán", icon: "漢" },
  exam: { label: "Đề thi", icon: "🎯" },
  slides: { label: "Slide PPT", icon: "📊" },
  career: { label: "Chuyên ngành", icon: "💼" },
  media: { label: "Truyện & Nhạc", icon: "🎵" }
};

export const FILE_TYPE_META: Record<
  LessonFileType,
  { label: string; badge: string; icon: string; previewable: boolean }
> = {
  video: { label: "Video", badge: "VIDEO", icon: "🎬", previewable: true },
  audio: { label: "Audio", badge: "MP3", icon: "🎧", previewable: true },
  pdf: { label: "PDF", badge: "PDF", icon: "📄", previewable: true },
  slide: { label: "Slide", badge: "PPT", icon: "📊", previewable: true },
  doc: { label: "Tài liệu", badge: "DOC", icon: "📃", previewable: true },
  image: { label: "Hình ảnh", badge: "IMG", icon: "🖼️", previewable: true },
  archive: { label: "File nén", badge: "ZIP", icon: "📦", previewable: false },
  other: { label: "Tệp khác", badge: "FILE", icon: "📎", previewable: true }
};

export function getDrivePreviewUrl(fileId: string): string {
  return `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/preview`;
}

export function getDriveViewUrl(fileId: string): string {
  return `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/view`;
}

export function getDriveDownloadUrl(fileId: string): string {
  return `https://drive.google.com/uc?export=download&id=${encodeURIComponent(fileId)}`;
}

export function getDriveFolderUrl(folderId: string): string {
  return `https://drive.google.com/drive/folders/${encodeURIComponent(folderId)}`;
}

export function stripFileExt(filename: string): string {
  return filename.replace(/\.(mp4|webm|mkv|mov|avi|m2ts|flv|wmv|3gp|mp3|wav|m4a|ogg|aac|flac|wma|pdf|pptx?|ppsx?|docx?|rtf|txt|xlsx?|csv|jpe?g|png|webp|gif|zip|rar|7z)$/i, "");
}

export function getFileExtBadge(filename: string, type: LessonFileType): string {
  const m = filename.match(/\.([A-Za-z0-9]{2,5})$/);
  if (m) return m[1].toUpperCase();
  return FILE_TYPE_META[type].badge;
}

export function normalizeSearchText(str: string): string {
  return str
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/\s+/g, " ")
    .trim();
}
