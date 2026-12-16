import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NgTemplateOutlet } from '@angular/common';
import { HttpEventType } from '@angular/common/http';
import { Router, RouterLink } from '@angular/router';
import { Observable, Subscription, forkJoin, map, of } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { DriveApi } from '../../core/api/drive.api';
import { DriveEvents } from '../../core/api/drive-events';
import {
  AccessList,
  AccessRole,
  Extraction,
  Invitation,
  Item,
  ItemDetail,
  PageResponse,
  Version,
} from '../../core/api/drive.models';
import { IconComponent } from '../../shared/icon/icon.component';
import { ModalComponent } from '../../shared/ui/modal.component';
import { ToastService } from '../../shared/ui/toasts.component';
import {
  CATEGORIES,
  Category,
  categoryOf,
  folderTint,
  formatBytes,
  formatDate,
  kindStyle,
  saveBlob,
} from '../../shared/format';

type Mode = 'all' | 'recent' | 'starred' | 'shared' | 'trash' | 'search';
type Layout = 'grid' | 'list';
type SortBy = 'date' | 'name';

type Dialog =
  | { kind: 'new-folder' }
  | { kind: 'rename'; item: Item }
  | { kind: 'share'; item: Item }
  | { kind: 'details'; item: Item }
  | { kind: 'delete'; item: Item | null }; // null = empty the whole trash

interface Upload {
  id: number;
  name: string;
  progress: number; // 0-100
  status: 'uploading' | 'done' | 'error';
  error?: string;
}

const LAYOUT_KEY = 'drive.layout';
const THUMB_MAX_BYTES = 15 * 1024 * 1024;
const MODE_TITLES: Record<Mode, string> = {
  all: 'All Files',
  recent: 'Recents',
  starred: 'Starred',
  shared: 'Shared with me',
  trash: 'Trash',
  search: 'Search',
};

/**
 * The whole drive in one page. The URL says what to show, so every view can be bookmarked and
 * the back button works: ?folder=12, ?view=starred, ?type=images, ?q=invoice
 */
@Component({
  selector: 'app-file-manager',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, FormsModule, NgTemplateOutlet, IconComponent, ModalComponent],
  templateUrl: './file-manager.component.html',
  host: { '(document:click)': 'onDocumentClick($event)' },
})
export class FileManagerComponent {
  private readonly api = inject(DriveApi);
  private readonly auth = inject(AuthService);
  private readonly events = inject(DriveEvents);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  // ---- from the URL (withComponentInputBinding) ----
  readonly folder = input<string>();
  readonly view = input<string>();
  readonly type = input<string>();
  readonly q = input<string>();

  protected readonly folderId = computed(() => (this.folder() ? Number(this.folder()) : null));
  protected readonly mode = computed<Mode>(() => {
    if (this.q()) return 'search';
    const view = this.view();
    return view === 'recent' || view === 'starred' || view === 'shared' || view === 'trash' ? view : 'all';
  });
  protected readonly category = computed<Category | null>(
    () => CATEGORIES.find((c) => c.key === this.type())?.key ?? null,
  );

  // ---- page state ----
  protected readonly layout = signal<Layout>((localStorage.getItem(LAYOUT_KEY) as Layout) || 'grid');
  protected readonly sortBy = signal<SortBy>('date');
  protected readonly filterText = signal('');
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly items = signal<Item[]>([]);
  protected readonly detail = signal<ItemDetail | null>(null); // the open folder: breadcrumb + my access
  protected readonly selected = signal<Set<number>>(new Set());
  protected readonly openMenuId = signal<number | null>(null);
  protected readonly dialog = signal<Dialog | null>(null);
  protected readonly uploads = signal<Upload[]>([]);
  protected readonly dragOver = signal(false);
  private readonly reloadTick = signal(0);

  // ---- the left panel ----
  protected readonly starredIds = signal<Set<number>>(new Set());
  protected readonly counts = signal({ all: 0, starred: 0, shared: 0, trash: 0 });
  protected readonly user = this.auth.user;
  protected readonly storagePercent = computed(() => {
    const user = this.user();
    return user ? Math.min(100, Math.round((user.storageUsedBytes / user.storageQuotaBytes) * 100)) : 0;
  });

