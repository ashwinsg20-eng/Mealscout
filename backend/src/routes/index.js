import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { ah } from '../utils/http.js';
import { validate } from '../middleware/validate.js';
import { optionalAuth, requireAuth, requireRole } from '../middleware/auth.js';
import { authLimiter, refreshLimiter, loginLimiter, aiLimiter, assistantLimiter, assistantDailyLimiter, compareLimiter, videoLimiter, ocrLimiter } from '../middleware/security.js';
import * as S from '../validators/schemas.js';
import * as auth from '../controllers/authController.js';
import * as food from '../controllers/foodController.js';
import * as user from '../controllers/userController.js';
import * as admin from '../controllers/adminController.js';
import * as dataset from '../controllers/datasetAdminController.js';
import * as recipe from '../controllers/recipeController.js';
import * as ai from '../controllers/aiController.js';
import * as assistant from '../controllers/assistantController.js';
import * as group from '../controllers/groupController.js';
import * as bill from '../controllers/billController.js';
import { health, ready } from '../controllers/healthController.js';
import * as internal from '../controllers/internalController.js';
import { ApiError } from '../utils/http.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    const okName = /^[\w\-. ()]{1,120}\.(csv|json)$/i.test(file.originalname);
    const okType = ['text/csv', 'application/json', 'application/vnd.ms-excel', 'text/plain', 'application/octet-stream'].includes(file.mimetype);
    cb(okName && okType ? null : new ApiError(400, 'Only .csv or .json files (max 5 MB) are accepted', 'UPLOAD'), okName && okType);
  },
});

// Bill screenshots: memory only (never written to disk), 10 MB, JPG/PNG/WebP. The content is
// re-checked by magic bytes in billService.sniffImage, since the declared type can be faked.
const billUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 4 },
  fileFilter: (_req, file, cb) => {
    const ok = ['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype);
    cb(ok ? null : new ApiError(400, 'Upload a JPG, PNG or WebP screenshot (max 10 MB).', 'UPLOAD'), ok);
  },
});

const r = Router();
r.use(optionalAuth);

// ----- health -----
r.get('/health', health);
r.get('/ready', ah(ready));

// ----- server-to-server (secret-protected; 404 without the secret) -----
r.get('/internal/ai-catalog', ah(internal.aiCatalog));
r.get('/internal/cron/alerts', ah(internal.cronAlerts));
r.get('/internal/cron/maintenance', ah(internal.cronMaintenance));

// ----- auth -----
r.get('/auth/csrf', auth.csrf);
r.get('/auth/config', auth.config);
r.post('/auth/register', authLimiter, validate({ body: S.register }), ah(auth.register));
r.post('/auth/login', loginLimiter, validate({ body: S.login }), ah(auth.login));
r.post('/auth/2fa/login', loginLimiter, validate({ body: S.twoFactorLogin }), ah(auth.login2fa));
r.post('/auth/logout', ah(auth.logout));
r.post('/auth/refresh', refreshLimiter, ah(auth.refresh));
r.post('/auth/verify-email', authLimiter, validate({ body: S.tokenOnly }), ah(auth.verifyEmail));
r.post('/auth/resend-verification', authLimiter, validate({ body: S.emailOnly.partial() }), ah(auth.resendVerification));
r.post('/auth/forgot-password', authLimiter, validate({ body: S.emailOnly }), ah(auth.forgotPassword));
r.post('/auth/reset-password', authLimiter, validate({ body: S.resetPassword }), ah(auth.resetPassword));
r.post('/auth/change-password', requireAuth, authLimiter, validate({ body: S.changePassword }), ah(auth.changePassword));
r.get('/auth/profile', requireAuth, ah(auth.profile));
r.get('/auth/sessions', requireAuth, ah(auth.sessions));
r.delete('/auth/sessions/:id', requireAuth, validate({ params: S.idParam }), ah(auth.revokeSession));
r.post('/auth/2fa/setup', requireAuth, ah(auth.setup2fa));
r.post('/auth/2fa/enable', requireAuth, validate({ body: S.totpCode }), ah(auth.enable2fa));
r.post('/auth/2fa/disable', requireAuth, validate({ body: S.disable2fa }), ah(auth.disable2fa));
r.get('/auth/google/config', auth.googleConfig);
r.post('/auth/google', authLimiter, validate({ body: S.googleLogin }), ah(auth.googleLogin));

