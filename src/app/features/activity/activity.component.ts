import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { DriveApi } from '../../core/api/drive.api';
import { ActivityEvent } from '../../core/api/drive.models';
import { IconComponent, IconName } from '../../shared/icon/icon.component';
import { ToastService } from '../../shared/ui/toasts.component';
import { describe, initials, timeAgo } from '../../shared/format';

// "What other people are doing": everything that happened on items I can see
@Component({
  selector: 'app-activity',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent],
  template: `
    <div class="flex flex-col gap-6">
      <div class="flex flex-col gap-1">
        <h1 class="text-2xl font-semibold tracking-tight text-stone-900">Activity</h1>
        <p class="text-sm text-stone-500">What happened on your files and on what is shared with you.</p>
      </div>

      <section class="card flex flex-col">
        @if (events().length === 0 && !loading()) {
          <div class="flex flex-col items-center gap-3 px-6 py-16 text-center">
            <span class="flex size-12 items-center justify-center rounded-full bg-stone-100 text-stone-500">
              <app-icon name="activity" class="size-6" />
            </span>
            <p class="text-sm font-medium text-stone-900">Nothing yet</p>
          </div>
        }
        <ol class="flex flex-col">
          @for (e of events(); track e.id) {
            <li class="flex flex-row items-start gap-4 border-b border-stone-100 px-5 py-4 last:border-b-0">
              <span class="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-100 text-xs font-semibold text-brand-800">
                {{ initials(e.actor?.fullName) }}
              </span>
              <div class="flex min-w-0 flex-1 flex-col gap-0.5">
                <button type="button" class="cursor-pointer text-left text-sm text-stone-800 hover:underline disabled:cursor-default disabled:no-underline"
                  [disabled]="!e.itemId" (click)="open(e)">
                  {{ describe(e) }}
                </button>
                <span class="text-xs text-stone-500">{{ timeAgo(e.createdAt) }}</span>
              </div>
              <span class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-stone-100 text-stone-500">
                <app-icon [name]="iconOf(e)" class="size-4" />
              </span>
            </li>
          }
        </ol>
        @if (loading()) {
          <div class="flex justify-center py-6"><span class="spinner border-stone-300 border-t-stone-700"></span></div>
        } @else if (hasMore()) {
          <button type="button" class="btn-ghost m-3 self-center" (click)="loadMore()">Load more</button>
        }
      </section>
    </div>
  `,
})
export class ActivityComponent {
  private readonly api = inject(DriveApi);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);

  protected readonly events = signal<ActivityEvent[]>([]);
  protected readonly loading = signal(false);
  protected readonly hasMore = signal(false);
  private page = 0;

  protected readonly describe = describe;
  protected readonly timeAgo = timeAgo;
  protected readonly initials = initials;

  constructor() {
    this.loadMore();
  }

  protected loadMore(): void {
    this.loading.set(true);
    this.api.feed(this.page, 30).subscribe({
      next: (page) => {
        this.events.update((list) => [...list, ...page.items]);
        this.hasMore.set(page.page + 1 < page.totalPages);
        this.page++;
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.toast.error(err);
      },
    });
  }

  protected iconOf(e: ActivityEvent): IconName {
    if (e.type.startsWith('COMMENT')) return 'message-square';
    if (e.type.startsWith('ACCESS') || e.type.startsWith('INVITATION')) return 'share';
    if (e.type.startsWith('LINK')) return 'link';
    if (e.type === 'ITEM_TRASHED' || e.type === 'ITEM_DELETED') return 'trash';
    if (e.type === 'VERSION_ADDED' || e.type === 'ITEM_CREATED') return 'upload';
    if (e.type.startsWith('DRAFT')) return 'pencil';
    if (e.type === 'TEXT_EXTRACTED') return 'file-text';
    return 'activity';
  }

  // a folder opens itself, a file opens the folder it is in
  protected open(e: ActivityEvent): void {
    if (!e.itemId) return;
    this.api.get(e.itemId).subscribe({
      next: (d) => {
        const folder = d.item.type === 'FOLDER' ? d.item.id : d.item.parentId;
        this.router.navigate(['/drive'], {
          queryParams: folder ? { folder } : d.access === 'OWNER' ? {} : { view: 'shared' },
        });
      },
      error: (err) => this.toast.error(err),
    });
  }
}
