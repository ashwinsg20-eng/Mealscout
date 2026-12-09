import { ocrImage, parseRows, compareBill, breakdown, saveScan, listScans, deleteScan, clearScans } from '../services/billService.js';
import { reconcile } from '../algorithms/billParser.js';
import { resolveLocation } from '../services/locationService.js';
import { badRequest } from '../utils/http.js';

export async function ocr(req, res) {
  if (!req.file) throw badRequest('Attach a bill screenshot (field "image").');
  res.set('Cache-Control', 'no-store');
  res.json(await ocrImage(req.file));
}
export const parse = async (req, res) => res.set('Cache-Control', 'no-store').json(parseRows(req.body.rows));
export const validate = async (req, res) => res.json({ reconciliation: reconcile(req.body.bill), breakdown: breakdown(req.body.bill) });
export async function compare(req, res) {
  const origin = await resolveLocation(req.body.location || {});
  res.set('Cache-Control', 'no-store').json(await compareBill({ bill: req.body.bill, origin, user: req.user }));
}
export const history = async (req, res) => res.json(await listScans(req.user));
export const save = async (req, res) => res.status(201).json(await saveScan(req.user, req.body));
export const remove = async (req, res) => res.json(await deleteScan(req.user, req.params.id));
export const clear = async (req, res) => res.json(await clearScans(req.user));
