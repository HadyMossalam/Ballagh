const apiRoute = /^\/api\/(?:auth\/(?:login|register|logout|session)|(?:me|reports|requests|incidents|tow|admin)(?:\/[\w-]+)*)$/;

export default {
    async fetch(request, env) {
        const url = new URL(request.url);
        if (url.pathname === '/') {
            return env.ASSETS.fetch(new Request(new URL('/index.html', url), request));
        }
        if (!apiRoute.test(url.pathname)) return error(404, 'API route not found.');

        const origin = request.headers.get('Origin');
        if (origin && origin !== url.origin) return error(403, 'Open Ballagh directly to continue.');

        const gateway = URL.parse(env.BALLAGH_API_ORIGIN || '');
        if (!gateway || gateway.protocol !== 'https:' || gateway.href !== gateway.origin + '/' ||
            gateway.username || gateway.password || gateway.origin === url.origin) {
            return error(503, 'The Ballagh API gateway is unavailable.');
        }

        const headers = new Headers(request.headers);
        headers.delete('Host');
        if (origin) headers.set('Origin', gateway.origin);
        const timeout = AbortSignal.timeout(25_000);
        try {
            const upstream = await fetch(new URL(url.pathname + url.search, gateway), {
                method: request.method,
                headers,
                body: request.body,
                redirect: 'manual',
                signal: timeout
            });
            if (upstream.status >= 300 && upstream.status < 400) {
                return error(502, 'The Ballagh API gateway returned an unexpected redirect.');
            }
            const response = new Response(upstream.body, upstream);
            response.headers.set('Cache-Control', 'no-store');
            return response;
        } catch {
            if (timeout.aborted) return error(504, 'The Ballagh API gateway timed out. Please try again.');
            return error(502, 'The Ballagh API gateway could not be reached.');
        }
    }
};

function error(status, message) {
    return Response.json({error: message}, {status, headers: {'Cache-Control': 'no-store'}});
}
