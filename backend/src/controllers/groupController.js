// Smart Group Meal Planner controllers (thin: validation is in routes, logic in groupService).
import * as G from '../services/groupService.js';

export const plan = async (req, res) => res.json(await G.generatePlan(req.body, req.user));
export const evaluate = async (req, res) => res.json(await G.evaluateItems(req.body, req.user));
export const split = async (req, res) => res.json(G.computeSplit(req.body));

export const create = async (req, res) => res.status(201).json(await G.createSession(req.body, req.user));
export const list = async (req, res) => res.json({ groups: await G.listSessions(req.user) });
export const get = async (req, res) => res.json(await G.getSession(req.params.id, req.user));
export const update = async (req, res) => res.json(await G.updateSession(req.params.id, req.body, req.user));
export const join = async (req, res) => res.json(await G.joinSession(req.body, req.user));
export const invite = async (req, res) => res.json(await G.rotateInvite(req.params.id, req.user));
export const updateMe = async (req, res) => res.json(await G.updateMe(req.params.id, req.body, req.user));
export const leave = async (req, res) => res.json(await G.leaveSession(req.params.id, req.user));
export const removeMember = async (req, res) => res.json(await G.removeMember(req.params.id, req.params.sub, req.user));
export const suggest = async (req, res) => res.status(201).json(await G.addSuggestion(req.params.id, req.body, req.user));
export const unsuggest = async (req, res) => res.json(await G.removeSuggestion(req.params.id, req.params.sub, req.user));
export const vote = async (req, res) => res.json(await G.vote(req.params.id, req.params.sub, req.user));
export const sessionPlan = async (req, res) => res.json(await G.planForSession(req.params.id, req.user));
export const finalize = async (req, res) => res.json(await G.finalizeSession(req.params.id, req.body, req.user));
export const paid = async (req, res) => res.json(await G.setPaid(req.params.id, req.params.sub, req.body.paid, req.user));
export const close = async (req, res) => res.json(await G.closeSession(req.params.id, req.user));
