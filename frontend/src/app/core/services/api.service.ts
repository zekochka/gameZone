import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';

@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);

  async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    try {
      return await firstValueFrom(this.http.request<T>(method, environment.apiUrl.replace(/\/$/, '') + path, { body }));
    } catch (error) {
      if (error instanceof HttpErrorResponse) {
        const message = error.error?.message ?? error.error?.error;
        throw new Error(typeof message === 'string' ? message : 'Запрос не выполнен. Попробуйте ещё раз.', { cause: error });
      }
      throw error;
    }
  }
}