  // ---- thumbnails of images (blob URLs, made once per version) ----
  protected readonly thumbs = signal<Map<string, string>>(new Map());

  // ---- what is shown ----
  protected readonly visible = computed(() => {
    const text = this.filterText().trim().toLowerCase();
    const category = this.category();
    return this.items().filter(
      (item) =>
        (!text || item.name.toLowerCase().includes(text)) &&
        (!category || (item.type === 'FILE' && categoryOf(item) === category)),
    );
  });
  protected readonly folders = computed(() => this.sorted(this.visible().filter((i) => i.type === 'FOLDER')));
  protected readonly files = computed(() => this.sorted(this.visible().filter((i) => i.type === 'FILE')));

  protected readonly listRows = computed(() => [...this.folders(), ...this.files()]);

  protected clearSelection(): void {
    this.selected.set(new Set());
  }

  protected readonly title = computed(() => {
    if (this.mode() === 'all' && this.category()) {
      return CATEGORIES.find((c) => c.key === this.category())!.label;
    }
    if (this.mode() === 'all' && this.detail()) return this.detail()!.item.name;
    return this.mode() === 'search' ? `Results for “${this.q()}”` : MODE_TITLES[this.mode()];
  });

  // can I add files here? my root, or a folder where I'm editor or owner
  protected readonly readOnly = this.auth.readOnly;
  protected readonly canEdit = computed(() => {
    if (this.readOnly() || this.mode() !== 'all') return false;
    const access = this.detail()?.access;
    return !this.folderId() || access === 'EDITOR' || access === 'OWNER';
  });
  protected readonly showOverview = computed(
    () => this.mode() === 'all' && !this.folderId() && !this.category(),
  );

  protected readonly categories = CATEGORIES;
  protected readonly formatBytes = formatBytes;
  protected readonly formatDate = formatDate;
  protected readonly kindStyle = kindStyle;
  protected readonly folderTint = folderTint;

  private loadSub?: Subscription;
  private nextUploadId = 1;

  constructor() {
    // reload when the URL, the sort, or "something changed" moves
    effect(() => {
      const mode = this.mode();
      const folderId = this.folderId();
      const q = this.q();
      const sortBy = this.sortBy();
      this.reloadTick();
      this.events.changed();
      untracked(() => this.load(mode, folderId, q ?? '', sortBy));
    });
    effect(() => {
      this.reloadTick();
      this.events.changed();
      untracked(() => this.loadSidebar());
    });
    effect(() => localStorage.setItem(LAYOUT_KEY, this.layout()));
    // new images on screen: fetch their thumbnails
    effect(() => {
      const images = this.files().filter((f) => categoryOf(f) === 'images');
      untracked(() => this.loadThumbnails(images));
    });

    inject(DestroyRef).onDestroy(() => {
      this.loadSub?.unsubscribe();
      this.thumbs().forEach((url) => URL.revokeObjectURL(url));
    });
  }

  // ───────── loading ─────────

  protected reload(): void {
    this.reloadTick.update((n) => n + 1);
  }

  private load(mode: Mode, folderId: number | null, q: string, sortBy: SortBy): void {
    this.loadSub?.unsubscribe();
    this.loading.set(true);
    this.error.set(null);
    this.selected.set(new Set());
    this.openMenuId.set(null);

    const sort = sortBy === 'name' ? 'name,asc' : 'updatedAt,desc';
    const page$: Observable<PageResponse<Item>> = {
      all: () => this.api.list(folderId, 0, 100, sort),
      recent: () => this.api.recent(),
      starred: () => this.api.starred(),
      shared: () => this.api.sharedWithMe(),
      trash: () => this.api.trashList(),
      search: () => this.api.search(q),
    }[mode]();
    const detail$: Observable<ItemDetail | null> =
      mode === 'all' && folderId ? this.api.get(folderId) : of(null);

    this.loadSub = forkJoin([page$, detail$]).subscribe({
      next: ([page, detail]) => {
        this.items.set(page.items);
        this.detail.set(detail);
        this.loading.set(false);
      },
      error: (err) => {
        this.items.set([]);
        this.detail.set(null);
        this.loading.set(false);
        this.error.set(err.status === 404 ? 'This folder does not exist, or you have no access to it.' : null);
        if (err.status !== 404) this.toast.error(err);
      },
    });
  }

