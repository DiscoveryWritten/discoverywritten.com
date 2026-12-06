// Cloudflare Pages Function for /api/signal. The logic lives in trade/web. SIGNALS is an R2
// binding set on the Pages project (Settings → Bindings → R2 bucket, variable name SIGNALS,
// bucket dw-trade). Unset, the endpoint answers 503.
import { handle } from '../../trade/web/signal-api.mjs';

export const onRequest = ({ request, env }) => handle(request, env.SIGNALS);
