// The same shapes as the Java records of the drive backend

export interface PageResponse<T> {
  items: T[];
  page: number;
  size: number;
  totalItems: number;
  totalPages: number;
}

export type ItemType = 'FOLDER' | 'FILE';
export type Access = 'NONE' | 'VIEWER' | 'COMMENTER' | 'EDITOR' | 'OWNER';
export type AccessRole = 'VIEWER' | 'COMMENTER' | 'EDITOR';

export interface Item {
  id: number;
  parentId: number | null;
  ownerId: number;
  type: ItemType;
  name: string;
  sizeBytes: number | null; // files only
  mimeType: string | null; // files only
  versionNumber: number | null; // files only
  createdAt: string;
  updatedAt: string | null;
}

export interface PathEntry {
  id: number;
  name: string;
}

export interface ItemDetail {
  item: Item;
  path: PathEntry[];
  access: Access;
}

export interface UserSummary {
  id: number;
  fullName: string;
  email: string;
}

export interface Version {
  id: number;
  versionNumber: number;
  sizeBytes: number;
  mimeType: string;
  changeNote: string | null;
  createdBy: UserSummary;
  current: boolean;
  createdAt: string;
}

export interface Permission {
  user: UserSummary;
  role: AccessRole;
  grantedBy: UserSummary;
  expiresAt: string | null;
  createdAt: string;
}

export interface AccessList {
  owner: UserSummary;
  people: Permission[];
}

export interface Invitation {
  id: number;
  itemId: number;
  itemName: string;
  itemType: ItemType;
  email: string;
  role: AccessRole;
  status: 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'REVOKED';
  invitedBy: UserSummary;
  expiresAt: string;
  createdAt: string;
}

export interface ShareLink {
  id: number;
  token: string | null; // only in the answer to "create"
  role: AccessRole;
  hasPassword: boolean;
  expiresAt: string | null;
  revokedAt: string | null;
  active: boolean;
  createdAt: string;
}

export type ActivityType =
  | 'ITEM_CREATED' | 'ITEM_RENAMED' | 'ITEM_MOVED' | 'ITEM_TRASHED' | 'ITEM_RESTORED' | 'ITEM_DELETED'
  | 'VERSION_ADDED' | 'DRAFT_STARTED' | 'DRAFT_PUBLISHED' | 'DRAFT_DISCARDED'
  | 'ACCESS_GRANTED' | 'ACCESS_CHANGED' | 'ACCESS_REVOKED' | 'LINK_CREATED' | 'LINK_REVOKED'
  | 'COMMENT_ADDED' | 'COMMENT_RESOLVED' | 'TEXT_EXTRACTED'
  | 'INVITATION_SENT' | 'INVITATION_ACCEPTED' | 'INVITATION_DECLINED';

export interface ActivityEvent {
  id: number;
  type: ActivityType;
  actor: UserSummary | null;
  itemId: number | null;
  itemName: string;
  details: Record<string, unknown> | null;
  createdAt: string;
}

export interface Notification {
  id: number;
  activity: ActivityEvent;
  invitationId: number | null;
  readAt: string | null;
  createdAt: string;
}

export interface Extraction {
  jobId: number;
  status: 'PENDING' | 'RUNNING' | 'SUCCEEDED' | 'FAILED';
  engine: string;
  attempts: number;
  pageCount: number | null;
  errorMessage: string | null;
  pages: { pageNumber: number; content: string; confidence: number | null }[];
}
