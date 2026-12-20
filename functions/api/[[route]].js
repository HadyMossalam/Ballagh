import worker from '../../cloudflare/worker.mjs';

export function onRequest({ request, env }) {
    return worker.fetch(request, env);
}
