// Omtrentligt sted ud fra netforbindelsen, når telefonens GPS ikke kan bruges.
// Netlify kender det i forvejen; intet gemmes, og ingen anden tjeneste spørges.
export default (_req, context) => {
  const g = context.geo ?? {};
  return Response.json({ lat: g.latitude ?? null, lon: g.longitude ?? null, tz: g.timezone ?? null },
    { headers: { 'cache-control': 'no-store' } });
};
export const config = { path: '/sted' };
