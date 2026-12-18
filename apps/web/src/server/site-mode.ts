export function isPublicSite() {
  if (process.env.OVERDOT_SITE && process.env.OVERDOT_SITE !== 'app') throw Error('This package runs Overdot Community only.');
  return false;
}
