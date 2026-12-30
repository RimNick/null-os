/**
 * Outside services the PC program can use (0.3.65). Neither value is a secret: a Discord application id and a Sentry
 * address (DSN) are both public by design. While one is empty, that feature is off and its setting is hidden.
 *   discordApp: discord.com/developers/applications, New Application named NULL, then "Application ID".
 *   sentryDsn:  sentry.io, new project of the kind Electron, then "Client Keys (DSN)".
 */
module.exports = {
  discordApp: process.env.NULL_DISCORD_APP || '',
  sentryDsn: process.env.NULL_SENTRY_DSN || '',
};
