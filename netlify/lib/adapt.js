/* Runs our { statusCode, headers, body } handlers on Netlify's current
   Functions API (Request in, Response out). Netlify stops building the old
   exports.handler style on 1 June 2027. On this API, Netlify Blobs works
   without connectLambda(), which is what broke payment records before. */
module.exports = (handler) => async (req, context) => {
  const url = new URL(req.url);
  const headers = Object.fromEntries(req.headers.entries());
  if (context && context.ip) headers['x-nf-client-connection-ip'] = context.ip;
  const event = {
    httpMethod: req.method,
    headers,
    queryStringParameters: Object.fromEntries(url.searchParams.entries()),
    body: ['GET', 'HEAD'].includes(req.method) ? null : await req.text(),
    isBase64Encoded: false,
  };
  const r = await handler(event);
  const empty = r.statusCode === 204 || r.statusCode === 304;
  return new Response(empty ? null : (r.body ?? ''), { status: r.statusCode, headers: r.headers || {} });
};
