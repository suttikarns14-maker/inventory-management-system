import type { Request, Response } from 'express';
import * as dto from '../dtos/index.js';
import {
  clearSessionCookie,
  currentUser,
  setSessionCookie,
} from '../middlewares/auth.middleware.js';
import * as categories from '../services/category.service.js';
import * as dashboard from '../services/dashboard.service.js';
import * as deletions from '../services/deletion.service.js';
import * as images from '../services/image.service.js';
import * as importer from '../services/import.service.js';
import * as lookups from '../services/lookup.service.js';
import * as proposals from '../services/proposal.service.js';
import * as units from '../services/unit.service.js';
import * as withdrawals from '../services/request.service.js';
import * as materials from '../services/material.service.js';
import * as transactions from '../services/transaction.service.js';
import * as resets from '../services/password-reset.service.js';
import * as signup from '../services/signup.service.js';
import * as users from '../services/user.service.js';
import { AppError } from '../utils/app-error.js';
import { bangkokDate } from '../utils/date.js';
import { ok, pageQuery, sendPage } from '../utils/http.js';

// Controllers only parse input (Zod DTOs; a ZodError becomes VALIDATION_ERROR in the error
// middleware) and shape the HTTP response. Business rules live in the services.

const id = (req: Request) => String(req.params['id']);

export const auth = {
  async login(req: Request, res: Response) {
    const { user, sessionVersion } = await users.login(dto.loginSchema.parse(req.body));
    setSessionCookie(res, user.id, sessionVersion);
    ok(res, user);
  },
  logout(_req: Request, res: Response) {
    clearSessionCookie(res);
    ok(res, null);
  },
  me(req: Request, res: Response) {
    ok(res, currentUser(req));
  },
  async changePassword(req: Request, res: Response) {
    const me = currentUser(req);
    // Every session ends, so this one needs a new cookie.
    setSessionCookie(res, me.id, await users.changeOwnPassword(me, dto.changePasswordSchema.parse(req.body)));
    ok(res, null);
  },
  /** D34: one answer for every username. */
  async forgotPassword(req: Request, res: Response) {
    await resets.requestReset(dto.forgotPasswordSchema.parse(req.body).username);
    ok(res, null);
  },
  async resetByLink(req: Request, res: Response) {
    await resets.resetByLink(dto.useResetLinkSchema.parse(req.body));
    ok(res, null);
  },
};

export const user = {
  async list(req: Request, res: Response) {
    const q = dto.listUsersSchema.parse(req.query);
    sendPage(res, await users.listUsers(currentUser(req), q), q);
  },
  async options(_req: Request, res: Response) {
    ok(res, await users.userOptions());
  },
  async create(req: Request, res: Response) {
    ok(res, await users.createUser(dto.createUserSchema.parse(req.body)), 201);
  },
  async update(req: Request, res: Response) {
    ok(res, await users.updateUser(currentUser(req), id(req), dto.updateUserSchema.parse(req.body)));
  },
  async remove(req: Request, res: Response) {
    await users.deleteUser(currentUser(req), id(req));
    ok(res, null);
  },
  async emailLogs(req: Request, res: Response) {
    ok(res, await users.emailLogs(id(req)));
  },
  async resetPassword(req: Request, res: Response) {
    const me = currentUser(req);
    const version = await users.resetPassword(me, id(req), dto.resetPasswordSchema.parse(req.body));
    if (id(req) === me.id) setSessionCookie(res, me.id, version);
    ok(res, null);
  },
};

/** D34 */
export const passwordResets = {
  async list(req: Request, res: Response) {
    const q = dto.listPasswordResetsSchema.parse(req.query);
    sendPage(res, await resets.listResets(q), q);
  },
  async issue(req: Request, res: Response) {
    ok(res, await resets.issueLink(currentUser(req), id(req)));
  },
  async reject(req: Request, res: Response) {
    await resets.rejectReset(currentUser(req), id(req));
    ok(res, null);
  },
};

/** D31 */
export const signups = {
  async options(_req: Request, res: Response) {
    ok(res, await signup.signupOptions());
  },
  async create(req: Request, res: Response) {
    await signup.createSignup(dto.signupSchema.parse(req.body));
    ok(res, null, 201);
  },
  async list(req: Request, res: Response) {
    const q = dto.listSignupsSchema.parse(req.query);
    sendPage(res, await signup.listSignups(q), q);
  },
  async approve(req: Request, res: Response) {
    const { role } = dto.approveSignupSchema.parse(req.body);
    ok(res, await signup.approveSignup(currentUser(req), id(req), role));
  },
  async reject(req: Request, res: Response) {
    const { reason } = dto.rejectSignupSchema.parse(req.body);
    ok(res, await signup.rejectSignup(currentUser(req), id(req), reason));
  },
};

