import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { ApiSuccess, PageMeta } from '../../shared/models/api';
import { CheckAllResult, LinkSummaryStatus, MaterialLinkSummary } from '../../shared/models/link-check';
import { DeletionLog, DeletionLogDetail, DeletionPreview } from '../../shared/models/deletion';
import { Material, MaterialInput, MaterialQuery, ShopLink } from '../../shared/models/material';
import { map } from 'rxjs';
import { API, toParams, unwrap, unwrapPage } from '../../shared/utils/http';

/** D20: photo URL, versioned so a changed photo is fetched again; null when there is none. */
export const materialImageUrl = (m: Pick<Material, 'id' | 'imageUpdatedAt'>): string | null =>
  m.imageUpdatedAt
    ? `${API}/materials/${m.id}/image?v=${encodeURIComponent(m.imageUpdatedAt)}`
    : null;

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

  /** D23: SKU a new material of this category would get; null = the category has no prefix yet. */
  nextSku(categoryId: string) {
    return this.http
      .get<ApiSuccess<{ sku: string | null }>>(`${API}/materials/next-sku`, { params: { categoryId } })
      .pipe(unwrap(), map((r) => r.sku));
  }

  update(id: string, input: MaterialInput) {
    return this.http.put<ApiSuccess<Material>>(`${API}/materials/${id}`, input).pipe(unwrap());
  }

  /** D20 (ADMIN/STAFF): the blob must already be shrunk by shrinkImage(). */
  uploadImage(id: string, blob: Blob) {
    return this.http
      .put<ApiSuccess<{ imageUpdatedAt: string }>>(`${API}/materials/${id}/image`, blob, {
        headers: { 'Content-Type': 'image/jpeg' },
      })
      .pipe(unwrap());
  }

  removeImage(id: string) {
    return this.http.delete<ApiSuccess<null>>(`${API}/materials/${id}/image`).pipe(unwrap());
  }

  /** D35 (ADMIN/STAFF): stored link results only; never starts a check. */
  links(query: { status?: LinkSummaryStatus; page: number; limit: number }) {
    return this.http
      .get<ApiSuccess<MaterialLinkSummary>>(`${API}/materials/links`, { params: toParams(query) })
      .pipe(map((res) => ({ summary: res.data, meta: res.meta as PageMeta })));
  }

  /** D35 (ADMIN/STAFF): queues every link whose wait is over. */
  checkAllLinks() {
    return this.http.post<ApiSuccess<CheckAllResult>>(`${API}/materials/links/check`, {}).pipe(unwrap());
  }

  /** D33 (ADMIN/STAFF): the example web shop; null removes it. */
  setShopLink(id: string, shopUrl: string | null) {
    return this.http.put<ApiSuccess<ShopLink>>(`${API}/materials/${id}/shop-link`, { shopUrl }).pipe(unwrap());
  }

  /** D19 (ADMIN): what deleting this material would remove. */
  deletionPreview(id: string) {
    return this.http
      .get<ApiSuccess<DeletionPreview>>(`${API}/materials/${id}/deletion-preview`)
      .pipe(unwrap());
  }

  remove(id: string, body: { confirmCode: string; reason: string }) {
    return this.http
      .delete<ApiSuccess<DeletionLog>>(`${API}/materials/${id}`, { body })
      .pipe(unwrap());
  }

  deletionLogs(query: { page: number; limit: number }) {
    return this.http
      .get<ApiSuccess<DeletionLog[]>>(`${API}/deletion-logs`, { params: toParams(query) })
      .pipe(unwrapPage());
  }

  deletionLog(id: string) {
    return this.http
      .get<ApiSuccess<DeletionLogDetail>>(`${API}/deletion-logs/${id}`)
      .pipe(unwrap());
  }

  restore(id: string, reason: string) {
    return this.http
      .post<ApiSuccess<DeletionLog>>(`${API}/deletion-logs/${id}/restore`, { reason })
      .pipe(unwrap());
  }
}
