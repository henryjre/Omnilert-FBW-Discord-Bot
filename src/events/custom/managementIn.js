const managementRole = "1314413671245676685";
const serviceEmployeeRole = "1314413960274907238";
const officeChannels = ["1314413190074994690"];

const { checkInEmployeeByDiscordId } = require("../../odooRpc.js");

module.exports = {
  name: "managementIn",
  async execute(oldState, newState, client) {
    const member = newState.member;
    const noAttendanceCreated = { created: false, attendanceId: null };

    // If member only has service employee role, deny access
    if (
      member.roles.cache.has(serviceEmployeeRole) &&
      !member.roles.cache.has(managementRole)
    ) {
      return noAttendanceCreated;
    }

    if (!member.roles.cache.has(managementRole)) return noAttendanceCreated;

    // Members with both roles can check in only from an office channel.
    if (
      member.roles.cache.has(serviceEmployeeRole)
      && !officeChannels.includes(newState.channel.id)
    ) {
      return noAttendanceCreated;
    }

    const memberId = member.id;
    const checkInTime = new Date().toISOString().replace("T", " ").split(".")[0];
    try {
      const attendanceId = await checkInEmployeeByDiscordId(memberId, checkInTime);
      return { created: Boolean(attendanceId), attendanceId: attendanceId || null };
    } catch (error) {
      console.error("Error checking in employee via JSON-RPC:", error);
      return noAttendanceCreated;
    }
  },
};
