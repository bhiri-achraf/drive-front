import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { Observable, filter, interval, startWith, switchMap } from 'rxjs';
import { AuthService } from '../core/auth/auth.service';
import { DriveApi } from '../core/api/drive.api';
import { DriveEvents } from '../core/api/drive-events';
import { Notification } from '../core/api/drive.models';
import { IconComponent } from '../shared/icon/icon.component';
import { ToastService } from '../shared/ui/toasts.component';
import { describe, initials, timeAgo } from '../shared/format';
import { MENU, MenuLink } from './menu';

type OpenMenu = 'user-top' | 'user-side' | 'notifications' | null;

const COLLAPSED_KEY = 'drive.sidebar.collapsed';
const DESKTOP_QUERY = '(min-width: 64rem)'; // Tailwind `lg`

@Component({
  selector: 'app-drive-layout',
  imports: [RouterOutlet, RouterLink, NgTemplateOutlet, IconComponent],
  templateUrl: './drive-layout.component.html',
  styleUrl: './drive-layout.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:click)': 'onDocumentClick($event)',
    '(document:keydown.escape)': 'closeAll()',
    '(document:keydown.control.k)': 'focusSearch($event)',
    '(document:keydown.meta.k)': 'focusSearch($event)',
  },
})
export class DriveLayoutComponent {
  private readonly auth = inject(AuthService);
  protected readonly readOnly = this.auth.readOnly;
  private readonly api = inject(DriveApi);
  private readonly events = inject(DriveEvents);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  protected readonly menu = MENU;
  protected readonly year = new Date().getFullYear();
  protected readonly describe = describe;
  protected readonly timeAgo = timeAgo;

  protected readonly collapsed = signal(readCollapsed());
  protected readonly mobileOpen = signal(false);
  protected readonly openMenu = signal<OpenMenu>(null);
  private readonly url = signal(this.router.url);

  protected readonly user = this.auth.user;
  protected readonly displayName = computed(() => this.user()?.fullName || 'Me');
  protected readonly initials = computed(() => initials(this.displayName()));

  protected readonly unread = signal(0);
  protected readonly notifications = signal<Notification[] | null>(null);

  constructor() {
    this.auth.me().pipe(takeUntilDestroyed()).subscribe();

    // the red badge: now, then every minute
    interval(60_000)
      .pipe(
        startWith(0),
        switchMap(() => this.api.unreadCount()),
        takeUntilDestroyed(),
      )
      .subscribe((r) => this.unread.set(r.count));

    effect(() => {
      try {
        localStorage.setItem(COLLAPSED_KEY, String(this.collapsed()));
      } catch {
        // storage blocked: just not remembered
      }
    });

    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => {
        this.url.set(this.router.url);
        this.closeAll();
      });
  }

  // a link is active when the path AND the ?view= match: "My Drive" and "Trash" share /drive
  protected isActive(link: MenuLink): boolean {
    const tree = this.router.parseUrl(this.url());
    const path = '/' + (tree.root.children['primary']?.segments.map((s) => s.path).join('/') ?? '');
    const view = tree.queryParams['view'] ?? null;
    return path === link.path && view === (link.query?.['view'] ?? null);
  }

  protected toggleSidebar(): void {
    if (isDesktop()) {
      this.collapsed.update((value) => !value);
    } else {
      this.mobileOpen.update((value) => !value);
    }
  }

  protected toggleMenu(menu: Exclude<OpenMenu, null>): void {
    this.openMenu.update((current) => (current === menu ? null : menu));
    if (this.openMenu() === 'notifications') {
      this.loadNotifications();
    }
  }

  protected closeAll(): void {
    this.openMenu.set(null);
    this.mobileOpen.set(false);
  }

  protected onDocumentClick(event: MouseEvent): void {
    const target = event.target as Element | null;
    if (!target?.closest('[data-menu]')) {
      this.openMenu.set(null);
    }
  }

  protected focusSearch(event: Event): void {
    event.preventDefault();
    document.getElementById('global-search')?.focus();
  }

  // the top search box searches the drive (names and text inside files)
  protected search(value: string): void {
    const q = value.trim();
    this.router.navigate(['/drive'], { queryParams: q ? { q } : {} });
  }

  protected markAllRead(): void {
    this.api.markAllRead().subscribe(() => {
      this.unread.set(0);
      this.notifications.update((list) => list?.map((n) => ({ ...n, readAt: n.readAt ?? 'now' })) ?? null);
    });
  }

  protected answer(notification: Notification, accept: boolean): void {
    const id = notification.invitationId!;
    const call: Observable<unknown> = accept ? this.api.acceptInvitation(id) : this.api.declineInvitation(id);
    call.subscribe({
      next: () => {
        this.toast.success(accept ? `You can now open ${notification.activity.itemName}` : 'Invitation declined');
        this.answered.update((set) => new Set(set).add(id));
        this.events.notify();
        if (accept) {
          this.router.navigate(['/drive'], { queryParams: { view: 'shared' } });
        }
      },
      error: (err) => this.toast.error(err),
    });
  }

  // invitations answered in this session: hide their buttons
  protected readonly answered = signal<Set<number>>(new Set());

  // open the item of a notification: a folder opens, a file opens its folder
  protected openItem(notification: Notification): void {
    const itemId = notification.activity.itemId;
    if (!itemId || notification.invitationId) {
      return;
    }
    this.api.get(itemId).subscribe({
      next: (detail) => {
        const folder = detail.item.type === 'FOLDER' ? detail.item.id : detail.item.parentId;
        this.router.navigate(['/drive'], {
          queryParams: folder ? { folder } : detail.access === 'OWNER' ? {} : { view: 'shared' },
        });
      },
      error: (err) => this.toast.error(err),
    });
  }

  protected logout(): void {
    this.auth.logout();
    this.router.navigate(['/auth/login']);
  }

  private loadNotifications(): void {
    this.api.notifications(20).subscribe({
      next: (page) => this.notifications.set(page.items),
      error: (err) => this.toast.error(err),
    });
  }
}

function isDesktop(): boolean {
  return window.matchMedia(DESKTOP_QUERY).matches;
}

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === 'true';
  } catch {
    return false;
  }
}
