import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { ApiSuccess } from '../../shared/models/api';
import {
  DashboardSummary,
  DataRange,
  DepartmentUsage,
  LocationMaterial,
  LocationStock,
  ProcurementRow,
  ReorderSuggestion,
  TopWithdrawn,
  TopWithdrawnSort,
  UnusedMaterial,
  WithdrawalTrend,
} from '../../shared/models/dashboard';
import { API, toParams, unwrap } from '../../shared/utils/http';

@Injectable({ providedIn: 'root' })
export class DashboardService {
  private http = inject(HttpClient);

  summary() {
    return this.http.get<ApiSuccess<DashboardSummary>>(`${API}/dashboard/summary`).pipe(unwrap());
  }

  reorderSuggestions() {
    return this.http
      .get<ApiSuccess<ReorderSuggestion[]>>(`${API}/dashboard/reorder-suggestions`)
      .pipe(unwrap());
  }

  topWithdrawn(query: { from: string; to: string; sortBy: TopWithdrawnSort; limit?: number }) {
    return this.http
      .get<ApiSuccess<TopWithdrawn[]>>(`${API}/dashboard/top-withdrawn`, { params: toParams(query) })
      .pipe(unwrap());
  }

  procurement() {
    return this.http.get<ApiSuccess<ProcurementRow[]>>(`${API}/dashboard/procurement`).pipe(unwrap());
  }

  /** Where "all years" starts: the first stock transaction's Bangkok date. */
  dataRange() {
    return this.http.get<ApiSuccess<DataRange>>(`${API}/dashboard/data-range`).pipe(unwrap());
  }

  /** Every Bangkok month of the range (inclusive days), oldest first. */
  withdrawalTrend(range: { from: string; to: string }) {
    return this.http
      .get<ApiSuccess<WithdrawalTrend[]>>(`${API}/dashboard/withdrawal-trend`, { params: toParams(range) })
      .pipe(unwrap());
  }

  /** Withdrawals per using department within the range (inclusive days). */
  byDepartment(range: { from: string; to: string }) {
    return this.http
      .get<ApiSuccess<DepartmentUsage[]>>(`${API}/dashboard/by-department`, { params: toParams(range) })
      .pipe(unwrap());
  }

  byLocation() {
    return this.http.get<ApiSuccess<LocationStock[]>>(`${API}/dashboard/by-location`).pipe(unwrap());
  }

  /** `id` null = stock with no location. */
  locationMaterials(id: string | null) {
    return this.http
      .get<ApiSuccess<LocationMaterial[]>>(`${API}/dashboard/by-location/${id ?? 'none'}/materials`)
      .pipe(unwrap());
  }

  unused(days: number | null) {
    return this.http
      .get<ApiSuccess<UnusedMaterial[]>>(`${API}/dashboard/unused`, { params: toParams({ days }) })
      .pipe(unwrap());
  }
}
