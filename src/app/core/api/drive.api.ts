import { HttpClient, HttpEvent, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import {
  AccessList,
  AccessRole,
  ActivityEvent,
  Extraction,
  Invitation,
  Item,
  ItemDetail,
  Notification,
  PageResponse,
  Permission,
  ShareLink,
  Version,
} from './drive.models';

// Every call to the drive backend, in one place. Pages never build URLs themselves.
@Injectable({ providedIn: 'root' })
export class DriveApi {
  private readonly http = inject(HttpClient);

  // ---- items ----

  list(parentId: number | null, page = 0, size = 100, sort?: string): Observable<PageResponse<Item>> {
    return this.http.get<PageResponse<Item>>('/api/items', {
      params: params({ parentId, page, size, sort }),
    });
  }

  get(id: number): Observable<ItemDetail> {
    return this.http.get<ItemDetail>(`/api/items/${id}`);
  }

  createFolder(name: string, parentId: number | null): Observable<Item> {
    return this.http.post<Item>('/api/folders', { name, parentId });
  }

  rename(id: number, name: string): Observable<Item> {
    return this.http.patch<Item>(`/api/items/${id}`, { name });
  }

  move(id: number, parentId: number | null): Observable<Item> {
    return this.http.post<Item>(`/api/items/${id}/move`, { parentId });
  }

  search(q: string, page = 0, size = 100): Observable<PageResponse<Item>> {
    return this.http.get<PageResponse<Item>>('/api/search', { params: params({ q, page, size }) });
  }

  // ---- files ----

  // reportProgress: the page shows a progress bar while the bytes go up
  upload(file: File, parentId: number | null): Observable<HttpEvent<Item>> {
    const form = new FormData();
    form.append('file', file, file.name);
    return this.http.post<Item>('/api/files', form, {
      params: params({ parentId }),
      reportProgress: true,
      observe: 'events',
    });
  }

  // a Blob: the browser can't send our token on a plain <a href> link
  content(id: number, versionId?: number): Observable<Blob> {
    return this.http.get(`/api/items/${id}/content`, {
      params: params({ versionId }),
      responseType: 'blob',
    });
  }

  versions(id: number): Observable<PageResponse<Version>> {
    return this.http.get<PageResponse<Version>>(`/api/items/${id}/versions`, {
      params: params({ size: 50 }),
    });
  }

  restoreVersion(id: number, versionId: number): Observable<Version> {
    return this.http.post<Version>(`/api/items/${id}/versions/${versionId}/restore`, {});
  }

  text(id: number): Observable<Extraction> {
    return this.http.get<Extraction>(`/api/items/${id}/text`);
  }

  // ---- stars, recent, shared, trash ----

  star(id: number): Observable<void> {
    return this.http.put<void>(`/api/items/${id}/star`, {});
  }

  unstar(id: number): Observable<void> {
    return this.http.delete<void>(`/api/items/${id}/star`);
  }

  starred(size = 100): Observable<PageResponse<Item>> {
    return this.http.get<PageResponse<Item>>('/api/starred', { params: params({ size }) });
  }

  recent(size = 100): Observable<PageResponse<Item>> {
    return this.http.get<PageResponse<Item>>('/api/recent', { params: params({ size }) });
  }

  sharedWithMe(size = 100): Observable<PageResponse<Item>> {
    return this.http.get<PageResponse<Item>>('/api/shared-with-me', { params: params({ size }) });
  }

  trash(id: number): Observable<void> {
    return this.http.post<void>(`/api/items/${id}/trash`, {});
  }

  trashList(size = 100): Observable<PageResponse<Item>> {
    return this.http.get<PageResponse<Item>>('/api/trash', { params: params({ size }) });
  }

  restore(id: number): Observable<Item> {
    return this.http.post<Item>(`/api/items/${id}/restore`, {});
  }

  deleteForever(id: number): Observable<void> {
    return this.http.delete<void>(`/api/items/${id}`);
  }

  emptyTrash(): Observable<void> {
    return this.http.delete<void>('/api/trash');
  }

  // ---- sharing ----

  permissions(id: number): Observable<AccessList> {
    return this.http.get<AccessList>(`/api/items/${id}/permissions`);
  }

  changeRole(id: number, userId: number, role: AccessRole): Observable<Permission> {
    return this.http.patch<Permission>(`/api/items/${id}/permissions/${userId}`, { role });
  }

  removeAccess(id: number, userId: number): Observable<void> {
    return this.http.delete<void>(`/api/items/${id}/permissions/${userId}`);
  }

  invite(id: number, email: string, role: AccessRole): Observable<Invitation> {
    return this.http.post<Invitation>(`/api/items/${id}/invitations`, { email, role });
  }

  pendingInvitations(id: number): Observable<Invitation[]> {
    return this.http.get<Invitation[]>(`/api/items/${id}/invitations`);
  }

  revokeInvitation(invitationId: number): Observable<void> {
    return this.http.delete<void>(`/api/invitations/${invitationId}`);
  }

  acceptInvitation(invitationId: number): Observable<Item> {
    return this.http.post<Item>(`/api/invitations/${invitationId}/accept`, {});
  }

  declineInvitation(invitationId: number): Observable<void> {
    return this.http.post<void>(`/api/invitations/${invitationId}/decline`, {});
  }

  createLink(id: number, password: string | null): Observable<ShareLink> {
    return this.http.post<ShareLink>(`/api/items/${id}/links`, { password: password || null });
  }

  // ---- activity & notifications ----

  feed(page = 0, size = 30): Observable<PageResponse<ActivityEvent>> {
    return this.http.get<PageResponse<ActivityEvent>>('/api/activity', { params: params({ page, size }) });
  }

  notifications(size = 20): Observable<PageResponse<Notification>> {
    return this.http.get<PageResponse<Notification>>('/api/me/notifications', {
      params: params({ size }),
    });
  }

  unreadCount(): Observable<{ count: number }> {
    return this.http.get<{ count: number }>('/api/me/notifications/unread-count');
  }

  markAllRead(): Observable<void> {
    return this.http.post<void>('/api/me/notifications/read-all', {});
  }
}

// drops null/undefined, so "?parentId=" is never sent for the root
function params(values: Record<string, string | number | null | undefined>): HttpParams {
  let result = new HttpParams();
  for (const [key, value] of Object.entries(values)) {
    if (value !== null && value !== undefined && value !== '') {
      result = result.set(key, String(value));
    }
  }
  return result;
}
