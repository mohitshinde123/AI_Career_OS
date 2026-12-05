import { Router } from 'express';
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

companiesRouter.post('/:slug/prep-plan', async (req, res, next) => {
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
