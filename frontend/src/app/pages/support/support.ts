import { DatePipe } from '@angular/common';
import { Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { errorMessage } from '../../core/models/gamezone';
import { SupportCategory, SupportCount, SupportDetail, SupportItem, SupportService, SupportStatus, supportCategories } from '../../core/services/support.service';
import { Icon } from '../../layout/sidebar/sidebar';

@Component({
  imports: [DatePipe, Icon],
  templateUrl: './support.html',
  styles: [`
    .filters { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 12px; }
    .filters .active { background: #47265f; border-color: #8153a9; }
    .queue { margin-top: 14px; }
    .preview { max-width: 32ch; overflow: hidden; text-overflow: ellipsis; }
    .request-id { white-space: nowrap; }
    .queue-empty { color: var(--muted); padding: 8px 0; }
    .support-dialog { width: min(670px, calc(100vw - 34px)); }
    .details { display: grid; gap: 15px; }
    .details section { display: grid; gap: 5px; }
    .details p { white-space: pre-wrap; overflow-wrap: anywhere; }
    .category { display: flex; align-items: end; gap: 8px; flex-wrap: wrap; }
    .category .field { flex: 1 1 220px; }
    .actions { display: flex; justify-content: flex-end; }
    textarea { width: 100%; resize: vertical; background: #161621; border: 1px solid #3a384e; border-radius: 9px; color: var(--text); padding: 9px 12px; font: inherit; }
    textarea:focus-visible { outline: 2px solid var(--purple); outline-offset: 2px; }
  `],
})
export class SupportPage {
  private readonly service = inject(SupportService);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('detailsDialog');
  private loadVersion = 0;
  readonly categories = supportCategories;
  readonly categoryKeys = Object.keys(supportCategories) as SupportCategory[];
  readonly statusLabels = { New: 'Новые', Processed: 'Обработанные' };
  readonly itemStatuses = { New: 'Новое', Processed: 'Обработано' };
  readonly tabs: SupportStatus[] = ['New', 'Processed'];
  readonly status = signal<SupportStatus>('New');
  readonly category = signal<SupportCategory | ''>('');
  readonly requests = signal<SupportItem[]>([]);
  readonly counts = signal<SupportCount[]>([]);
  readonly categoryCounts = computed(() => this.counts().filter(count => count.status === this.status()));
  readonly detail = signal<SupportDetail | null>(null);
  readonly selectedCategory = signal<SupportCategory>('unknown');
  readonly reply = signal('');
  readonly opening = signal('');
  readonly busy = signal(false);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly detailError = signal('');

  constructor() { void this.refresh(); }

  statusCount(status: SupportStatus) {
    return this.counts().filter(count => count.status === status).reduce((total, count) => total + count.count, 0);
  }

  categoryCount(category: SupportCategory) {
    return this.categoryCounts().find(count => count.category === category)?.count ?? 0;
  }

  selectStatus(status: SupportStatus) {
    this.status.set(status);
    this.category.set('');
    void this.refresh();
  }

  selectCategory(category: SupportCategory | '') {
    this.category.set(category);
    void this.refresh();
  }

  async refresh() {
    const version = ++this.loadVersion;
    this.error.set('');
    this.loading.set(true);
    try {
      const result = await this.service.list(this.status(), this.category());
      if (version !== this.loadVersion) return;
      this.requests.set(result.requests);
      this.counts.set(result.counts);
    } catch (error) {
      if (version !== this.loadVersion) return;
      this.requests.set([]);
      this.error.set(errorMessage(error));
    } finally {
      if (version === this.loadVersion) this.loading.set(false);
    }
  }

  async open(item: SupportItem) {
    if (this.opening()) return;
    this.opening.set(item.id);
    this.error.set('');
    try {
      const detail = await this.service.detail(item.id);
      this.detail.set(detail);
      this.selectedCategory.set(detail.request.category);
      this.reply.set('');
      this.detailError.set('');
      this.dialog().nativeElement.showModal();
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.opening.set('');
    }
  }

  close() {
    if (!this.busy()) this.dialog().nativeElement.close();
  }

  async save(process: boolean) {
    const item = this.detail()?.request;
    if (!item || this.busy() || (process && item.status !== 'New')) return;
    this.busy.set(true);
    this.detailError.set('');
    try {
      const category = this.selectedCategory();
      const detail = process
        ? await this.service.process(item.id, category, this.reply().trim())
        : await this.service.changeCategory(item.id, category);
      this.detail.set(detail);
      this.selectedCategory.set(detail.request.category);
      if (process) this.dialog().nativeElement.close();
      await this.refresh();
    } catch (error) {
      this.detailError.set(errorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }
}