export const category = {
  async list(_req: Request, res: Response) {
    ok(res, await categories.listCategories());
  },
  async create(req: Request, res: Response) {
    ok(res, await categories.createCategory(dto.categorySchema.parse(req.body)), 201);
  },
  async update(req: Request, res: Response) {
    ok(res, await categories.updateCategory(id(req), dto.categorySchema.parse(req.body)));
  },
};

export const material = {
  async list(req: Request, res: Response) {
    const q = dto.listMaterialsSchema.parse(req.query);
    sendPage(res, await materials.listMaterials(q), q);
  },
  async get(req: Request, res: Response) {
    ok(res, await materials.getMaterial(id(req)));
  },
  async create(req: Request, res: Response) {
    ok(res, await materials.createMaterial(dto.createMaterialSchema.parse(req.body)), 201);
  },
  async nextSku(req: Request, res: Response) {
    ok(res, await materials.previewSku(dto.nextSkuSchema.parse(req.query).categoryId));
  },
  /** D35: data carries the whole summary; meta pages the (filtered) items. */
  async links(req: Request, res: Response) {
    const q = dto.materialLinksSchema.parse(req.query);
    const { matched, ...summary } = await materials.materialLinks(q);
    res.json({
      success: true,
      data: summary,
      meta: { page: q.page, limit: q.limit, total: matched, totalPages: Math.max(Math.ceil(matched / q.limit), 1) },
    });
  },
  /** D35: 202, queued; results come from links later. */
  async checkAllLinks(_req: Request, res: Response) {
    ok(res, await materials.checkAllMaterialLinks(), 202);
  },
  async update(req: Request, res: Response) {
    ok(res, await materials.updateMaterial(id(req), dto.updateMaterialSchema.parse(req.body)));
  },
  async setShopLink(req: Request, res: Response) {
    ok(res, await materials.setShopLink(id(req), dto.shopLinkSchema.parse(req.body).shopUrl));
  },
  async linkCheck(req: Request, res: Response) {
    ok(res, await materials.materialLinkCheck(id(req)));
  },
  /** 202: queued; the result comes from linkCheck later. */
  async checkLink(req: Request, res: Response) {
    ok(res, await materials.checkMaterialLink(id(req)), 202);
  },
  async deletionPreview(req: Request, res: Response) {
    ok(res, await deletions.deletionPreview(id(req)));
  },
  /** D20: the URL carries ?v=<imageUpdatedAt>, so a cached copy never goes stale. */
  async image(req: Request, res: Response) {
    const img = await images.getImage(id(req));
    res.type('image/jpeg').set('Cache-Control', 'private, max-age=31536000, immutable').send(Buffer.from(img.data));
  },
  async putImage(req: Request, res: Response) {
    const body = Buffer.isBuffer(req.body) ? new Uint8Array(req.body) : new Uint8Array();
    ok(res, await images.saveImage(currentUser(req), id(req), body));
  },
  async removeImage(req: Request, res: Response) {
    await images.removeImage(id(req));
    ok(res, null);
  },
  async remove(req: Request, res: Response) {
    ok(res, await deletions.deleteMaterial(currentUser(req), id(req), dto.deleteMaterialSchema.parse(req.body)));
  },
};

export const deletionLogs = {
  async list(req: Request, res: Response) {
    const q = pageQuery.parse(req.query);
    sendPage(res, await deletions.listDeletionLogs(q), q);
  },
  async get(req: Request, res: Response) {
    ok(res, await deletions.getDeletionLog(id(req)));
  },
  async restore(req: Request, res: Response) {
    ok(res, await deletions.restoreDeletion(currentUser(req), id(req), dto.restoreDeletionSchema.parse(req.body).reason));
  },
};

export const inventory = {
  async create(req: Request, res: Response) {
    const input = dto.createTransactionSchema.parse(req.body);
    ok(res, await transactions.createTransaction(currentUser(req), input), 201);
  },
  async get(req: Request, res: Response) {
    ok(res, await transactions.getTransaction(currentUser(req), id(req)));
  },
  async document(req: Request, res: Response) {
    ok(res, await withdrawals.withdrawalDocument(currentUser(req), id(req)));
  },
  async reverse(req: Request, res: Response) {
    const { note, storageLocationId } = dto.reverseTransactionSchema.parse(req.body);
    ok(res, await transactions.reverseTransaction(currentUser(req), id(req), note, storageLocationId), 201);
  },
  async returnable(req: Request, res: Response) {
    ok(res, await transactions.returnable(id(req)));
  },
  async returnItems(req: Request, res: Response) {
    const input = dto.returnSchema.parse(req.body);
    ok(res, await transactions.returnTransaction(currentUser(req), id(req), input), 201);
  },
  async fillDepartments(req: Request, res: Response) {
    const input = dto.fillDepartmentsSchema.parse(req.body);
    ok(res, await transactions.fillDepartments(currentUser(req), id(req), input));
  },
  async history(req: Request, res: Response) {
    const q = dto.historySchema.parse(req.query);
    sendPage(res, await transactions.history(currentUser(req), q), q);
  },
};

