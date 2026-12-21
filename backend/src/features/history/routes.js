const express = require('express');
const { v4: uuidv4 } = require('uuid');
const db = require('../../database');
const { schemas, validate, requireDeviceId } = require('../../shared/middleware/validate');
const { sendSuccess, sendError, sendPaginated } = require('../../shared/middleware/response');
const logger = require('../../shared/utils/logger');

const router = express.Router();

// Every history route works only on the calling device's own entries.
// The device ID comes from the X-Device-Id header (kept out of URLs so it is not logged).
router.use(requireDeviceId);

/** Strips the device ID so it is never echoed back in a response. */
const withoutDeviceId = ({ deviceId: _deviceId, ...rest }) => rest;

router.get('/', async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const offset = (page - 1) * limit;

    const all = await db.getHistory(res.locals.deviceId);
    const total = all.length;
    const summary = all
      .map(({ fullResult: _fullResult, ...rest }) => withoutDeviceId(rest))
      .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
      .slice(offset, offset + limit);

    sendPaginated(res, summary, { page, limit, total });
  } catch (err) {
    logger.error('History list error', { err: err.message, requestId: res.locals.requestId });
    sendError(res, 500, 'HISTORY_FETCH_FAILED', 'Failed to retrieve history');
  }
});

router.get('/:id', validate(schemas.historyId, 'params'), async (req, res) => {
  try {
    const all = await db.getHistory(res.locals.deviceId);
    const entry = all.find(e => e.id === req.params.id);
    if (!entry) return sendError(res, 404, 'NOT_FOUND', 'History entry not found');
    sendSuccess(res, withoutDeviceId(entry));
  } catch (err) {
    logger.error('History get error', { err: err.message, requestId: res.locals.requestId });
    sendError(res, 500, 'HISTORY_FETCH_FAILED', 'Failed to retrieve history entry');
  }
});

router.post('/', validate(schemas.historyEntry), async (req, res) => {
  try {
    const { healthScore, tablesFound, issuesCount, recommendationsCount, sqlPreview, dialect, fullResult } = req.body;
    const entry = {
      id: uuidv4(),
      timestamp: new Date().toISOString(),
      healthScore,
      tablesFound,
      issuesCount,
      recommendationsCount,
      sqlPreview,
      dialect,
      fullResult,
      deviceId: res.locals.deviceId,
    };
    await db.addHistory(entry);
    sendSuccess(res, withoutDeviceId(entry), 201);
  } catch (err) {
    logger.error('History save error', { err: err.message, requestId: res.locals.requestId });
    sendError(res, 500, 'HISTORY_SAVE_FAILED', 'Failed to save history');
  }
});

// Clears only the calling device's history, so it is safe to allow in production.
router.delete('/', async (req, res) => {
  try {
    await db.clearHistory(res.locals.deviceId);
    sendSuccess(res, { cleared: true });
  } catch (err) {
    logger.error('History clear error', { err: err.message, requestId: res.locals.requestId });
    sendError(res, 500, 'HISTORY_CLEAR_FAILED', 'Failed to clear history');
  }
});

module.exports = router;
