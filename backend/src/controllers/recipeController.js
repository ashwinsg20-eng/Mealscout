import { listRecipes, getRecipe, recipeVideo, homemadeCost, cookVsOrder, ingredientCatalog, recommend } from '../services/recipeService.js';
import { resolveLocation } from '../services/locationService.js';

export const list = async (req, res) => res.json(await listRecipes(req.query));
export const ingredients = async (_req, res) => res.json(await ingredientCatalog());
export const detail = async (req, res) => res.json(await getRecipe(req.params.key, req.query));
export const video = async (req, res) => res.json(await recipeVideo(req.params.key, req.query.lang));
export const cost = async (req, res) => res.json(await homemadeCost(req.params.key, req.body));
export async function compare(req, res) {
  const { radiusKm, ...loc } = req.body.location || {};
  const origin = await resolveLocation(loc);
  res.json(await cookVsOrder(req.params.key, req.body, { origin, radiusKm, user: req.user }));
}
export const kitchen = async (req, res) => res.json(await recommend(req.body));