/** Withdrawal requests (D17). */
export const requests = {
  async create(req: Request, res: Response) {
    ok(res, await withdrawals.createRequest(currentUser(req), dto.createRequestSchema.parse(req.body)), 201);
  },
  async list(req: Request, res: Response) {
    const q = dto.listRequestsSchema.parse(req.query);
    sendPage(res, await withdrawals.listRequests(currentUser(req), q), q);
  },
  async get(req: Request, res: Response) {
    ok(res, await withdrawals.getRequest(currentUser(req), id(req)));
  },
  async cancel(req: Request, res: Response) {
    ok(res, await withdrawals.cancelRequest(currentUser(req), id(req)));
  },
  async approve(req: Request, res: Response) {
    ok(res, await withdrawals.approveRequest(currentUser(req), id(req), dto.approveRequestSchema.parse(req.body)));
  },
  async receive(req: Request, res: Response) {
    const { signature } = dto.receiveRequestSchema.parse(req.body);
    ok(res, await withdrawals.receiveRequest(currentUser(req), id(req), signature));
  },
  async reject(req: Request, res: Response) {
    const { reason } = dto.rejectRequestSchema.parse(req.body);
    ok(res, await withdrawals.rejectRequest(currentUser(req), id(req), reason));
  },
};

export const unit = {
  async listForMaterial(req: Request, res: Response) {
    const q = dto.listUnitsSchema.parse(req.query);
    sendPage(res, await units.listUnits(q, id(req)), q);
  },
  async search(req: Request, res: Response) {
    const q = dto.listUnitsSchema.parse(req.query);
    sendPage(res, await units.listUnits(q), q);
  },
  async update(req: Request, res: Response) {
    ok(res, await units.updateSerial(id(req), dto.updateUnitSchema.parse(req.body).serialNumber));
  },
  async move(req: Request, res: Response) {
    ok(res, await units.moveUnits(currentUser(req), dto.moveUnitsSchema.parse(req.body)), 201);
  },
  async moves(req: Request, res: Response) {
    const q = dto.listMovesSchema.parse(req.query);
    sendPage(res, await units.listMoves(q), q);
  },
};

export const lookup = {
  async all(_req: Request, res: Response) {
    ok(res, await lookups.getLookups());
  },
  async createDepartment(req: Request, res: Response) {
    ok(res, await lookups.createDepartment(dto.departmentSchema.parse(req.body)), 201);
  },
  async updateDepartment(req: Request, res: Response) {
    ok(res, await lookups.updateDepartment(id(req), dto.departmentSchema.parse(req.body)));
  },
  async createBuilding(req: Request, res: Response) {
    ok(res, await lookups.createBuilding(dto.lookupSchema.parse(req.body)), 201);
  },
  async updateBuilding(req: Request, res: Response) {
    ok(res, await lookups.updateBuilding(id(req), dto.lookupSchema.parse(req.body)));
  },
  async createStorageLocation(req: Request, res: Response) {
    ok(res, await lookups.createStorageLocation(dto.lookupSchema.parse(req.body)), 201);
  },
  async updateStorageLocation(req: Request, res: Response) {
    ok(res, await lookups.updateStorageLocation(id(req), dto.lookupSchema.parse(req.body)));
  },
  async deleteDepartment(req: Request, res: Response) {
    await lookups.deleteDepartment(id(req));
    ok(res, null);
  },
  async deleteBuilding(req: Request, res: Response) {
    await lookups.deleteBuilding(id(req));
    ok(res, null);
  },
  async deleteStorageLocation(req: Request, res: Response) {
    await lookups.deleteStorageLocation(id(req));
    ok(res, null);
  },
};

/** The upload arrives as the raw request body (express.raw on these routes). */
function uploadedFile(req: Request): Buffer {
  if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'กรุณาเลือกไฟล์ Excel');
  }
  return req.body;
}

