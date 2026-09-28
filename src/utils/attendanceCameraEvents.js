const { isBreakRoomsVoiceState } = require('./breakRoomsVoiceWebhook');

const MANAGEMENT_ROLE_ID = '1314413671245676685';

function isAttendanceEligibleMember(member) {
  return Boolean(member?.roles?.cache?.has?.(MANAGEMENT_ROLE_ID));
}

function getAttendanceCameraEvent(oldState, newState, { checkInCreated = false } = {}) {
  const oldChannelId = oldState?.channelId || null;
  const newChannelId = newState?.channelId || null;
  const joinedBreakRooms = isBreakRoomsVoiceState(newState);

  if (checkInCreated) return 'checked_in';
  if (oldChannelId && newChannelId && oldChannelId !== newChannelId && !joinedBreakRooms) return 'moved';
  if (
    newChannelId
    && oldChannelId === newChannelId
    && Boolean(oldState?.selfVideo) !== Boolean(newState?.selfVideo)
    && !joinedBreakRooms
  ) return 'camera_changed';
  return null;
}

module.exports = {
  MANAGEMENT_ROLE_ID,
  getAttendanceCameraEvent,
  isAttendanceEligibleMember,
};
