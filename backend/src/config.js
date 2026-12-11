function integer(name, fallback, minimum, maximum) {
  const value = Number(process.env[name] || fallback);
  if (!Number.isInteger(value) || value < minimum || value > maximum) {
    throw new Error(name + ' tidak valid.');
  }
  return value;
}

export function config() {
  const timeZone = process.env.APP_TIME_ZONE || 'Asia/Jakarta';
  new Intl.DateTimeFormat('en', { timeZone });
  return {
    host: process.env.HOST || '127.0.0.1',
    port: integer('PORT', 3000, 1, 65535),
    timeZone,
    delay: integer('SIM_DELAY_SECONDS', 30, 1, 3600),
    poll: integer('SIM_POLL_SECONDS', 10, 1, 60),
    demo: process.env.DEMO_DATA === 'true',
  };
}
