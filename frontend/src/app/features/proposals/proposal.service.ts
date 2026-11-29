import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { ApiSuccess } from '../../shared/models/api';
import { DecideProposalInput, Proposal, ProposalDetail, ProposalInput, ProposalQuery } from '../../shared/models/proposal';
import { API, toParams, unwrap, unwrapPage } from '../../shared/utils/http';

const URL = `${API}/purchase-proposals`;

/** The URL carries ?v=<imageUpdatedAt>, so the long browser cache never shows an old photo. */
export const proposalImageUrl = (p: Pick<Proposal, 'id' | 'imageUpdatedAt'>): string | null =>
  p.imageUpdatedAt ? `${URL}/${p.id}/image?v=${encodeURIComponent(p.imageUpdatedAt)}` : null;

/** D24 purchase proposals (ADMIN/STAFF; decisions ADMIN only). */
@Injectable({ providedIn: 'root' })
export class ProposalService {
  private http = inject(HttpClient);

  list(query: ProposalQuery) {
    return this.http.get<ApiSuccess<Proposal[]>>(URL, { params: toParams(query) }).pipe(unwrapPage());
  }

  years() {
    return this.http.get<ApiSuccess<number[]>>(`${URL}/years`).pipe(unwrap());
  }

  get(id: string) {
    return this.http.get<ApiSuccess<ProposalDetail>>(`${URL}/${id}`).pipe(unwrap());
  }

  create(input: ProposalInput) {
    return this.http.post<ApiSuccess<Proposal>>(URL, input).pipe(unwrap());
  }

  update(id: string, input: ProposalInput) {
    return this.http.put<ApiSuccess<Proposal>>(`${URL}/${id}`, input).pipe(unwrap());
  }

  remove(id: string) {
    return this.http.delete<ApiSuccess<null>>(`${URL}/${id}`).pipe(unwrap());
  }

  decide(id: string, input: DecideProposalInput) {
    return this.http.post<ApiSuccess<ProposalDetail>>(`${URL}/${id}/decision`, input).pipe(unwrap());
  }
}