  // the counts of the left panel, the starred set, and the storage bar
  private loadSidebar(): void {
    forkJoin({
      all: this.api.list(null, 0, 1),
      starred: this.api.starred(),
      shared: this.api.sharedWithMe(1),
      trash: this.api.trashList(1),
    }).subscribe({
      next: (r) => {
        this.starredIds.set(new Set(r.starred.items.map((i) => i.id)));
        this.counts.set({
          all: r.all.totalItems,
          starred: r.starred.totalItems,
          shared: r.shared.totalItems,
          trash: r.trash.totalItems,
        });
      },
      error: () => {},
    });
    this.auth.me().subscribe({ error: () => {} });
  }

  private loadThumbnails(images: Item[]): void {
    for (const image of images) {
      const key = `${image.id}-${image.versionNumber}`;
      if (this.thumbs().has(key) || (image.sizeBytes ?? 0) > THUMB_MAX_BYTES) continue;
      this.thumbs.update((map) => new Map(map).set(key, '')); // '' = loading, never asked twice
      this.api.content(image.id).subscribe({
        next: (blob) => this.thumbs.update((map) => new Map(map).set(key, URL.createObjectURL(blob))),
        error: () => {},
      });
    }
  }

  protected thumbOf(item: Item): string | null {
    return this.thumbs().get(`${item.id}-${item.versionNumber}`) || null;
  }

  private sorted(list: Item[]): Item[] {
    const copy = [...list];
    if (this.sortBy() === 'name') {
      return copy.sort((a, b) => a.name.localeCompare(b.name));
    }
    const time = (i: Item) => new Date(i.updatedAt ?? i.createdAt).getTime();
    return copy.sort((a, b) => time(b) - time(a));
  }

  // ───────── navigation ─────────

  protected open(item: Item): void {
    if (this.mode() === 'trash') return;
    if (item.type === 'FOLDER') {
      this.router.navigate(['/drive'], { queryParams: { folder: item.id } });
    } else {
      this.dialog.set({ kind: 'details', item });
      this.loadDetails(item);
    }
  }

  protected categoryLink(key: Category | null): Record<string, string> {
    return key ? { type: key } : {};
  }

  // Enter in the page's search box: search the whole drive, text inside files included
  protected searchAll(): void {
    const q = this.filterText().trim();
    if (q.length >= 2) {
      this.filterText.set('');
      this.router.navigate(['/drive'], { queryParams: { q } });
    }
  }

  // ───────── menus & selection ─────────

  protected toggleMenu(id: number, event: Event): void {
    event.stopPropagation();
    this.openMenuId.update((current) => (current === id ? null : id));
  }

  protected onDocumentClick(event: MouseEvent): void {
    if (!(event.target as Element | null)?.closest('[data-item-menu]')) {
      this.openMenuId.set(null);
    }
  }

