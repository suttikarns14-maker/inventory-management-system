import { HttpClient, HttpHeaders } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { ApiSuccess } from '../models/api';
import {
  InitialImportCommit,
  InitialImportPreview,
  InitialImportReport,
  ReceiptImportPreview,
} from '../models/import';
import { API, unwrap } from '../utils/http';

/** The file goes as the raw request body (the API reads it with express.raw). */
const asFile = { headers: new HttpHeaders({ 'Content-Type': 'application/octet-stream' }) };

/** Excel import, ADMIN only (spec v2.2 §5). */
@Injectable({ providedIn: 'root' })
export class ImportService {
  private http = inject(HttpClient);

  previewInitial(file: File) {
    return this.http
      .post<ApiSuccess<InitialImportPreview>>(`${API}/import/initial/preview`, file, asFile)
      .pipe(unwrap());
  }

  commitInitial(input: InitialImportCommit) {
    return this.http
      .post<ApiSuccess<InitialImportReport>>(`${API}/import/initial/commit`, input)
      .pipe(unwrap());
  }

  previewReceipt(file: File) {
    return this.http
      .post<ApiSuccess<ReceiptImportPreview>>(`${API}/import/receipt/preview`, file, {
        headers: asFile.headers.set('X-File-Name', encodeURIComponent(file.name)),
      })
      .pipe(unwrap());
  }

  /** D23: every new material is per piece, so there is nothing to choose. */
  commitReceipt(importId: string) {
    return this.http
      .post<ApiSuccess<{ transactions: { id: string; referenceNo: string }[] }>>(
        `${API}/import/receipt/commit`,
        { importId },
      )
      .pipe(unwrap());
  }

  /** Downloads the receipt or one-time import template (.xlsx). */
  downloadTemplate(kind: 'receipt' | 'initial' = 'receipt'): void {
    this.http.get(`${API}/import/${kind}/template`, { responseType: 'blob' }).subscribe((blob) => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = kind === 'receipt' ? 'receipt-template.xlsx' : 'initial-import-template.xlsx';
      a.click();
      URL.revokeObjectURL(a.href);
    });
  }
}
