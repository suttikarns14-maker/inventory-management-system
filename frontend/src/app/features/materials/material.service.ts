import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { ApiSuccess } from '../../shared/models/api';
import { DeletionLog, DeletionLogDetail, DeletionPreview } from '../../shared/models/deletion';
import { Material, MaterialInput, MaterialQuery } from '../../shared/models/material';
import { API, toParams, unwrap, unwrapPage } from '../../shared/utils/http';

@Injectable({ providedIn: 'root' })
export class MaterialService {
  private http = inject(HttpClient);

  list(query: MaterialQuery) {
    return this.http
      .get<ApiSuccess<Material[]>>(`${API}/materials`, { params: toParams(query) })
      .pipe(unwrapPage());
  }

  get(id: string) {
    return this.http.get<ApiSuccess<Material>>(`${API}/materials/${id}`).pipe(unwrap());
  }

  create(input: MaterialInput) {
    return this.http.post<ApiSuccess<Material>>(`${API}/materials`, input).pipe(unwrap());
  }

  update(id: string, input: MaterialInput) {
    return this.http.put<ApiSuccess<Material>>(`${API}/materials/${id}`, input).pipe(unwrap());
  }

  /** D19 (ADMIN): what deleting this material would remove. */
  deletionPreview(id: string) {
    return this.http.get<ApiSuccess<DeletionPreview>>(`${API}/materials/${id}/deletion-preview`).pipe(unwrap());
  }

  remove(id: string, body: { confirmCode: string; reason: string }) {
    return this.http.delete<ApiSuccess<DeletionLog>>(`${API}/materials/${id}`, { body }).pipe(unwrap());
  }

  deletionLogs(query: { page: number; limit: number }) {
    return this.http
      .get<ApiSuccess<DeletionLog[]>>(`${API}/deletion-logs`, { params: toParams(query) })
      .pipe(unwrapPage());
  }

  deletionLog(id: string) {
    return this.http.get<ApiSuccess<DeletionLogDetail>>(`${API}/deletion-logs/${id}`).pipe(unwrap());
  }

  restore(id: string, reason: string) {
    return this.http.post<ApiSuccess<DeletionLog>>(`${API}/deletion-logs/${id}/restore`, { reason }).pipe(unwrap());
  }
}
