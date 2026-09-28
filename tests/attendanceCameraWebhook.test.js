const test = require('node:test');
const assert = require('node:assert/strict');

const {
  buildAttendanceCameraPayload,
  createSignature,
  sendAttendanceCameraWebhook,
} = require('../src/utils/attendanceCameraWebhook');
const {
  getAttendanceCameraEvent,
  isAttendanceEligibleMember,
} = require('../src/utils/attendanceCameraEvents');
const { DEFAULT_BREAK_ROOMS_CATEGORY_ID } = require('../src/utils/breakRoomsVoiceWebhook');

function makeChannel(id, name, parentId = 'other-category') {
  return { id, name, parentId };
}

function makeState(channel = null, selfVideo = false, { bot = false, management = true } = {}) {
  return {
    id: 'user-1',
    channelId: channel?.id || null,
    channel,
    selfVideo,
    member: {
      id: 'user-1',
      displayName: 'Jane Doe',
      user: { id: 'user-1', username: 'jane', bot },
      roles: { cache: { has: (roleId) => management && roleId === '1314413671245676685' } },
    },
  };
}

test('attendance camera payload includes current camera state and compact channel context', () => {
  const from = makeState(makeChannel('voice-1', 'Office'), false);
  const to = makeState(makeChannel('voice-2', 'Meeting'), true);
  const payload = buildAttendanceCameraPayload(from, to, 'moved');

  assert.equal(payload.event, 'moved');
  assert.equal(payload.self_video, true);
  assert.deepEqual(payload.user, { id: 'user-1', username: 'jane', display_name: 'Jane Doe' });
  assert.deepEqual(payload.from_channel, { id: 'voice-1', name: 'Office' });
  assert.deepEqual(payload.to_channel, { id: 'voice-2', name: 'Meeting' });
  assert.equal(buildAttendanceCameraPayload(from, makeState(makeChannel('voice-2', 'Meeting'), true, { bot: true }), 'moved'), null);
});

test('attendance camera routing distinguishes check-ins, camera changes, moves, and break-room overrides', () => {
  const office = makeChannel('office', 'Office');
  const meeting = makeChannel('meeting', 'Meeting');
  const breakRoom = makeChannel('break', 'Breakout', DEFAULT_BREAK_ROOMS_CATEGORY_ID);

  assert.equal(getAttendanceCameraEvent(makeState(), makeState(office, true), { checkInCreated: true }), 'checked_in');
  assert.equal(getAttendanceCameraEvent(makeState(office, false), makeState(office, true)), 'camera_changed');
  assert.equal(getAttendanceCameraEvent(makeState(office, true), makeState(meeting, false)), 'moved');
  assert.equal(getAttendanceCameraEvent(makeState(office, true), makeState(breakRoom, false)), null);
  assert.equal(getAttendanceCameraEvent(makeState(breakRoom, false), makeState(breakRoom, true)), null);
  assert.equal(getAttendanceCameraEvent(makeState(office, true), makeState()), null);
  assert.equal(isAttendanceEligibleMember(makeState(office, false).member), true);
  assert.equal(isAttendanceEligibleMember(makeState(office, false, { management: false }).member), false);
});

test('attendance camera webhook signs payloads and retries transient failures with a stable event id', async () => {
  const previousUrl = process.env.ATTENDANCE_CAMERA_WEBHOOK_URL;
  const previousSecret = process.env.ATTENDANCE_CAMERA_WEBHOOK_SECRET;
  process.env.ATTENDANCE_CAMERA_WEBHOOK_URL = 'https://example.test/attendance-camera';
  process.env.ATTENDANCE_CAMERA_WEBHOOK_SECRET = 'camera-secret';

  const requests = [];
  const delays = [];
  const delivered = await sendAttendanceCameraWebhook(makeState(), makeState(makeChannel('office', 'Office'), true), 'checked_in', {
    httpClient: {
      post: async (url, payload, options) => {
        requests.push({ url, payload, options });
        return { status: requests.length === 1 ? 503 : 204, headers: {} };
      },
    },
    sleep: async (delay) => delays.push(delay),
  });

  if (previousUrl === undefined) delete process.env.ATTENDANCE_CAMERA_WEBHOOK_URL;
  else process.env.ATTENDANCE_CAMERA_WEBHOOK_URL = previousUrl;
  if (previousSecret === undefined) delete process.env.ATTENDANCE_CAMERA_WEBHOOK_SECRET;
  else process.env.ATTENDANCE_CAMERA_WEBHOOK_SECRET = previousSecret;

  assert.equal(delivered, true);
  assert.equal(requests.length, 2);
  assert.deepEqual(delays, [1000]);
  assert.equal(requests[0].url, 'https://example.test/attendance-camera');
  assert.equal(JSON.parse(requests[0].payload).self_video, true);
  assert.equal(requests[0].options.headers['X-Omnilert-Event-Id'], requests[1].options.headers['X-Omnilert-Event-Id']);
  assert.equal(
    requests[0].options.headers['X-Omnilert-Signature'],
    createSignature('camera-secret', requests[0].options.headers['X-Omnilert-Timestamp'], requests[0].payload),
  );
});

test('attendance camera webhook is disabled without its dedicated URL', async () => {
  const previousUrl = process.env.ATTENDANCE_CAMERA_WEBHOOK_URL;
  delete process.env.ATTENDANCE_CAMERA_WEBHOOK_URL;
  const delivered = await sendAttendanceCameraWebhook(makeState(), makeState(makeChannel('office', 'Office')), 'checked_in');
  if (previousUrl !== undefined) process.env.ATTENDANCE_CAMERA_WEBHOOK_URL = previousUrl;
  assert.equal(delivered, false);
});

test('attendance camera webhook requires its dedicated signing secret when enabled', async () => {
  const previousUrl = process.env.ATTENDANCE_CAMERA_WEBHOOK_URL;
  const previousSecret = process.env.ATTENDANCE_CAMERA_WEBHOOK_SECRET;
  process.env.ATTENDANCE_CAMERA_WEBHOOK_URL = 'https://example.test/attendance-camera';
  delete process.env.ATTENDANCE_CAMERA_WEBHOOK_SECRET;

  await assert.rejects(
    sendAttendanceCameraWebhook(makeState(), makeState(makeChannel('office', 'Office')), 'checked_in'),
    /no webhook secret is set/,
  );

  if (previousUrl === undefined) delete process.env.ATTENDANCE_CAMERA_WEBHOOK_URL;
  else process.env.ATTENDANCE_CAMERA_WEBHOOK_URL = previousUrl;
  if (previousSecret !== undefined) process.env.ATTENDANCE_CAMERA_WEBHOOK_SECRET = previousSecret;
});