  protected toggleSelect(id: number): void {
    this.selected.update((set) => {
      const next = new Set(set);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  protected selectedItems(): Item[] {
    return this.items().filter((i) => this.selected().has(i.id));
  }

  // ───────── actions ─────────

  protected toggleStar(item: Item, event?: Event): void {
    event?.stopPropagation();
    const starred = this.starredIds().has(item.id);
    (starred ? this.api.unstar(item.id) : this.api.star(item.id)).subscribe({
      next: () => {
        this.starredIds.update((set) => {
          const next = new Set(set);
          if (starred) next.delete(item.id);
          else next.add(item.id);
          return next;
        });
        this.counts.update((c) => ({ ...c, starred: c.starred + (starred ? -1 : 1) }));
        if (starred && this.mode() === 'starred') {
          this.items.update((list) => list.filter((i) => i.id !== item.id));
        }
      },
      error: (err) => this.toast.error(err),
    });
  }

  protected download(item: Item, versionId?: number): void {
    this.api.content(item.id, versionId).subscribe({
      next: (blob) => saveBlob(blob, item.name),
      error: (err) => this.toast.error(err),
    });
  }

  protected trash(items: Item[]): void {
    forkJoin(items.map((i) => this.api.trash(i.id))).subscribe({
      next: () => {
        this.toast.success(items.length === 1 ? `${items[0].name} moved to the trash` : `${items.length} items moved to the trash`);
        this.reload();
      },
      error: (err) => {
        this.toast.error(err);
        this.reload();
      },
    });
  }

  protected restore(items: Item[]): void {
    forkJoin(items.map((i) => this.api.restore(i.id))).subscribe({
      next: () => {
        this.toast.success(items.length === 1 ? `${items[0].name} restored` : `${items.length} items restored`);
        this.reload();
      },
      error: (err) => {
        this.toast.error(err);
        this.reload();
      },
    });
  }

  protected confirmDelete(): void {
    const dialog = this.dialog();
    if (dialog?.kind !== 'delete') return;
    const call: Observable<unknown> = dialog.item ? this.api.deleteForever(dialog.item.id) : this.api.emptyTrash();
    call.subscribe({
      next: () => {
        this.dialog.set(null);
        this.toast.success(dialog.item ? `${dialog.item.name} deleted forever` : 'Trash emptied');
        this.reload();
      },
      error: (err) => this.toast.error(err),
    });
  }

  // ---- name dialogs (new folder, rename) ----
  protected readonly nameValue = signal('');

  protected openNameDialog(dialog: Dialog): void {
    this.nameValue.set(dialog.kind === 'rename' ? dialog.item.name : '');
    this.dialog.set(dialog);
    this.openMenuId.set(null);
  }

  protected saveName(): void {
    const dialog = this.dialog();
    const name = this.nameValue().trim();
    if (!name || !dialog) return;
    const call: Observable<unknown> =
      dialog.kind === 'rename'
        ? this.api.rename(dialog.item.id, name)
        : this.api.createFolder(name, this.folderId());
    call.subscribe({
      next: () => {
        this.dialog.set(null);
        this.reload();
      },
      error: (err) => this.toast.error(err),
    });
  }

  // ---- uploads (button or drag & drop) ----

  protected onFilesPicked(input: HTMLInputElement): void {
    this.uploadFiles(Array.from(input.files ?? []));
    input.value = ''; // the same file can be picked again
  }

  protected uploadFiles(files: File[]): void {
    if (!this.canEdit()) {
      this.toast.error('You can only upload into your drive or a folder you can edit');
      return;
    }
    for (const file of files) {
      const id = this.nextUploadId++;
      this.uploads.update((list) => [...list, { id, name: file.name, progress: 0, status: 'uploading' }]);
      this.api.upload(file, this.folderId()).subscribe({
        next: (event) => {
          if (event.type === HttpEventType.UploadProgress && event.total) {
            this.patchUpload(id, { progress: Math.round((event.loaded / event.total) * 100) });
          } else if (event.type === HttpEventType.Response) {
            this.patchUpload(id, { progress: 100, status: 'done' });
            this.reload();
            setTimeout(() => this.uploads.update((list) => list.filter((u) => u.id !== id)), 3000);
          }
        },
        error: (err) => {
          this.patchUpload(id, { status: 'error', error: err.error?.detail ?? 'Upload failed' });
        },
      });
    }
  }

  protected dismissUpload(id: number): void {
    this.uploads.update((list) => list.filter((u) => u.id !== id));
  }

  private patchUpload(id: number, patch: Partial<Upload>): void {
    this.uploads.update((list) => list.map((u) => (u.id === id ? { ...u, ...patch } : u)));
  }

  // ---- drag & drop: files from the computer = upload, a card onto a folder = move ----

  protected onDragStart(item: Item, event: DragEvent): void {
    event.dataTransfer?.setData('application/x-drive-item', String(item.id));
  }

  protected onPageDragOver(event: DragEvent): void {
    if (this.readOnly()) return;
    if (event.dataTransfer?.types.includes('Files')) {
      event.preventDefault();
      this.dragOver.set(true);
    }
  }

  protected onPageDrop(event: DragEvent): void {
    this.dragOver.set(false);
    if (!this.readOnly() && event.dataTransfer?.files.length) {
      event.preventDefault();
      this.uploadFiles(Array.from(event.dataTransfer.files));
    }
  }

  protected onFolderDragOver(event: DragEvent): void {
    if (event.dataTransfer?.types.includes('application/x-drive-item')) {
      event.preventDefault();
    }
  }

  protected onFolderDrop(folder: Item, event: DragEvent): void {
    const id = Number(event.dataTransfer?.getData('application/x-drive-item'));
    if (this.readOnly() || !id || id === folder.id) return;
    event.preventDefault();
    event.stopPropagation();
    this.api.move(id, folder.id).subscribe({
      next: (moved) => {
        this.toast.success(`${moved.name} moved to ${folder.name}`);
        this.reload();
      },
      error: (err) => this.toast.error(err),
    });
  }

  // ───────── details dialog: versions and extracted text ─────────

  protected readonly versions = signal<Version[] | null>(null);
  protected readonly extraction = signal<Extraction | null>(null);

  private loadDetails(item: Item): void {
    this.versions.set(null);
    this.extraction.set(null);
    this.api.versions(item.id).subscribe({ next: (page) => this.versions.set(page.items), error: () => {} });
    this.api.text(item.id).subscribe({ next: (text) => this.extraction.set(text), error: () => {} });
  }

  protected restoreVersion(item: Item, version: Version): void {
    this.api.restoreVersion(item.id, version.id).subscribe({
      next: (created) => {
        this.toast.success(`Version ${version.versionNumber} is back, as version ${created.versionNumber}`);
        this.loadDetails(item);
        this.reload();
      },
      error: (err) => this.toast.error(err),
    });
  }

  protected extractedText(): string {
    return this.extraction()?.pages.map((p) => p.content.trim()).filter(Boolean).join('\n\n') ?? '';
  }

  // ───────── share dialog ─────────

  protected readonly accessList = signal<AccessList | null>(null);
  protected readonly pending = signal<Invitation[]>([]);
  protected readonly inviteEmail = signal('');
  protected readonly inviteRole = signal<AccessRole>('VIEWER');
  protected readonly linkPassword = signal('');
  protected readonly createdLink = signal<string | null>(null);
  protected readonly roles: AccessRole[] = ['VIEWER', 'COMMENTER', 'EDITOR'];

  protected openShare(item: Item): void {
    this.openMenuId.set(null);
    this.dialog.set({ kind: 'share', item });
    this.inviteEmail.set('');
    this.linkPassword.set('');
    this.createdLink.set(null);
    this.loadAccess(item);
  }

  private loadAccess(item: Item): void {
    this.accessList.set(null);
    this.pending.set([]);
    this.api.permissions(item.id).subscribe({ next: (list) => this.accessList.set(list), error: () => {} });
    // only the owner may see the pending invitations: for others it's a 403, shown as nothing
    this.api.pendingInvitations(item.id).subscribe({ next: (list) => this.pending.set(list), error: () => {} });
  }

  protected isOwner(item: Item): boolean {
    return item.ownerId === this.user()?.id;
  }

  protected invite(item: Item): void {
    const email = this.inviteEmail().trim();
    if (!email) return;
    this.api.invite(item.id, email, this.inviteRole()).subscribe({
      next: () => {
        this.toast.success(`Invitation sent to ${email}`);
        this.inviteEmail.set('');
        this.loadAccess(item);
      },
      error: (err) => this.toast.error(err),
    });
  }

  protected changeRole(item: Item, userId: number, role: string): void {
    this.api.changeRole(item.id, userId, role as AccessRole).subscribe({
      next: () => this.toast.success('Access updated'),
      error: (err) => {
        this.toast.error(err);
        this.loadAccess(item);
      },
    });
  }

  protected removeAccess(item: Item, userId: number): void {
    this.api.removeAccess(item.id, userId).subscribe({
      next: () => this.loadAccess(item),
      error: (err) => this.toast.error(err),
    });
  }

  protected revokeInvitation(item: Item, invitationId: number): void {
    this.api.revokeInvitation(invitationId).subscribe({
      next: () => this.loadAccess(item),
      error: (err) => this.toast.error(err),
    });
  }

  protected createLink(item: Item): void {
    this.api
      .createLink(item.id, this.linkPassword().trim() || null)
      .pipe(map((link) => `${location.origin}/api/public/links/${link.token}${item.type === 'FILE' ? '/content' : ''}`))
      .subscribe({
        next: (url) => {
          this.createdLink.set(url);
          navigator.clipboard?.writeText(url).then(
            () => this.toast.success('Link copied'),
            () => {},
          );
        },
        error: (err) => this.toast.error(err),
      });
  }
}
