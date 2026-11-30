import express from 'express';
import { notImplemented as ni } from './stub.js';

export function ruleRoutes() {
  const r = express.Router();
  r.get('/', ni('rules/catalog'));
  return r;
}
