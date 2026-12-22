import express, { Router } from 'express';
import {
  auth,
  category,
  dashboards,
  deletionLogs,
  imports,
  inventory,
  lookup,
  material,
  passwordResets,
  proposal,
  requests,
  signups,
  unit,
  user,
} from '../controllers/index.js';
import { requireAuth, requireRole, requireSameSession } from '../middlewares/auth.middleware.js';
import { forgotPasswordLimiter, loginLimiter, passwordChangeLimiter, signupLimiter } from '../middlewares/rate-limit.middleware.js';

/** All routes of spec §4.3, mounted at /api/v1. Roles follow spec §1. */
export function apiRouter(): Router {
  const r = Router();
  const admin = requireRole('ADMIN');
  const staff = requireRole('ADMIN', 'STAFF');

  r.post('/auth/login', loginLimiter(), auth.login);
  // D31: public, but creates only a request that an ADMIN must approve.
  r.get('/auth/signup-options', signups.options);
  r.post('/auth/signup', signupLimiter(), signups.create);
  // D34: public; asking only tells the ADMINs, and resetting needs the link an ADMIN issued.
  r.post('/auth/forgot-password', forgotPasswordLimiter(), auth.forgotPassword);
  r.post('/auth/reset-password', passwordChangeLimiter(), auth.resetByLink);

  // Everything below needs a session.
  r.use(requireAuth);
  r.post('/auth/logout', auth.logout);
  r.get('/auth/me', auth.me);
  // D27: every route that writes, and every sub-router, must stay below this line
  // (test/session-guard.test.ts checks, and a sub-router must also be added to that test).
  r.use(requireSameSession);

  r.put('/auth/password', passwordChangeLimiter(), auth.changePassword);

  r.get('/users/options', staff, user.options);
  r.get('/users', admin, user.list);
  r.post('/users', admin, user.create);
  r.put('/users/:id', admin, user.update);
  r.delete('/users/:id', admin, user.remove); // D32: only accounts nothing ever used
  r.get('/users/:id/email-logs', admin, user.emailLogs);
  r.put('/users/:id/password', admin, passwordChangeLimiter(), user.resetPassword);

  r.get('/signup-requests', admin, signups.list);
  r.post('/signup-requests/:id/approve', admin, signups.approve);
  r.post('/signup-requests/:id/reject', admin, signups.reject);

  r.get('/password-resets', admin, passwordResets.list);
  r.post('/password-resets/:id/issue', admin, passwordResets.issue);
  r.post('/password-resets/:id/reject', admin, passwordResets.reject);

  r.get('/categories', category.list);
  r.post('/categories', admin, category.create);
  r.put('/categories/:id', admin, category.update);

  r.get('/materials', material.list);
  // Before /materials/:id so "next-sku" is not taken for an id.
  r.get('/materials/next-sku', staff, material.nextSku);
  r.get('/materials/links', staff, material.links); // D35, before /materials/:id too
  r.post('/materials/links/check', staff, material.checkAllLinks);
  r.get('/materials/:id', material.get);
  r.get('/materials/:id/units', unit.listForMaterial);
  r.post('/materials', staff, material.create);
  r.put('/materials/:id', admin, material.update);
  // D20: one photo per material, sent as a raw JPEG body (already shrunk by the browser).
  r.get('/materials/:id/image', material.image);
  r.put('/materials/:id/image', staff, express.raw({ type: () => true, limit: '1mb' }), material.putImage);
  r.delete('/materials/:id/image', staff, material.removeImage);
  // D33: an example web shop, and whether its link still works
  r.put('/materials/:id/shop-link', staff, material.setShopLink);
  r.get('/materials/:id/link-check', material.linkCheck);
  r.post('/materials/:id/link-check', staff, material.checkLink);
  // D19: delete a test material with its own transactions; every deletion is logged.
  r.get('/materials/:id/deletion-preview', admin, material.deletionPreview);
  r.delete('/materials/:id', admin, material.remove);
  r.get('/deletion-logs', admin, deletionLogs.list);
  r.get('/deletion-logs/:id', admin, deletionLogs.get);
  r.post('/deletion-logs/:id/restore', admin, deletionLogs.restore);

  // IN vs OUT permission depends on the body, so the service checks it.
  r.post('/inventory/transactions', inventory.create);
  r.get('/inventory/transactions/:id', inventory.get);
  r.get('/inventory/transactions/:id/document', inventory.document);
  r.get('/inventory/transactions/:id/return', staff, inventory.returnable);
  r.post('/inventory/transactions/:id/return', staff, inventory.returnItems);
  r.post('/inventory/transactions/:id/reverse', admin, inventory.reverse);
  r.patch('/inventory/transactions/:id/departments', admin, inventory.fillDepartments);
  r.get('/inventory/history', inventory.history);

  // Withdrawal requests (D17): anyone asks and signs; STAFF/ADMIN other than the requester decide.
  r.post('/inventory/requests', requests.create);
  r.get('/inventory/requests', requests.list);
  r.get('/inventory/requests/:id', requests.get);
  r.post('/inventory/requests/:id/cancel', requests.cancel);
  r.post('/inventory/requests/:id/approve', staff, requests.approve);
  r.post('/inventory/requests/:id/reject', staff, requests.reject);
  r.post('/inventory/requests/:id/receive', requests.receive); // D25: USER only as the requester

  // Serial numbers and reference lists (spec v2.2 §3)
  r.get('/units', staff, unit.search);
  r.put('/units/:id', admin, unit.update);
  // D23: moving pieces between storage rooms, with an append-only history
  r.post('/units/moves', staff, unit.move);
  r.get('/units/moves', staff, unit.moves);
  // D24: purchase proposals (decisions are ADMIN only)
  r.get('/purchase-proposals', staff, proposal.list);
  r.get('/purchase-proposals/years', staff, proposal.years);
  // D29: edits, deletions and restores. Before /:id so "logs" is not taken for an id.
  r.get('/purchase-proposals/logs', staff, proposal.logs);
  r.get('/purchase-proposals/logs/:id/image', staff, proposal.logImage);
  r.get('/purchase-proposals/:id', staff, proposal.get);
  r.get('/purchase-proposals/:id/image', staff, proposal.image);
  r.post('/purchase-proposals', staff, proposal.create);
  r.put('/purchase-proposals/:id', staff, proposal.update);
  r.delete('/purchase-proposals/:id', staff, proposal.remove);
  r.post('/purchase-proposals/:id/restore', staff, proposal.restore);
  r.post('/purchase-proposals/:id/decision', admin, proposal.decide);
  r.get('/purchase-proposals/:id/link-check', staff, proposal.linkCheck); // D33
  r.post('/purchase-proposals/:id/link-check', staff, proposal.checkLink);

  r.get('/lookups', lookup.all);
  r.post('/lookups/departments', admin, lookup.createDepartment);
  r.put('/lookups/departments/:id', admin, lookup.updateDepartment);
  r.post('/lookups/buildings', admin, lookup.createBuilding);
  r.put('/lookups/buildings/:id', admin, lookup.updateBuilding);
  r.post('/lookups/storage-locations', admin, lookup.createStorageLocation);
  r.put('/lookups/storage-locations/:id', admin, lookup.updateStorageLocation);
  r.delete('/lookups/departments/:id', admin, lookup.deleteDepartment);
  r.delete('/lookups/buildings/:id', admin, lookup.deleteBuilding);
  r.delete('/lookups/storage-locations/:id', admin, lookup.deleteStorageLocation);

  // Excel import (spec v2.2 §5): the file is sent as the raw request body.
  const upload = express.raw({ type: () => true, limit: '20mb' });
  r.post('/import/initial/preview', admin, upload, imports.previewInitial);
  r.post('/import/initial/commit', admin, imports.commitInitial);
  r.get('/import/initial/template', admin, imports.initialTemplate);
  r.post('/import/receipt/preview', admin, upload, imports.previewReceipt);
  r.post('/import/receipt/commit', admin, imports.commitReceipt);
  r.get('/import/receipt/template', admin, imports.template);

  r.get('/dashboard/summary', staff, dashboards.summary);
  r.get('/dashboard/reorder-suggestions', staff, dashboards.reorder);
  r.get('/dashboard/top-withdrawn', staff, dashboards.topWithdrawn);
  r.get('/dashboard/unused', staff, dashboards.unused);
  r.get('/dashboard/procurement', staff, dashboards.procurement);
  r.get('/dashboard/data-range', staff, dashboards.dataRange);
  r.get('/dashboard/withdrawal-trend', staff, dashboards.withdrawalTrend);
  r.get('/dashboard/monthly-withdrawals', staff, dashboards.monthlyWithdrawals);
  r.get('/dashboard/by-department', staff, dashboards.byDepartment);
  r.get('/dashboard/by-location', staff, dashboards.byLocation);
  r.get('/dashboard/by-location/:id/materials', staff, dashboards.locationMaterials);
  r.get('/dashboard/export', staff, dashboards.exportXlsx);

  return r;
}