/** The browser sends the original file name URI-encoded (headers are ASCII only); kept for the receipt note. */
function uploadedFileName(req: Request): string {
  let name = '';
  try {
    name = decodeURIComponent(req.get('x-file-name') ?? '');
  } catch {
    // malformed encoding: treat as unnamed
  }
  return name.replace(/[\r\n"]/g, '').trim().slice(0, 200) || 'ไม่ระบุชื่อ';
}

export const imports = {
  async previewInitial(req: Request, res: Response) {
    ok(res, await importer.previewInitialImport(currentUser(req), uploadedFile(req)));
  },
  async commitInitial(req: Request, res: Response) {
    ok(res, await importer.commitInitialImport(currentUser(req), dto.commitInitialImportSchema.parse(req.body)), 201);
  },
  async previewReceipt(req: Request, res: Response) {
    ok(res, await importer.previewReceiptImport(currentUser(req), uploadedFile(req), uploadedFileName(req)));
  },
  async commitReceipt(req: Request, res: Response) {
    ok(res, await importer.commitReceiptImport(currentUser(req), dto.commitReceiptImportSchema.parse(req.body)), 201);
  },
  async template(_req: Request, res: Response) {
    res
      .type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      .attachment('receipt-template.xlsx')
      .send(await importer.receiptTemplate());
  },
  async initialTemplate(_req: Request, res: Response) {
    res
      .type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      .attachment('initial-import-template.xlsx')
      .send(await importer.initialTemplate());
  },
};

export const dashboards = {
  async summary(_req: Request, res: Response) {
    ok(res, await dashboard.summary());
  },
  async reorder(_req: Request, res: Response) {
    ok(res, await dashboard.reorderSuggestions());
  },
  async topWithdrawn(req: Request, res: Response) {
    ok(res, await dashboard.topWithdrawn(dto.topWithdrawnSchema.parse(req.query)));
  },
  async unused(req: Request, res: Response) {
    ok(res, await dashboard.unused(dto.daysSchema.parse(req.query).days));
  },
  async procurement(_req: Request, res: Response) {
    ok(res, await dashboard.procurement());
  },
  async dataRange(_req: Request, res: Response) {
    ok(res, await dashboard.dataRange());
  },
  async withdrawalTrend(req: Request, res: Response) {
    ok(res, await dashboard.withdrawalTrend(dto.dateRangeSchema.parse(req.query)));
  },
  async monthlyWithdrawals(_req: Request, res: Response) {
    ok(res, await dashboard.monthlyWithdrawals());
  },
  async byDepartment(req: Request, res: Response) {
    ok(res, await dashboard.byDepartment(dto.byDepartmentSchema.parse(req.query)));
  },
  async byLocation(_req: Request, res: Response) {
    ok(res, await dashboard.byLocation());
  },
  /** `:id` = "none" for stock with no location. */
  async locationMaterials(req: Request, res: Response) {
    const id = String(req.params['id']);
    ok(res, await dashboard.locationMaterials(id === 'none' ? null : id));
  },
  async exportXlsx(_req: Request, res: Response) {
    res
      .type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      .attachment(`dashboard-${bangkokDate()}.xlsx`)
      .send(await dashboard.exportWorkbook());
  },
};

/** D24: purchase proposals for a coming fiscal year. */
export const proposal = {
  async list(req: Request, res: Response) {
    const q = dto.listProposalsSchema.parse(req.query);
    sendPage(res, await proposals.listProposals(q), q);
  },
  async years(_req: Request, res: Response) {
    ok(res, await proposals.listYears());
  },
  async get(req: Request, res: Response) {
    ok(res, await proposals.getProposal(id(req)));
  },
  /** The URL carries ?v=<imageUpdatedAt>, so a cached copy never goes stale. */
  async image(req: Request, res: Response) {
    const img = await proposals.getProposalImage(id(req));
    res.type('image/jpeg').set('Cache-Control', 'private, max-age=31536000, immutable').send(Buffer.from(img.data));
  },
  async create(req: Request, res: Response) {
    ok(res, await proposals.createProposal(currentUser(req), dto.proposalSchema.parse(req.body)), 201);
  },
  async update(req: Request, res: Response) {
    ok(res, await proposals.updateProposal(currentUser(req), id(req), dto.updateProposalSchema.parse(req.body)));
  },
  async remove(req: Request, res: Response) {
    await proposals.deleteProposal(currentUser(req), id(req));
    ok(res, null);
  },
  async restore(req: Request, res: Response) {
    ok(res, await proposals.restoreProposal(currentUser(req), id(req)));
  },
  async logs(req: Request, res: Response) {
    const q = dto.listProposalLogsSchema.parse(req.query);
    sendPage(res, await proposals.listLogs(q), q);
  },
  /** Log rows never change, so neither does this photo. */
  async logImage(req: Request, res: Response) {
    const data = await proposals.getLogImage(id(req));
    res.type('image/jpeg').set('Cache-Control', 'private, max-age=31536000, immutable').send(Buffer.from(data));
  },
  async linkCheck(req: Request, res: Response) {
    ok(res, await proposals.proposalLinkCheck(id(req)));
  },
  /** 202: queued; the result comes from linkCheck later. */
  async checkLink(req: Request, res: Response) {
    ok(res, await proposals.checkProposalLink(id(req)), 202);
  },
  async decide(req: Request, res: Response) {
    ok(res, await proposals.decideProposal(currentUser(req), id(req), dto.decideProposalSchema.parse(req.body)));
  },
};
