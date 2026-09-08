const axios = require('axios');
const stravaConfig = require('../config/strava');

/**
 * Auth without a session system (docs/PHASE-2-CIRCLES.md §2).
 * The client sends its Strava access token; we call Strava GET /athlete
 * once to resolve the REAL stravaId, then trust that — never a client-sent id.
 * Nobody can write someone else's stats without their token.
 */
async function verifyStravaToken(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : null;
    if (!token) {
      return res.status(401).json({ error: 'Missing Bearer token' });
    }

    const { data: athlete } = await axios.get(`${stravaConfig.apiBaseUrl}/athlete`, {
      headers: { Authorization: `Bearer ${token}` },
      timeout: 8000,
    });

    if (!athlete || !athlete.id) {
      return res.status(401).json({ error: 'Invalid Strava token' });
    }

    req.stravaId = String(athlete.id);
    req.athlete = athlete;
    next();
  } catch (error) {
    const status = error?.response?.status;
    // Bad/expired/revoked token at Strava → 401 here, not 500.
    if (status === 401 || status === 403) {
      return res.status(401).json({ error: 'Invalid or expired Strava token' });
    }
    console.error('[AUTH] token verify failed:', error?.message || error);
    return res.status(502).json({ error: 'Could not verify token with Strava' });
  }
}

module.exports = verifyStravaToken;
