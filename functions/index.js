export async function onRequest({ request, env }) {
    const asset = new URL('/index2.html', request.url);
    const response = await env.ASSETS.fetch(new Request(asset, request));
    if (![301, 302, 307, 308].includes(response.status)) return response;

    // Pages may canonicalize the HTML filename to its extensionless route.
    const location = response.headers.get('Location');
    const canonical = new URL('/index2', asset);
    if (location && new URL(location, asset).href === canonical.href) {
        return env.ASSETS.fetch(new Request(canonical, request));
    }
    return response;
}
