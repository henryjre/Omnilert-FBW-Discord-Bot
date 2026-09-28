const axios = require('axios');
const crypto = require('crypto');

const MAX_DELIVERY_ATTEMPTS = 3;

function getChannelSummary(channel, channelId) {
  if (!channelId) return null;
  return {
    id: channelId,
    name: channel?.name || null,
  };
}

function getVoiceStateMember(oldState, newState) {
  return newState?.member || oldState?.member || null;
}

function isBotVoiceState(oldState, newState) {
  return Boolean(getVoiceStateMember(oldState, newState)?.user?.bot);
}

function buildAttendanceCameraPayload(oldState, newState, event) {
  const member = getVoiceStateMember(oldState, newState);
  const user = member?.user;
  if (!member || user?.bot) return null;

  const oldChannelId = oldState?.channelId || null;
  const newChannelId = newState?.channelId || null;
  return {
    event,
    occurred_at: new Date().toISOString(),
    user: {
      id: user?.id || member.id || newState?.id || oldState?.id || null,
      username: user?.username || null,
      display_name: member.displayName || user?.globalName || user?.username || null,
    },
    from_channel: getChannelSummary(oldState?.channel, oldChannelId),
    to_channel: getChannelSummary(newState?.channel, newChannelId),
    self_video: Boolean(newState?.selfVideo),
  };
}

function createSignature(secret, timestamp, rawBody) {
  return `v1=${crypto.createHmac('sha256', secret).update(`${timestamp}.${rawBody}`).digest('hex')}`;
}

function retryAfterMilliseconds(headers) {
  const value = headers?.['retry-after'];
  const seconds = Number(value);
  return Number.isFinite(seconds) ? Math.max(0, Math.ceil(seconds * 1000)) : null;
}

function isRetryable(error) {
  const status = error?.response?.status || error?.status;
  return !status || status === 408 || status === 429 || status >= 500;
}

function wait(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function sendAttendanceCameraWebhook(
  oldState,
  newState,
  event,
  {
    httpClient = axios,
    sleep = wait,
    maxAttempts = MAX_DELIVERY_ATTEMPTS,
  } = {},
) {
  const payload = buildAttendanceCameraPayload(oldState, newState, event);
  const webhookUrl = process.env.ATTENDANCE_CAMERA_WEBHOOK_URL;
  if (!payload || !webhookUrl) return false;

  const secret = process.env.ATTENDANCE_CAMERA_WEBHOOK_SECRET;
  if (!secret) throw new Error('Attendance camera webhook is configured but no webhook secret is set');

  const eventId = `discord-attendance-camera:${crypto.randomUUID()}`;
  const rawBody = JSON.stringify(payload);
  let lastError;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const timestamp = String(Math.floor(Date.now() / 1000));
    try {
      const response = await httpClient.post(webhookUrl, rawBody, {
        headers: {
          'Content-Type': 'application/json',
          'X-Omnilert-Event-Id': eventId,
          'X-Omnilert-Timestamp': timestamp,
          'X-Omnilert-Signature': createSignature(secret, timestamp, rawBody),
        },
        transformRequest: [(body) => body],
        timeout: 15000,
        validateStatus: () => true,
      });
      if ((response.status >= 200 && response.status < 300) || response.status === 409) return true;

      const error = new Error(`Attendance camera webhook returned HTTP ${response.status}`);
      error.status = response.status;
      error.response = response;
      throw error;
    } catch (error) {
      lastError = error;
      if (attempt === maxAttempts || !isRetryable(error)) throw error;
      const delay = retryAfterMilliseconds(error.response?.headers) || 1000 * (2 ** (attempt - 1));
      await sleep(delay);
    }
  }

  throw lastError;
}

module.exports = {
  MAX_DELIVERY_ATTEMPTS,
  buildAttendanceCameraPayload,
  createSignature,
  getChannelSummary,
  isBotVoiceState,
  sendAttendanceCameraWebhook,
};
