import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { ApiSuccess } from '../models/api';
import { LinkCheck, LinkOwner } from '../models/link-check';
import { API, unwrap } from '../utils/http';

const urlOf = ({ kind, id }: LinkOwner) => `${API}/${kind}/${id}/link-check`;

/** D33 */
@Injectable({ providedIn: 'root' })
export class LinkCheckService {
  private http = inject(HttpClient);

  get(owner: LinkOwner) {
    return this.http.get<ApiSuccess<LinkCheck | null>>(urlOf(owner)).pipe(unwrap());
  }

  /** Queues a check; 429 while the last result still stands. */
  request(owner: LinkOwner) {
    return this.http.post<ApiSuccess<LinkCheck>>(urlOf(owner), {}).pipe(unwrap());
  }
}
