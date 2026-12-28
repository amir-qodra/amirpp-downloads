// Amir++ Sender — Pages proxy to the existing Worker (free custom address)
// https://amir-pp-sender.pages.dev  ->  https://messenger-campaigns.ameer-71694.workers.dev
const ORIGIN = 'https://messenger-campaigns.ameer-71694.workers.dev';

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const target = new URL(url.pathname + url.search, ORIGIN);
    const headers = new Headers(request.headers);
    headers.delete('host');
    headers.set('x-forwarded-host', url.host);
    const init = {
      method: request.method,
      headers,
      body: ['GET', 'HEAD'].includes(request.method) ? undefined : request.body,
      redirect: 'manual',
    };
    const res = await fetch(new Request(target.toString(), init));
    return res;
  },
};