// ----- location -----
r.post('/location/geocode', validate({ body: z.object({ query: z.string().trim().min(2).max(100) }) }), ah(food.geocodeCtl));
r.post('/location/reverse-geocode', validate({ body: z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }) }), ah(food.reverseGeocodeCtl));
r.get('/location/states', ah(food.statesCtl));
r.get('/location/cities', validate({ query: z.object({ stateId: z.string().trim().regex(/^[A-Z]{2}$/).optional(), q: z.string().trim().max(60).optional(), coveredOnly: z.enum(['true', 'false']).optional(), limit: z.coerce.number().int().min(1).max(200).optional() }) }), ah(food.citiesCtl));
r.get('/location/search', validate({ query: z.object({ q: z.string().trim().min(2).max(100) }) }), ah(food.locationSearchCtl));
r.get('/location/serviceability', validate({ query: z.object(S.location) }), ah(food.serviceabilityCtl));
r.get('/restaurants/nearby', validate({ query: z.object({ ...S.location, radiusKm: z.coerce.number().min(0.5).max(15).optional(), limit: z.coerce.number().int().min(1).max(200).optional() }) }), ah(food.nearbyRestaurantsCtl));

// ----- foods -----
r.get('/foods/search', compareLimiter, validate({ query: S.searchQuery }), ah(food.search));
r.get('/foods/suggestions', ah(food.suggestions));
r.get('/foods/categories', ah(food.categoriesCtl));
r.post('/foods/resolve-url', validate({ body: S.resolveUrlBody }), ah(food.resolveUrl));
r.get('/foods/:id', ah(food.getFood));

// ----- restaurants & platforms -----
r.get('/restaurants', ah(food.listRestaurants));
r.get('/restaurants/:id', ah(food.getRestaurant));
r.get('/restaurants/:id/menu', validate({ query: z.object(S.location) }), ah(food.getRestaurantMenu));
r.get('/platforms', ah(food.listPlatforms));
r.get('/platforms/status', ah(food.platformStatus));
r.get('/platforms/capabilities', ah(food.platformCapabilities));

// ----- comparison, coupons, deals, recommendations, history -----
r.post('/compare', compareLimiter, validate({ body: S.compareBody }), ah(food.compare));
r.post('/compare/cart', compareLimiter, validate({ body: S.cartBody }), ah(food.compareCartCtl));
r.post('/coupons/optimize', compareLimiter, validate({ body: S.couponOptimizeBody }), ah(food.optimizeCouponsCtl));
r.get('/deals', compareLimiter, validate({ query: S.dealsQuery }), ah(food.dealsCtl));
r.post('/recommendations', compareLimiter, validate({ body: z.object({ location: S.locationBody }) }), ah(food.recommendationsCtl));
r.get('/prices/history', validate({ query: S.historyQuery }), ah(food.priceHistory));

// ----- Smart Group Meal Planner -----
r.post('/group/plan', compareLimiter, validate({ body: S.groupPlanBody }), ah(group.plan));
r.post('/group/evaluate', compareLimiter, validate({ body: S.groupEvaluateBody }), ah(group.evaluate));
r.post('/group/split', compareLimiter, validate({ body: S.groupSplitBody }), ah(group.split));
r.get('/groups', requireAuth, ah(group.list));
r.post('/groups', requireAuth, authLimiter, validate({ body: S.groupCreateBody }), ah(group.create));
r.post('/groups/join', requireAuth, authLimiter, validate({ body: S.groupJoinBody }), ah(group.join));
r.get('/groups/:id', requireAuth, validate({ params: S.groupIdParam }), ah(group.get));
r.patch('/groups/:id', requireAuth, validate({ params: S.groupIdParam, body: S.groupUpdateBody }), ah(group.update));
r.post('/groups/:id/invite', requireAuth, authLimiter, validate({ params: S.groupIdParam }), ah(group.invite));
r.patch('/groups/:id/me', requireAuth, validate({ params: S.groupIdParam, body: S.groupMember.partial() }), ah(group.updateMe));
r.post('/groups/:id/leave', requireAuth, validate({ params: S.groupIdParam }), ah(group.leave));
r.delete('/groups/:id/members/:sub', requireAuth, validate({ params: S.groupSubParam }), ah(group.removeMember));
r.post('/groups/:id/suggestions', requireAuth, validate({ params: S.groupIdParam, body: z.object({ dishId: z.string().trim().max(20) }).strict() }), ah(group.suggest));
r.delete('/groups/:id/suggestions/:sub', requireAuth, validate({ params: S.groupSubParam }), ah(group.unsuggest));
r.post('/groups/:id/suggestions/:sub/vote', requireAuth, validate({ params: S.groupSubParam }), ah(group.vote));
r.post('/groups/:id/plan', requireAuth, compareLimiter, validate({ params: S.groupIdParam }), ah(group.sessionPlan));
r.post('/groups/:id/finalize', requireAuth, validate({ params: S.groupIdParam, body: S.groupFinalizeBody }), ah(group.finalize));
r.patch('/groups/:id/split/:sub', requireAuth, validate({ params: S.groupSubParam, body: z.object({ paid: z.boolean() }).strict() }), ah(group.paid));
r.post('/groups/:id/close', requireAuth, validate({ params: S.groupIdParam }), ah(group.close));
// ----- AI -----
r.post('/ai/search', aiLimiter, validate({ body: S.aiSearchBody }), ah(ai.aiSearch));
r.post('/ai/match', aiLimiter, validate({ body: S.aiMatchBody }), ah(ai.aiMatch));
r.post('/ai/explain', aiLimiter, validate({ body: z.object({ dishId: z.string().max(40), restaurantId: z.string().max(40).optional(), quantity: z.number().int().min(1).max(20).optional(), location: S.locationBody }) }), ah(ai.aiExplain));
r.post('/ai/alternatives', aiLimiter, validate({ body: z.object({ dishId: z.string().max(40), location: S.locationBody }) }), ah(ai.aiAlternatives));

