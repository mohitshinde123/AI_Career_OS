import { Router } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { createDistributedRateLimitStore } from '../../lib/distributed-store.js';
import { setRetryAfterHeader } from '../../middleware/rate-limit-response.js';
import {
  companyRecommendationsQuerySchema,
  companySlugParamSchema,
  createCompanyReviewSchema,
  generateCompanyPrepPlanSchema,
  listCompaniesQuerySchema,
  prepTaskParamSchema,
  togglePrepTaskSchema,
} from './companies.schemas.js';
import {
  addCompanyReview,
  getCompanyBySlug,
  getCompanyRecommendations,
  listCompanies,
  toggleFollowCompany,
} from './companies.service.js';
import {
  generateCompanyPrepPlan,
  getCompanyPrepPlan,
  toggleCompanyPrepPlanTask,
} from './companies.prep-plan.service.js';

export const companiesRouter = Router();
const COMPANY_PREP_PLAN_WINDOW_MS = 60 * 60 * 1000;

export function createCompanyPrepPlanRateLimiter({
  limit = 10,
  windowMs = COMPANY_PREP_PLAN_WINDOW_MS,
  store,
} = {}) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    store: store || createDistributedRateLimitStore({
      prefix: 'company-prep-plan-ai',
      windowMs,
      failureMode: 'fail-closed',
    }),
    keyGenerator: (req) => (
      req.talentBridgeUser?._id
        ? `company-prep-plan-user:${String(req.talentBridgeUser._id)}`
        : `company-prep-plan-ip:${ipKeyGenerator(req.ip || '127.0.0.1')}`
    ),
    handler: (req, res) => {
      setRetryAfterHeader(req, res, windowMs);
      res.status(429).json({
        error: {
          code: 'COMPANY_PREP_PLAN_RATE_LIMITED',
          message: 'Too many company preparation plans generated in the last hour. Please wait and try again.',
          requestId: req.requestId,
        },
      });
    },
  });
}

export const companyPrepPlanAiRateLimiter = createCompanyPrepPlanRateLimiter();

companiesRouter.get('/', async (req, res, next) => {
  try {
    const query = listCompaniesQuerySchema.parse(req.query || {});
    const data = await listCompanies(query, req.talentBridgeUser);
    res.json({ data, requestId: req.requestId });
  } catch (error) {
    next(error);
  }
});

companiesRouter.get('/recommendations', async (req, res, next) => {
  try {
    const query = companyRecommendationsQuerySchema.parse(req.query || {});
    const data = await getCompanyRecommendations(query, req.talentBridgeUser);
    res.json({ data, requestId: req.requestId });
  } catch (error) {
    next(error);
  }
});

companiesRouter.get('/:slug', async (req, res, next) => {
  try {
    const { slug } = companySlugParamSchema.parse(req.params);
    const data = await getCompanyBySlug(slug, req.talentBridgeUser);
    res.json({ data, requestId: req.requestId });
  } catch (error) {
    next(error);
  }
});

companiesRouter.post('/:slug/follow', async (req, res, next) => {
  try {
    const { slug } = companySlugParamSchema.parse(req.params);
    const data = await toggleFollowCompany(slug, req.talentBridgeUser);
    res.json({ data, requestId: req.requestId });
  } catch (error) {
    next(error);
  }
});

companiesRouter.post('/:slug/reviews', async (req, res, next) => {
  try {
    const { slug } = companySlugParamSchema.parse(req.params);
    const input = createCompanyReviewSchema.parse(req.body || {});
    const data = await addCompanyReview(slug, req.talentBridgeUser, input);
    res.status(201).json({ data, requestId: req.requestId });
  } catch (error) {
    next(error);
  }
});

companiesRouter.get('/:slug/prep-plan', async (req, res, next) => {
  try {
    const { slug } = companySlugParamSchema.parse(req.params);
    const data = await getCompanyPrepPlan(slug, req.talentBridgeUser);
    res.json({ data, requestId: req.requestId });
  } catch (error) {
    next(error);
  }
});

companiesRouter.post('/:slug/prep-plan', companyPrepPlanAiRateLimiter, async (req, res, next) => {
  try {
    const { slug } = companySlugParamSchema.parse(req.params);
    const input = generateCompanyPrepPlanSchema.parse(req.body || {});
    const data = await generateCompanyPrepPlan(slug, req.talentBridgeUser, input);
    res.json({ data, requestId: req.requestId });
  } catch (error) {
    next(error);
  }
});

companiesRouter.patch('/:slug/prep-plan/tasks/:taskId', async (req, res, next) => {
  try {
    const { slug, taskId } = prepTaskParamSchema.parse(req.params);
    const { completed } = togglePrepTaskSchema.parse(req.body || {});
    const data = await toggleCompanyPrepPlanTask(slug, taskId, completed, req.talentBridgeUser);
    res.json({ data, requestId: req.requestId });
  } catch (error) {
    next(error);
  }
});
