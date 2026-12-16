import { IconName } from './icon/icon.component';
import { ActivityEvent, Item } from '../core/api/drive.models';

// 1536 -> "1.5 KB"
export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined) {
    return '';
  }
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value.toFixed(unit === 0 || value >= 100 ? 0 : 1)} ${units[unit]}`;
}

// "2026-02-19"
export function formatDate(iso: string | null | undefined): string {
  return iso ? iso.slice(0, 10) : '';
}

// "3 min ago", "yesterday", "2026-02-19"
export function timeAgo(iso: string): string {
  const seconds = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 60) return 'just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} h ago`;
  if (seconds < 172800) return 'yesterday';
  if (seconds < 604800) return `${Math.floor(seconds / 86400)} days ago`;
  return formatDate(iso);
}

export function initials(name: string | null | undefined): string {
  return (name || '?')
    .split(/[\s._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');
}

// ---- file kinds: the left "File categories" and the icon/colour of a card ----

export type Category = 'documents' | 'images' | 'videos' | 'audio' | 'archives';

export const CATEGORIES: { key: Category; label: string; icon: IconName }[] = [
  { key: 'documents', label: 'Documents', icon: 'file-text' },
  { key: 'images', label: 'Images', icon: 'image' },
  { key: 'videos', label: 'Videos', icon: 'video' },
  { key: 'audio', label: 'Audio', icon: 'music' },
  { key: 'archives', label: 'Archives', icon: 'archive' },
];

export function categoryOf(item: Item): Category | null {
  const type = item.mimeType ?? '';
  const name = item.name.toLowerCase();
  if (type.startsWith('image/')) return 'images';
  if (type.startsWith('video/')) return 'videos';
  if (type.startsWith('audio/')) return 'audio';
  if (/zip|tar|gzip|7z|rar|compressed/.test(type) || /\.(zip|rar|7z|tar|gz)$/.test(name)) {
    return 'archives';
  }
  if (/pdf|text|document|msword|sheet|excel|presentation|powerpoint|json|xml/.test(type)) {
    return 'documents';
  }
  return null;
}

// the coloured tile of a file card
export function kindStyle(item: Item): { icon: IconName; tint: string } {
  if (item.type === 'FOLDER') return { icon: 'folder', tint: 'bg-amber-50 text-amber-500' };
  switch (categoryOf(item)) {
    case 'images':
      return { icon: 'image', tint: 'bg-pink-50 text-pink-500' };
    case 'videos':
      return { icon: 'video', tint: 'bg-violet-50 text-violet-500' };
    case 'audio':
      return { icon: 'music', tint: 'bg-emerald-50 text-emerald-600' };
    case 'archives':
      return { icon: 'archive', tint: 'bg-orange-50 text-orange-500' };
    case 'documents':
      return { icon: 'file-text', tint: 'bg-blue-50 text-blue-500' };
    default:
      return { icon: 'file', tint: 'bg-stone-100 text-stone-500' };
  }
}

// the folder tiles get one colour each, always the same for the same folder
const FOLDER_TINTS = [
  'bg-amber-50 text-amber-500',
  'bg-pink-50 text-pink-500',
  'bg-emerald-50 text-emerald-600',
  'bg-indigo-50 text-indigo-500',
  'bg-sky-50 text-sky-500',
];
export function folderTint(id: number): string {
  return FOLDER_TINTS[id % FOLDER_TINTS.length];
}

// "Sara renamed Report.pdf"
export function describe(event: ActivityEvent): string {
  const who = event.actor?.fullName ?? 'Someone';
  const what = event.itemName;
  const d = event.details ?? {};
  switch (event.type) {
    case 'ITEM_CREATED':
      return `${who} added ${what}`;
    case 'ITEM_RENAMED':
      return `${who} renamed ${d['oldName']} to ${d['newName']}`;
    case 'ITEM_MOVED':
      return `${who} moved ${what}`;
    case 'ITEM_TRASHED':
      return `${who} moved ${what} to the trash`;
    case 'ITEM_RESTORED':
      return `${who} restored ${what}`;
    case 'ITEM_DELETED':
      return `${who} deleted ${what} forever`;
    case 'VERSION_ADDED':
      return `${who} uploaded version ${d['versionNumber']} of ${what}`;
    case 'DRAFT_STARTED':
      return `${who} started a draft of ${what}`;
    case 'DRAFT_PUBLISHED':
      return `${who} published a draft of ${what}`;
    case 'DRAFT_DISCARDED':
      return `${who} discarded the draft of ${what}`;
    case 'ACCESS_CHANGED':
      return `${who} changed access on ${what} to ${d['newRole']}`;
    case 'ACCESS_REVOKED':
      return d['left'] ? `${who} left ${what}` : `${who} removed access to ${what}`;
    case 'ACCESS_GRANTED':
      return `${who} gave access to ${what}`;
    case 'LINK_CREATED':
      return `${who} created a share link for ${what}`;
    case 'LINK_REVOKED':
      return `${who} revoked a share link of ${what}`;
    case 'COMMENT_ADDED':
      return `${who} commented on ${what}`;
    case 'COMMENT_RESOLVED':
      return `${who} resolved a comment on ${what}`;
    case 'TEXT_EXTRACTED':
      return `Text was extracted from ${what}`;
    case 'INVITATION_SENT':
      return `${who} invited you to ${what} as ${d['role']}`;
    case 'INVITATION_ACCEPTED':
      return `${who} accepted the invitation to ${what}`;
    case 'INVITATION_DECLINED':
      return `${who} declined the invitation to ${what}`;
  }
}

// opens a downloaded Blob as a file "Save as"
export function saveBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