// ----- AI assistant (Google Gemini, server-side key; conversations scoped to their owner) -----
r.get('/assistant/status', ah(assistant.status));
r.get('/assistant/conversations', ah(assistant.listConversations));
r.delete('/assistant/conversations', ah(assistant.clearConversations));
r.get('/assistant/conversations/:id', validate({ params: S.assistantIdParam }), ah(assistant.getConversation));
r.delete('/assistant/conversations/:id', validate({ params: S.assistantIdParam }), ah(assistant.deleteConversation));
r.post('/assistant/chat', assistantLimiter, assistantDailyLimiter, validate({ body: S.assistantChatBody }), ah(assistant.chat));

// ----- users (registered) -----
r.get('/users/preferences', requireAuth, ah(user.getPreferences));
r.put('/users/preferences', requireAuth, validate({ body: S.preferences }), ah(user.updatePreferences));
r.get('/users/history', requireAuth, ah(user.getHistory));
r.delete('/users/history', requireAuth, ah(user.clearHistory));
r.get('/users/favorites', requireAuth, ah(user.listFavorites));
r.post('/users/favorites', requireAuth, validate({ body: S.favorite }), ah(user.addFavorite));
r.delete('/users/favorites/:id', requireAuth, validate({ params: S.idParam }), ah(user.deleteFavorite));
r.get('/users/locations', requireAuth, ah(user.listLocations));
r.post('/users/locations', requireAuth, validate({ body: S.savedLocation }), ah(user.addLocation));
r.delete('/users/locations/:id', requireAuth, validate({ params: S.idParam }), ah(user.deleteLocation));
r.get('/users/export', requireAuth, ah(user.exportData));
r.delete('/users/account', requireAuth, validate({ body: z.object({ password: z.string().max(200).optional() }) }), ah(user.deleteAccount));

r.get('/alerts', requireAuth, ah(user.listAlerts));
r.post('/alerts', requireAuth, validate({ body: S.alertBody }), ah(user.createAlert));
r.put('/alerts/:id', requireAuth, validate({ params: S.idParam, body: S.alertUpdate }), ah(user.updateAlert));
r.delete('/alerts/:id', requireAuth, validate({ params: S.idParam }), ah(user.deleteAlert));

r.get('/notifications', requireAuth, ah(user.listNotifications));
r.put('/notifications/preferences', requireAuth, validate({ body: z.object({ inApp: z.boolean(), email: z.boolean() }) }), ah(user.notificationPrefs));
r.put('/notifications/:id/read', requireAuth, validate({ params: S.idParam }), ah(user.readNotification));

r.get('/expenses', requireAuth, ah(user.listExpenses));
r.post('/expenses', requireAuth, validate({ body: S.expenseBody }), ah(user.createExpense));
r.get('/expenses/analytics', requireAuth, ah(user.expenseAnalytics));
r.get('/expenses/export', requireAuth, ah(user.exportExpenses));
r.post('/expenses/import', requireAuth, upload.single('file'), ah(user.importExpenses));
r.put('/expenses/:id', requireAuth, validate({ params: S.idParam, body: S.expenseBody.partial() }), ah(user.updateExpense));
r.delete('/expenses/:id', requireAuth, validate({ params: S.idParam }), ah(user.deleteExpense));
r.get('/budgets', requireAuth, ah(user.getBudget));
r.put('/budgets', requireAuth, validate({ body: S.budgetBody }), ah(user.putBudget));

r.post('/feedback', authLimiter, validate({ body: S.feedbackBody }), ah(user.feedback));

// ----- Cook It Yourself (public; saved recipes use /users/favorites with type "recipe") -----
r.get('/recipes', compareLimiter, validate({ query: S.recipesQuery }), ah(recipe.list));
r.get('/recipes/ingredients', compareLimiter, ah(recipe.ingredients));
r.post('/recipes/kitchen', compareLimiter, validate({ body: S.kitchenBody }), ah(recipe.kitchen));
r.get('/recipes/:key', compareLimiter, validate({ params: S.recipeKeyParam, query: S.recipeLangQuery }), ah(recipe.detail));
r.get('/recipes/:key/video', videoLimiter, validate({ params: S.recipeKeyParam, query: S.recipeLangQuery }), ah(recipe.video));
r.post('/recipes/:key/cost', compareLimiter, validate({ params: S.recipeKeyParam, body: S.recipeCostBody }), ah(recipe.cost));
r.post('/recipes/:key/cook-vs-order', compareLimiter, validate({ params: S.recipeKeyParam, body: S.cookVsOrderBody }), ah(recipe.compare));

// ----- Smart Bill Scanner (OCR is local; history is opt-in and account-only) -----
r.post('/bills/ocr', ocrLimiter, billUpload.single('image'), ah(bill.ocr));
r.post('/bills/parse', compareLimiter, validate({ body: S.billParseBody }), ah(bill.parse));
r.post('/bills/validate', compareLimiter, validate({ body: S.billValidateBody }), ah(bill.validate));
r.post('/bills/compare', compareLimiter, validate({ body: S.billCompareBody }), ah(bill.compare));
r.get('/bills/history', requireAuth, ah(bill.history));
r.post('/bills/history', requireAuth, validate({ body: S.billScanSave }), ah(bill.save));
r.delete('/bills/history', requireAuth, ah(bill.clear));
r.delete('/bills/history/:id', requireAuth, validate({ params: S.idParam }), ah(bill.remove));

// ----- admin (server-side RBAC) -----
const A = [requireAuth, requireRole('admin')];
r.get('/admin/analytics', ...A, ah(admin.analytics));
r.get('/admin/data-status', ...A, ah(admin.dataStatus));
r.get('/admin/dataset/stats', ...A, ah(dataset.datasetStats));
r.get('/admin/dataset/dishes', ...A, validate({ query: z.object({ q: z.string().trim().max(80).optional(), page: z.coerce.number().int().min(1).max(1000).optional(), origin: z.string().max(30).optional(), disabled: z.enum(['true', 'false']).optional() }) }), ah(dataset.listDatasetDishes));
r.put('/admin/dataset/dishes/:dishId', ...A, validate({ params: S.dishIdParam, body: S.datasetDish }), ah(dataset.upsertDatasetDish));
r.patch('/admin/dataset/dishes/:dishId', ...A, validate({ params: S.dishIdParam, body: S.statusBody }), ah(dataset.setDishStatus));
r.patch('/admin/dataset/restaurants/:restaurantId', ...A, validate({ params: S.restaurantIdParam, body: z.object({ disabled: z.boolean() }).strict() }), ah(dataset.setRestaurantStatus));
r.get('/admin/dataset/export', ...A, validate({ query: S.datasetExportQuery }), ah(dataset.exportDataset));
r.get('/admin/integration-status', ...A, ah(admin.integrationStatus));
r.get('/admin/import-logs', ...A, ah(admin.importLogs));
r.get('/admin/security-logs', ...A, ah(admin.securityLogs));
r.post('/admin/import', ...A, upload.single('file'), ah(admin.importData));
r.get('/admin/restaurants', ...A, ah(admin.listRestaurantsAdmin));
r.post('/admin/restaurants', ...A, validate({ body: S.restaurantAdmin }), ah(admin.upsertRestaurant));
r.delete('/admin/restaurants/:id', ...A, validate({ query: S.confirmQuery }), ah(admin.deleteRestaurant));
r.get('/admin/menu', ...A, ah(admin.listMenuAdmin));
r.put('/admin/menu/:id', ...A, validate({ params: S.idParam, body: S.menuListingAdmin }), ah(admin.updateMenuListing));
r.delete('/admin/menu/:id', ...A, validate({ params: S.idParam, query: S.confirmQuery }), ah(admin.deleteMenuListing));
r.get('/admin/coupons', ...A, ah(admin.listCouponsAdmin));
r.post('/admin/coupons', ...A, validate({ body: S.couponAdmin }), ah(admin.createCoupon));
r.put('/admin/coupons/:id', ...A, validate({ params: S.idParam, body: S.couponAdmin }), ah(admin.updateCoupon));
r.delete('/admin/coupons/:id', ...A, validate({ params: S.idParam, query: S.confirmQuery }), ah(admin.deleteCoupon));
r.get('/admin/users', ...A, ah(admin.listUsers));
r.put('/admin/users/:id/status', ...A, validate({ params: S.idParam, body: S.userStatusAdmin }), ah(admin.setUserStatus));
r.post('/admin/observations/simulate', ...A, validate({ body: z.object({ listingId: z.string().regex(/^[a-f\d]{24}$/i), changePct: z.number().min(-50).max(50).optional() }) }), ah(admin.simulateObservation));

export default r;
